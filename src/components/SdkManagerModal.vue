<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  Compass,
  Download,
  ExternalLink,
  FileText,
  GitBranch,
  History,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  PhoneCall,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-vue-next';
import { downloadTextFile } from '../core/downloadHelper';
import {
  deleteCompatibilityRow,
  deleteSdkCapability,
  deleteSdkFlow,
  deleteSdkMergeDecision,
  deleteSdkPackage,
  deleteSdkRelease,
  deleteSdkSnapshot,
  upsertCompatibilityRow,
  upsertSdkCapability,
  upsertSdkFlow,
  upsertSdkMergeDecision,
  upsertSdkPackage,
  upsertSdkRelease,
  upsertSdkSnapshot,
} from '../core/sdkDraftStore';
import type { SourcePeekLaunchContext } from '../core/sourcePeekClient';
import {
  computeSdkDashboardStats,
  exportSdkRegistryMarkdown,
  filterSdks,
  flattenSdkReleases,
  SDK_COMPAT_STATUS_LABELS,
  SDK_DISTRIBUTION_LABELS,
  SDK_GROUP_LABELS,
  SDK_LIFECYCLE_LABELS,
  SDK_PLATFORM_LABELS,
  SDK_RELEASE_CHANNEL_LABELS,
  SDK_RELEASE_STATUS_LABELS,
  SDK_ROLE_LABELS,
  SDK_VISIBILITY_LABELS,
  sortSdkReleasesDesc,
} from '../core/sdkEngine';
import type {
  SdkCapability,
  SdkCompatibilityRow,
  SdkCompatibilityStatus,
  SdkGroup,
  SdkLogicFlow,
  SdkMergeDecision,
  SdkPackage,
  SdkRegistryFile,
  SdkReleaseChannel,
  SdkReleaseEntry,
  SdkVersionSnapshot,
  SdkVisibility,
} from '../data/sdkSchema';
import { useToast } from '../composables/useToast';
import SdkCapabilitiesPanel from './SdkCapabilitiesPanel.vue';
import SdkEditorDrawer, {
  type SdkEditorMode,
  type SdkEditorPayload,
} from './SdkEditorDrawer.vue';
import SdkFlowsPanel from './SdkFlowsPanel.vue';
import SdkVersionComparePanel from './SdkVersionComparePanel.vue';

export type SdkManagerTab = 'catalog' | 'releases' | 'matrix';
export type SdkDetailSubTab = 'overview' | 'capabilities' | 'flows' | 'compare';

export interface SdkManagerLaunchContext {
  tab?: SdkManagerTab;
  detailTab?: SdkDetailSubTab;
  sdkId?: string;
  group?: 'all' | SdkGroup;
}

const props = defineProps<{
  open: boolean;
  registry: SdkRegistryFile;
  activeBranchId?: string;
  hasDraft?: boolean;
  canUndo?: boolean;
  localDevWritable?: boolean;
  saving?: boolean;
  initialContext?: SdkManagerLaunchContext | null;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  'update:tab': [tab: SdkManagerTab];
  'update:detailTab': [tab: SdkDetailSubTab];
  'update:selectedSdkId': [sdkId: string];
  'update:registry': [next: SdkRegistryFile];
  undoDraft: [];
  discardDraft: [];
  saveLocal: [];
  importJson: [rawJson: string];
  jumpNode: [nodeId: string];
  openMiniAppStudio: [tab?: 'sandbox' | 'ui-kit'];
  openSourcePeek: [context: SourcePeekLaunchContext];
}>();

const { pushToast } = useToast();

const activeTab = ref<SdkManagerTab>(props.initialContext?.tab ?? 'catalog');
const detailTab = ref<SdkDetailSubTab>(props.initialContext?.detailTab ?? 'overview');
const sidebarCollapsed = ref(false);
const isFullscreen = ref(false);
const groupFilter = ref<'all' | SdkGroup>(props.initialContext?.group ?? 'all');
const visibilityFilter = ref<'all' | SdkVisibility>('all');
const catalogQuery = ref('');
const selectedSdkId = ref<string>(
  props.initialContext?.sdkId ?? props.registry.sdks[0]?.id ?? '',
);

// Release tab filters
const releaseSdkFilter = ref<string>('all');
const releaseChannelFilter = ref<'all' | SdkReleaseChannel>('all');
const releaseBreakingOnly = ref(false);
const releaseQuery = ref('');

// Matrix tab filters
const matrixStatusFilter = ref<'all' | SdkCompatibilityStatus>('all');

// Editor drawer state
const editorOpen = ref(false);
const editorMode = ref<SdkEditorMode>('sdk');
const editingSdk = ref<SdkPackage | null>(null);
const editingRelease = ref<SdkReleaseEntry | null>(null);
const editingTargetSdkId = ref<string>('');
const editingTargetSdkName = ref<string>('');
const editingTargetSdkFlows = ref<SdkLogicFlow[]>([]);
const editingCompatRow = ref<SdkCompatibilityRow | null>(null);
const editingFlow = ref<SdkLogicFlow | null>(null);
const editingSnapshot = ref<SdkVersionSnapshot | null>(null);
const editingCapability = ref<SdkCapability | null>(null);
const focusedFlowId = ref<string>('');

const importInputRef = ref<HTMLInputElement | null>(null);

const stats = computed(() => computeSdkDashboardStats(props.registry));

const filteredSdks = computed(() =>
  filterSdks(props.registry.sdks, {
    group: groupFilter.value,
    visibility: visibilityFilter.value,
    query: catalogQuery.value,
  }),
);

const callSdks = computed(() => filteredSdks.value.filter((s) => s.group === 'call'));
const miniAppSdks = computed(() => filteredSdks.value.filter((s) => s.group === 'miniapp'));

const sidebarGroupSections = computed(() =>
  [
    {
      id: 'call' as const,
      label: SDK_GROUP_LABELS.call,
      icon: PhoneCall,
      headingCls: 'text-indigo-700 dark:text-indigo-300',
      activeCls:
        'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500/30 dark:border-indigo-400 dark:bg-indigo-500/15',
      sdks: callSdks.value,
    },
    {
      id: 'miniapp' as const,
      label: SDK_GROUP_LABELS.miniapp,
      icon: ArrowLeftRight,
      headingCls: 'text-cyan-700 dark:text-cyan-300',
      activeCls:
        'border-cyan-500 bg-cyan-50/70 ring-1 ring-cyan-500/30 dark:border-cyan-400 dark:bg-cyan-500/15',
      sdks: miniAppSdks.value,
    },
  ].filter((section) => section.sdks.length > 0),
);

const selectedSdk = computed<SdkPackage | null>(() => {
  const exact = filteredSdks.value.find((s) => s.id === selectedSdkId.value);
  return exact ?? filteredSdks.value[0] ?? null;
});

const selectedSdkReleasesSorted = computed<SdkReleaseEntry[]>(() =>
  selectedSdk.value ? sortSdkReleasesDesc(selectedSdk.value.releases) : [],
);

const releaseTargetSdk = computed<SdkPackage | null>(() => {
  if (releaseSdkFilter.value !== 'all') {
    const exact = props.registry.sdks.find((s) => s.id === releaseSdkFilter.value);
    if (exact) return exact;
  }
  return selectedSdk.value ?? props.registry.sdks[0] ?? null;
});

const hasVersionDrift = (sdk: SdkPackage): boolean =>
  Boolean(sdk.publishedVersion && sdk.publishedVersion !== sdk.currentVersion);

watch(
  () => selectedSdk.value?.id ?? '',
  (nextId) => {
    if (nextId && props.open) {
      emit('update:selectedSdkId', nextId);
    }
  },
);

const filteredReleases = computed(() =>
  flattenSdkReleases(props.registry.sdks, {
    group: groupFilter.value,
    sdkId: releaseSdkFilter.value,
    channel: releaseChannelFilter.value,
    breakingOnly: releaseBreakingOnly.value,
    query: releaseQuery.value,
  }),
);

const filteredMatrixRows = computed(() => {
  if (matrixStatusFilter.value === 'all') {
    return props.registry.compatibilityMatrix;
  }
  return props.registry.compatibilityMatrix.filter((r) => r.status === matrixStatusFilter.value);
});

const setTab = (tab: SdkManagerTab) => {
  activeTab.value = tab;
  emit('update:tab', tab);
};

const setDetailTab = (tab: SdkDetailSubTab) => {
  detailTab.value = tab;
  emit('update:detailTab', tab);
};

const close = () => {
  emit('update:open', false);
};

const openCreateSdk = () => {
  editorMode.value = 'sdk';
  editingSdk.value = null;
  editorOpen.value = true;
};

const openEditSdk = (sdk: SdkPackage) => {
  editorMode.value = 'sdk';
  editingSdk.value = sdk;
  editorOpen.value = true;
};

const openCreateRelease = (sdk: SdkPackage) => {
  editorMode.value = 'release';
  editingRelease.value = null;
  editingTargetSdkId.value = sdk.id;
  editingTargetSdkName.value = sdk.name;
  editorOpen.value = true;
};

const openEditRelease = (sdk: SdkPackage, release: SdkReleaseEntry) => {
  editorMode.value = 'release';
  editingRelease.value = release;
  editingTargetSdkId.value = sdk.id;
  editingTargetSdkName.value = sdk.name;
  editorOpen.value = true;
};

const openCreateFlow = (sdk: SdkPackage) => {
  editorMode.value = 'flow';
  editingFlow.value = null;
  editingTargetSdkId.value = sdk.id;
  editingTargetSdkName.value = sdk.name;
  editingTargetSdkFlows.value = sdk.flows;
  editorOpen.value = true;
};

const openEditFlow = (sdk: SdkPackage, flow: SdkLogicFlow) => {
  editorMode.value = 'flow';
  editingFlow.value = flow;
  editingTargetSdkId.value = sdk.id;
  editingTargetSdkName.value = sdk.name;
  editingTargetSdkFlows.value = sdk.flows;
  editorOpen.value = true;
};

const openCreateSnapshot = (sdk: SdkPackage) => {
  editorMode.value = 'snapshot';
  editingSnapshot.value = null;
  editingTargetSdkId.value = sdk.id;
  editingTargetSdkName.value = sdk.name;
  editingTargetSdkFlows.value = sdk.flows;
  editorOpen.value = true;
};

const openCreateCapability = (sdk: SdkPackage) => {
  editorMode.value = 'capability';
  editingCapability.value = null;
  editingTargetSdkId.value = sdk.id;
  editingTargetSdkName.value = sdk.name;
  editingTargetSdkFlows.value = sdk.flows;
  editorOpen.value = true;
};

const openEditCapability = (sdk: SdkPackage, cap: SdkCapability) => {
  editorMode.value = 'capability';
  editingCapability.value = cap;
  editingTargetSdkId.value = sdk.id;
  editingTargetSdkName.value = sdk.name;
  editingTargetSdkFlows.value = sdk.flows;
  editorOpen.value = true;
};

const openEditSnapshot = (sdk: SdkPackage, snapshot: SdkVersionSnapshot) => {
  editorMode.value = 'snapshot';
  editingSnapshot.value = snapshot;
  editingTargetSdkId.value = sdk.id;
  editingTargetSdkName.value = sdk.name;
  editingTargetSdkFlows.value = sdk.flows;
  editorOpen.value = true;
};

const openCreateCompat = () => {
  editorMode.value = 'compatibility';
  editingCompatRow.value = null;
  editorOpen.value = true;
};

const openEditCompat = (row: SdkCompatibilityRow) => {
  editorMode.value = 'compatibility';
  editingCompatRow.value = row;
  editorOpen.value = true;
};

const handleEditorSubmit = (payload: SdkEditorPayload) => {
  if (payload.mode === 'sdk') {
    const res = upsertSdkPackage(props.registry, payload.pkg, payload.originalId);
    if (!res.ok) {
      pushToast(res.error, 'error');
      return;
    }
    selectedSdkId.value = payload.pkg.id;
    emit('update:registry', res.data);
    editorOpen.value = false;
    pushToast(
      payload.originalId ? `Đã cập nhật SDK ${payload.pkg.name}` : `Đã thêm SDK ${payload.pkg.name}`,
      'success',
    );
    return;
  }

  if (payload.mode === 'release') {
    const res = upsertSdkRelease(props.registry, payload.sdkId, payload.release, {
      syncCurrentVersion: payload.syncCurrentVersion,
      originalVersion: payload.originalVersion,
    });
    if (!res.ok) {
      pushToast(res.error, 'error');
      return;
    }
    emit('update:registry', res.data);
    editorOpen.value = false;
    pushToast(
      payload.originalVersion
        ? `Đã cập nhật release v${payload.release.version}`
        : `Đã thêm release v${payload.release.version}`,
      'success',
    );
    return;
  }

  if (payload.mode === 'flow') {
    const res = upsertSdkFlow(props.registry, payload.sdkId, payload.flow, payload.originalFlowId);
    if (!res.ok) {
      pushToast(res.error, 'error');
      return;
    }
    emit('update:registry', res.data);
    editorOpen.value = false;
    pushToast(
      payload.originalFlowId
        ? `Đã cập nhật luồng ${payload.flow.title}`
        : `Đã thêm luồng ${payload.flow.title}`,
      'success',
    );
    return;
  }

  if (payload.mode === 'snapshot') {
    const res = upsertSdkSnapshot(
      props.registry,
      payload.sdkId,
      payload.snapshot,
      payload.originalSnapshotId,
    );
    if (!res.ok) {
      pushToast(res.error, 'error');
      return;
    }
    emit('update:registry', res.data);
    editorOpen.value = false;
    pushToast(
      payload.originalSnapshotId
        ? `Đã cập nhật mốc ${payload.snapshot.label}`
        : `Đã thêm mốc ${payload.snapshot.label}`,
      'success',
    );
    return;
  }

  if (payload.mode === 'capability') {
    const res = upsertSdkCapability(
      props.registry,
      payload.sdkId,
      payload.capability,
      payload.originalCapabilityId,
    );
    if (!res.ok) {
      pushToast(res.error, 'error');
      return;
    }
    emit('update:registry', res.data);
    editorOpen.value = false;
    pushToast(
      payload.originalCapabilityId
        ? `Đã cập nhật chức năng ${payload.capability.title}`
        : `Đã thêm chức năng ${payload.capability.title}`,
      'success',
    );
    return;
  }

  const res = upsertCompatibilityRow(props.registry, payload.row, payload.originalId);
  if (!res.ok) {
    pushToast(res.error, 'error');
    return;
  }
  emit('update:registry', res.data);
  editorOpen.value = false;
  pushToast(
    payload.originalId
      ? `Đã cập nhật ma trận ${payload.row.hostRelease}`
      : `Đã thêm dòng ma trận ${payload.row.hostRelease}`,
    'success',
  );
};

const handleDeleteSdk = (sdk: SdkPackage) => {
  const res = deleteSdkPackage(props.registry, sdk.id);
  if (!res.ok) {
    pushToast(res.error, 'error');
    return;
  }
  if (selectedSdkId.value === sdk.id) {
    selectedSdkId.value = res.data.sdks[0]?.id ?? '';
  }
  emit('update:registry', res.data);
  pushToast(`Đã xóa SDK ${sdk.name} khỏi nháp`, 'info');
};

const handleDeleteRelease = (sdk: SdkPackage, version: string) => {
  const res = deleteSdkRelease(props.registry, sdk.id, version);
  if (!res.ok) {
    pushToast(res.error, 'error');
    return;
  }
  emit('update:registry', res.data);
  pushToast(`Đã xóa release v${version} khỏi ${sdk.name}`, 'info');
};

const handleDeleteFlow = (sdk: SdkPackage, flowId: string) => {
  const res = deleteSdkFlow(props.registry, sdk.id, flowId);
  if (!res.ok) {
    pushToast(res.error, 'error');
    return;
  }
  emit('update:registry', res.data);
  pushToast(`Đã xóa luồng ${flowId} khỏi ${sdk.name}`, 'info');
};

const handleDeleteCapability = (sdk: SdkPackage, capabilityId: string) => {
  const res = deleteSdkCapability(props.registry, sdk.id, capabilityId);
  if (!res.ok) {
    pushToast(res.error, 'error');
    return;
  }
  emit('update:registry', res.data);
  pushToast(`Đã xóa chức năng ${capabilityId} khỏi ${sdk.name}`, 'info');
};

const handleSaveMergeDecision = (sdk: SdkPackage, decision: SdkMergeDecision) => {
  const res = upsertSdkMergeDecision(props.registry, sdk.id, decision);
  if (!res.ok) {
    pushToast(res.error, 'error');
    return;
  }
  emit('update:registry', res.data);
  pushToast(`Đã lưu quyết định gộp cho luồng "${decision.flowId}"`, 'success');
};

const handleDeleteMergeDecision = (sdk: SdkPackage, flowId: string) => {
  const res = deleteSdkMergeDecision(props.registry, sdk.id, flowId);
  if (!res.ok) {
    pushToast(res.error, 'error');
    return;
  }
  emit('update:registry', res.data);
  pushToast(`Đã xóa quyết định gộp của luồng ${flowId}`, 'info');
};

const handleOpenFlowFromCapability = (flowId: string) => {
  focusedFlowId.value = flowId;
  setDetailTab('flows');
};

const handleDeleteSnapshot = (sdk: SdkPackage, snapshotId: string) => {
  const res = deleteSdkSnapshot(props.registry, sdk.id, snapshotId);
  if (!res.ok) {
    pushToast(res.error, 'error');
    return;
  }
  emit('update:registry', res.data);
  pushToast(`Đã xóa mốc ${snapshotId} khỏi ${sdk.name}`, 'info');
};

const handleDeleteCompatRow = (row: SdkCompatibilityRow) => {
  const res = deleteCompatibilityRow(props.registry, row.id);
  if (!res.ok) {
    pushToast(res.error, 'error');
    return;
  }
  emit('update:registry', res.data);
  pushToast(`Đã xóa dòng ma trận ${row.hostRelease}`, 'info');
};

const handleExportMarkdown = () => {
  const md = exportSdkRegistryMarkdown(props.registry, {
    branchId: props.activeBranchId,
    group: groupFilter.value,
  });
  downloadTextFile(`vbot-sdk-report-${props.registry.updatedAt}.md`, md);
  pushToast('Đã xuất báo cáo Quản lý SDK (.md)', 'success');
};

const handleDownloadJson = () => {
  downloadTextFile(
    `sdks-${props.activeBranchId || 'main'}.json`,
    JSON.stringify(props.registry, null, 2) + '\n',
    'application/json;charset=utf-8',
  );
  pushToast('Đã tải file sdks.json', 'success');
};

const triggerImportJson = () => {
  importInputRef.value?.click();
};

const onImportFileSelected = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  const raw = await file.text();
  emit('importJson', raw);
};

const compatBadgeClass = (status: SdkCompatibilityStatus) => {
  if (status === 'verified') {
    return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30';
  }
  if (status === 'testing') {
    return 'bg-sky-50 text-sky-700 ring-1 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/30';
  }
  if (status === 'warning') {
    return 'bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30';
  }
  return 'bg-rose-50 text-rose-700 ring-1 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30';
};

const lifecycleBadgeClass = (status: SdkPackage['lifecycleStatus']) => {
  if (status === 'active') {
    return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300';
  }
  if (status === 'maintenance') {
    return 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300';
  }
  if (status === 'beta') {
    return 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300';
  }
  return 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300';
};

const shortPlatformTag = (platform: SdkPackage['platform']): string => {
  if (platform === 'ios') return 'iOS';
  if (platform === 'android') return 'AND';
  if (platform === 'web') return 'WEB';
  if (platform === 'flutter') return 'FLT';
  if (platform === 'react_native') return 'RN';
  return 'DSK';
};

const onKeyDown = (event: KeyboardEvent) => {
  if (!props.open || event.key !== 'Escape') return;
  event.preventDefault();
  event.stopPropagation();
  if (editorOpen.value) {
    editorOpen.value = false;
    return;
  }
  if (isFullscreen.value) {
    isFullscreen.value = false;
    return;
  }
  close();
};

watch(
  () => [props.open, props.initialContext] as const,
  ([isOpen, ctx]) => {
    if (isOpen) {
      if (ctx?.tab) activeTab.value = ctx.tab;
      if (ctx?.detailTab) detailTab.value = ctx.detailTab;
      if (ctx?.group) groupFilter.value = ctx.group;
      if (ctx?.sdkId) selectedSdkId.value = ctx.sdkId;
      window.addEventListener('keydown', onKeyDown, true);
    } else {
      editorOpen.value = false;
      isFullscreen.value = false;
      window.removeEventListener('keydown', onKeyDown, true);
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown, true);
});
</script>

<template>
  <section
    v-if="props.open"
    aria-label="Quản lý SDK — Call & Mini App"
    class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-slate-50 dark:bg-[#090d16]"
    :class="isFullscreen ? 'fixed inset-0 z-40 h-screen w-screen' : 'h-full w-full'"
  >
    <input
      ref="importInputRef"
      type="file"
      accept="application/json,.json"
      class="hidden"
      @change="onImportFileSelected"
    />

    <!-- Top Header -->
    <header class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-[#0d1424]">
      <div class="flex flex-wrap items-center gap-3">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
          @click="close"
        >
          <ArrowLeft class="h-3.5 w-3.5" />
          Quay lại Sơ đồ
        </button>

        <div class="flex items-center gap-2.5">
          <span class="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            <Package class="h-4 w-4" />
          </span>
          <div>
            <div class="flex items-center gap-2">
              <h1 class="text-sm font-bold text-slate-900 dark:text-slate-100">
                Quản lý SDK — Call &amp; Mini App
              </h1>
              <span
                v-if="props.activeBranchId"
                class="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <GitBranch class="h-2.5 w-2.5" />
                {{ props.activeBranchId }}
              </span>
            </div>
            <p class="hidden text-[11px] text-slate-500 sm:block dark:text-slate-400">
              Theo dõi phiên bản, luồng logic chi tiết, breaking changes &amp; ma trận tương thích SDK Call (OS) &amp; Mini App.
            </p>
          </div>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition"
            :class="
              activeTab === 'catalog'
                ? 'bg-white text-emerald-700 shadow-2xs dark:bg-slate-800 dark:text-emerald-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            "
            @click="setTab('catalog')"
          >
            <Layers class="h-3.5 w-3.5" />
            Danh mục SDK
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition"
            :class="
              activeTab === 'releases'
                ? 'bg-white text-emerald-700 shadow-2xs dark:bg-slate-800 dark:text-emerald-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            "
            @click="setTab('releases')"
          >
            <History class="h-3.5 w-3.5" />
            Release &amp; Breaking
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition"
            :class="
              activeTab === 'matrix'
                ? 'bg-white text-emerald-700 shadow-2xs dark:bg-slate-800 dark:text-emerald-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            "
            @click="setTab('matrix')"
          >
            <CheckCircle2 class="h-3.5 w-3.5" />
            Ma trận tương thích
          </button>
        </div>

        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          @click="openCreateSdk"
        >
          <Plus class="h-3.5 w-3.5" />
          Thêm SDK
        </button>
        <button
          type="button"
          title="Xuất báo cáo Markdown"
          class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
          @click="handleExportMarkdown"
        >
          <FileText class="h-3.5 w-3.5" />
          <span class="hidden md:inline">Xuất .md</span>
        </button>
        <button
          type="button"
          title="Tải file sdks.json"
          class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
          @click="handleDownloadJson"
        >
          <Download class="h-3.5 w-3.5" />
          <span class="hidden md:inline">Tải JSON</span>
        </button>
        <button
          type="button"
          title="Nhập dữ liệu từ sdks.json"
          class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
          @click="triggerImportJson"
        >
          <Upload class="h-3.5 w-3.5" />
          <span class="hidden md:inline">Nhập JSON</span>
        </button>
        <button
          type="button"
          :aria-label="isFullscreen ? 'Thu nhỏ khỏi toàn màn hình' : 'Mở toàn màn hình'"
          :title="isFullscreen ? 'Thu nhỏ khỏi toàn màn hình (Esc)' : 'Mở toàn màn hình (che thanh trên)'"
          class="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition"
          :class="
            isFullscreen
              ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-200 dark:hover:bg-cyan-500/25'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white'
          "
          @click="isFullscreen = !isFullscreen"
        >
          <Minimize2 v-if="isFullscreen" class="h-3.5 w-3.5" />
          <Maximize2 v-else class="h-3.5 w-3.5" />
          <span class="hidden xl:inline">{{ isFullscreen ? 'Thu nhỏ' : 'Toàn màn hình' }}</span>
        </button>
      </div>
    </header>

    <!-- Draft Status Bar -->
    <div
      v-if="props.hasDraft"
      class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50/90 px-4 py-1.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/12 dark:text-amber-200"
    >
      <div class="flex items-center gap-2 font-medium">
        <AlertTriangle class="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>Đang có thay đổi SDK nháp chưa lưu xuống file (lưu tự động trên trình duyệt).</span>
      </div>
      <div class="flex items-center gap-2">
        <button
          v-if="props.canUndo"
          type="button"
          class="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-500/20"
          @click="emit('undoDraft')"
        >
          <Undo2 class="h-3 w-3" />
          Hoàn tác
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-500/20"
          @click="emit('discardDraft')"
        >
          <RotateCcw class="h-3 w-3" />
          Hủy nháp
        </button>
        <button
          v-if="props.localDevWritable"
          type="button"
          :disabled="props.saving"
          class="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 dark:bg-emerald-500 dark:text-slate-950"
          @click="emit('saveLocal')"
        >
          <Loader2 v-if="props.saving" class="h-3 w-3 animate-spin" />
          <Save v-else class="h-3 w-3" />
          Lưu vào data/sdks.json
        </button>
      </div>
    </div>

    <!-- Compact Full-Width KPI Summary Strip -->
    <div class="flex shrink-0 flex-wrap items-center justify-between gap-x-5 gap-y-1.5 border-b border-slate-200 bg-slate-50/90 px-4 py-2 text-[11px] dark:border-slate-800 dark:bg-[#0b1120]">
      <div class="flex flex-wrap items-center gap-x-5 gap-y-1">
        <div class="flex items-center gap-1.5">
          <span class="font-semibold text-slate-500 dark:text-slate-400">Tổng gói SDK:</span>
          <span class="font-mono text-xs font-bold text-slate-900 dark:text-white">{{ stats.totalSdks }}</span>
          <span class="text-slate-500 dark:text-slate-400">({{ stats.callSdkCount }} Call · {{ stats.miniAppSdkCount }} Mini App)</span>
        </div>
        <div class="flex items-center gap-1.5">
          <span class="font-semibold text-slate-500 dark:text-slate-400">Bản phát hành:</span>
          <span class="font-mono text-xs font-bold text-slate-900 dark:text-white">{{ stats.totalReleases }}</span>
          <span class="text-slate-500 dark:text-slate-400">· Cập nhật {{ props.registry.updatedAt }}</span>
        </div>
        <div class="flex items-center gap-1.5">
          <span class="font-semibold text-slate-500 dark:text-slate-400">Breaking Changes:</span>
          <span class="font-mono text-xs font-bold text-rose-600 dark:text-rose-400">{{ stats.breakingReleaseCount }}</span>
        </div>
        <div class="flex items-center gap-1.5">
          <span class="font-semibold text-slate-500 dark:text-slate-400">Cảnh báo Ma trận &amp; Lệch Publish:</span>
          <span
            class="font-mono text-xs font-bold"
            :class="
              stats.compatibilityWarningCount + stats.unpublishedDriftCount > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            "
          >
            {{ stats.compatibilityWarningCount + stats.unpublishedDriftCount }}
          </span>
          <span class="text-slate-500 dark:text-slate-400">({{ stats.compatibilityWarningCount }} ma trận · {{ stats.unpublishedDriftCount }} lệch publish)</span>
        </div>
      </div>
    </div>

    <!-- Body (Full-Height Edge-to-Edge Workspace) -->
    <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
      <!-- TAB 1: CATALOG (COLLAPSIBLE MASTER-DETAIL) -->
      <div
        v-if="activeTab === 'catalog'"
        class="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row"
      >
        <!-- Left Collapsible SDK Sidebar -->
        <aside
          class="flex shrink-0 flex-col border-b border-slate-200 bg-white transition-all duration-200 lg:border-r lg:border-b-0 dark:border-slate-800 dark:bg-[#0b1120]"
          :class="sidebarCollapsed ? 'lg:w-14' : 'lg:w-[340px] xl:w-[360px]'"
        >
          <!-- Sidebar Top Toggle Bar -->
          <div
            class="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 px-3 py-2 dark:border-slate-800/80"
            :class="sidebarCollapsed ? 'lg:justify-center lg:px-2' : ''"
          >
            <span
              v-if="!sidebarCollapsed"
              class="text-xs font-bold text-slate-800 dark:text-slate-100"
            >
              Danh sách SDK ({{ filteredSdks.length }}/{{ props.registry.sdks.length }})
            </span>
            <button
              type="button"
              :title="sidebarCollapsed ? 'Mở rộng danh sách SDK' : 'Thu gọn danh sách SDK'"
              :aria-label="sidebarCollapsed ? 'Mở rộng danh sách SDK' : 'Thu gọn danh sách SDK'"
              class="hidden rounded-lg p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 lg:inline-flex dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              @click="sidebarCollapsed = !sidebarCollapsed"
            >
              <PanelLeftOpen v-if="sidebarCollapsed" class="h-4 w-4" />
              <PanelLeftClose v-else class="h-4 w-4" />
            </button>
          </div>

          <!-- Collapsed Icon Rail (Desktop lg+) -->
          <div
            v-if="sidebarCollapsed"
            class="hidden min-h-0 flex-1 flex-col items-center gap-2 overflow-y-auto px-1.5 py-3 lg:flex"
          >
            <button
              v-for="sdk in filteredSdks"
              :key="sdk.id"
              type="button"
              :title="`${sdk.name} — v${sdk.currentVersion} (${sdk.flows.length} luồng)`"
              class="flex h-9 w-10 shrink-0 flex-col items-center justify-center rounded-lg border text-[10px] font-bold transition"
              :class="
                selectedSdk?.id === sdk.id
                  ? sdk.group === 'call'
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-500/30 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200'
                    : 'border-cyan-500 bg-cyan-50 text-cyan-700 ring-1 ring-cyan-500/30 dark:border-cyan-400 dark:bg-cyan-500/20 dark:text-cyan-200'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
              "
              @click="selectedSdkId = sdk.id"
            >
              <span>{{ shortPlatformTag(sdk.platform) }}</span>
              <span class="text-[8px] font-medium opacity-75">
                {{ sdk.group === 'call' ? 'CALL' : 'MINI' }}
              </span>
            </button>
          </div>

          <!-- Expanded Filters + Scrollable SDK List -->
          <template v-else>
            <div class="shrink-0 space-y-2 border-b border-slate-200/80 p-3 dark:border-slate-800/80">
              <div class="relative">
                <Search class="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  v-model="catalogQuery"
                  type="text"
                  placeholder="Tìm tên SDK, package, repo, OS..."
                  class="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <div class="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  class="whitespace-nowrap rounded-md px-2 py-1 text-center transition"
                  :class="
                    groupFilter === 'all'
                      ? 'bg-slate-900 text-white dark:bg-slate-700'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  "
                  @click="groupFilter = 'all'"
                >
                  Tất cả ({{ props.registry.sdks.length }})
                </button>
                <button
                  type="button"
                  class="inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 py-1 transition"
                  :class="
                    groupFilter === 'call'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  "
                  @click="groupFilter = 'call'"
                >
                  <PhoneCall class="h-3 w-3 shrink-0" />
                  <span>SDK Call (OS)</span>
                </button>
                <button
                  type="button"
                  class="inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 py-1 transition"
                  :class="
                    groupFilter === 'miniapp'
                      ? 'bg-cyan-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  "
                  @click="groupFilter = 'miniapp'"
                >
                  <ArrowLeftRight class="h-3 w-3 shrink-0" />
                  <span>SDK Mini App</span>
                </button>
              </div>

              <div class="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10.5px] font-semibold dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  class="whitespace-nowrap rounded-md px-2 py-1 text-center transition"
                  :class="
                    visibilityFilter === 'all'
                      ? 'bg-slate-900 text-white dark:bg-slate-700'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  "
                  @click="visibilityFilter = 'all'"
                >
                  Mọi phạm vi
                </button>
                <button
                  type="button"
                  class="whitespace-nowrap rounded-md px-2 py-1 text-center transition"
                  :class="
                    visibilityFilter === 'private'
                      ? 'bg-slate-900 text-white dark:bg-slate-700'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  "
                  @click="visibilityFilter = 'private'"
                >
                  Nội bộ
                </button>
                <button
                  type="button"
                  class="whitespace-nowrap rounded-md px-2 py-1 text-center transition"
                  :class="
                    visibilityFilter === 'public'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  "
                  @click="visibilityFilter = 'public'"
                >
                  Public
                </button>
              </div>
            </div>

            <div class="max-h-72 min-h-0 flex-1 space-y-3 overflow-y-auto p-3 lg:max-h-none">
              <div v-for="section in sidebarGroupSections" :key="section.id" class="space-y-1.5">
                <div
                  class="flex items-center gap-1.5 px-1 text-[10.5px] font-bold tracking-wider uppercase"
                  :class="section.headingCls"
                >
                  <component :is="section.icon" class="h-3.5 w-3.5" />
                  <span>{{ section.label }}</span>
                </div>
                <div class="space-y-1.5">
                  <button
                    v-for="sdk in section.sdks"
                    :key="sdk.id"
                    type="button"
                    class="w-full min-w-0 rounded-lg border p-2.5 text-left transition"
                    :class="
                      selectedSdk?.id === sdk.id
                        ? section.activeCls
                        : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-slate-700'
                    "
                    @click="selectedSdkId = sdk.id"
                  >
                    <!-- Row 1: SDK Name + Version Pill -->
                    <div class="flex items-center justify-between gap-2">
                      <span
                        class="min-w-0 flex-1 truncate text-xs font-bold text-slate-900 dark:text-slate-100"
                        :title="sdk.name"
                      >
                        {{ sdk.name }}
                      </span>
                      <span
                        class="max-w-[120px] shrink-0 truncate rounded-md bg-emerald-100 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300"
                        :title="sdk.currentVersion"
                      >
                        v{{ sdk.currentVersion }}
                      </span>
                    </div>

                    <!-- Row 2: Platform + Visibility + Flows/Snapshots Counts -->
                    <div class="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span class="rounded bg-slate-200/80 px-1.5 py-0.5 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {{ SDK_PLATFORM_LABELS[sdk.platform] }}
                      </span>
                      <span
                        class="rounded px-1.5 py-0.5 font-semibold"
                        :class="
                          sdk.visibility === 'public'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        "
                      >
                        {{ sdk.visibility === 'public' ? 'Public' : 'Nội bộ' }}
                      </span>
                      <span class="ml-auto text-slate-500 dark:text-slate-400">
                        {{ sdk.flows.length }} luồng · {{ sdk.versionSnapshots.length }} mốc
                      </span>
                    </div>

                    <!-- Row 3: Package Name -->
                    <div
                      class="mt-1 truncate font-mono text-[10.5px] text-slate-500 dark:text-slate-400"
                      :title="sdk.packageName"
                    >
                      {{ sdk.packageName }}
                    </div>

                    <!-- Row 4: Full-width Published Drift Badge (no horizontal squeeze) -->
                    <span
                      v-if="hasVersionDrift(sdk)"
                      :title="`Đã publish: ${sdk.publishedVersion}`"
                      class="mt-1.5 block max-w-full truncate rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                    >
                      Pub: {{ sdk.publishedVersion }}
                    </span>
                  </button>
                </div>
              </div>

              <div
                v-if="filteredSdks.length === 0"
                class="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400"
              >
                Không tìm thấy SDK nào khớp bộ lọc.
              </div>
            </div>
          </template>
        </aside>

        <!-- Right Full-Width Detail Workspace -->
        <main class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-white dark:bg-[#0f172a]">
          <template v-if="selectedSdk">
            <!-- Fixed SDK Header + Sub-Tab Bar -->
            <div class="shrink-0 space-y-3 border-b border-slate-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-[#0d1424]">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <h2 class="text-base font-bold text-slate-900 dark:text-white">
                      {{ selectedSdk.name }}
                    </h2>
                    <span
                      class="rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                      :class="
                        selectedSdk.visibility === 'public'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      "
                    >
                      {{ SDK_VISIBILITY_LABELS[selectedSdk.visibility] }}
                    </span>
                    <span
                      class="rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                      :class="lifecycleBadgeClass(selectedSdk.lifecycleStatus)"
                    >
                      {{ SDK_LIFECYCLE_LABELS[selectedSdk.lifecycleStatus] }}
                    </span>
                    <span
                      v-if="hasVersionDrift(selectedSdk)"
                      class="rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-200"
                    >
                      Source ≠ Publish
                    </span>
                  </div>
                  <p class="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {{ selectedSdk.packageName }} · {{ SDK_DISTRIBUTION_LABELS[selectedSdk.distribution] }} · {{ SDK_ROLE_LABELS[selectedSdk.role] }}
                  </p>
                </div>

                <div class="flex flex-wrap items-center gap-1.5">
                  <button
                    v-if="selectedSdk.group === 'miniapp'"
                    type="button"
                    class="inline-flex items-center gap-1 rounded-lg border border-cyan-200 bg-cyan-50 px-2.5 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25 dark:hover:text-cyan-100"
                    @click="emit('openMiniAppStudio', selectedSdk.id === 'miniapp-ui' ? 'ui-kit' : undefined)"
                  >
                    <ArrowLeftRight class="h-3.5 w-3.5" />
                    {{ selectedSdk.id === 'miniapp-ui' ? 'Mở UI Kit Playground' : 'Mở Mini App Studio' }}
                  </button>
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
                    @click="openEditSdk(selectedSdk)"
                  >
                    <Pencil class="h-3.5 w-3.5" />
                    Sửa SDK
                  </button>
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                    @click="openCreateRelease(selectedSdk)"
                  >
                    <Plus class="h-3.5 w-3.5" />
                    Thêm Release
                  </button>
                  <button
                    type="button"
                    title="Xóa SDK khỏi nháp"
                    class="inline-flex items-center rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-slate-800 dark:text-rose-400 dark:hover:bg-rose-500/20"
                    @click="handleDeleteSdk(selectedSdk)"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <p class="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {{ selectedSdk.summary }}
              </p>

              <!-- Detail Sub-tabs + Sidebar Toggle -->
              <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div
                  role="tablist"
                  aria-label="Chi tiết SDK"
                  class="flex flex-wrap items-center gap-1.5"
                >
                  <button
                    type="button"
                    role="tab"
                    :aria-selected="detailTab === 'overview'"
                    class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition"
                    :class="
                      detailTab === 'overview'
                        ? 'bg-cyan-600 text-white shadow-xs dark:bg-cyan-500 dark:text-slate-950'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    "
                    @click="setDetailTab('overview')"
                  >
                    <Layers class="h-3.5 w-3.5" />
                    Tổng quan &amp; Release
                  </button>
                  <button
                    type="button"
                    role="tab"
                    :aria-selected="detailTab === 'capabilities'"
                    class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition"
                    :class="
                      detailTab === 'capabilities'
                        ? 'bg-cyan-600 text-white shadow-xs dark:bg-cyan-500 dark:text-slate-950'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    "
                    @click="setDetailTab('capabilities')"
                  >
                    <Compass class="h-3.5 w-3.5" />
                    Chức năng &amp; Cách hoạt động ({{ selectedSdk.capabilities.length }})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    :aria-selected="detailTab === 'flows'"
                    class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition"
                    :class="
                      detailTab === 'flows'
                        ? 'bg-cyan-600 text-white shadow-xs dark:bg-cyan-500 dark:text-slate-950'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    "
                    @click="setDetailTab('flows')"
                  >
                    <GitBranch class="h-3.5 w-3.5" />
                    Luồng &amp; Logic ({{ selectedSdk.flows.length }})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    :aria-selected="detailTab === 'compare'"
                    class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition"
                    :class="
                      detailTab === 'compare'
                        ? 'bg-cyan-600 text-white shadow-xs dark:bg-cyan-500 dark:text-slate-950'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    "
                    @click="setDetailTab('compare')"
                  >
                    <ArrowLeftRight class="h-3.5 w-3.5" />
                    So sánh bản SDK ({{ selectedSdk.versionSnapshots.length }})
                  </button>
                </div>

                <button
                  type="button"
                  class="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 lg:inline-flex dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                  @click="sidebarCollapsed = !sidebarCollapsed"
                >
                  <PanelLeftOpen v-if="sidebarCollapsed" class="h-3.5 w-3.5" />
                  <PanelLeftClose v-else class="h-3.5 w-3.5" />
                  {{ sidebarCollapsed ? 'Hiện danh sách SDK' : 'Ẩn danh sách SDK' }}
                </button>
              </div>
            </div>

            <!-- Independently Scrollable Full-Width Detail Content -->
            <div class="min-h-0 flex-1 overflow-y-auto p-5 lg:p-6">
              <div v-if="detailTab === 'overview'" class="space-y-4">
                <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div class="rounded-lg border border-slate-200/70 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div class="text-[10px] font-semibold text-slate-500 uppercase">Source / Hiện tại</div>
                    <div class="mt-0.5 font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">
                      v{{ selectedSdk.currentVersion }}
                    </div>
                  </div>
                  <div class="rounded-lg border border-slate-200/70 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div class="text-[10px] font-semibold text-slate-500 uppercase">Đã Publish</div>
                    <div
                      class="mt-0.5 font-mono text-xs font-bold"
                      :class="
                        hasVersionDrift(selectedSdk)
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-800 dark:text-slate-200'
                      "
                    >
                      {{ selectedSdk.publishedVersion || '-' }}
                    </div>
                  </div>
                  <div class="rounded-lg border border-slate-200/70 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div class="text-[10px] font-semibold text-slate-500 uppercase">Tối thiểu hỗ trợ</div>
                    <div class="mt-0.5 font-mono text-sm font-bold text-slate-800 dark:text-slate-200">
                      v{{ selectedSdk.minSupportedVersion }}
                    </div>
                  </div>
                  <div class="rounded-lg border border-slate-200/70 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div class="text-[10px] font-semibold text-slate-500 uppercase">Yêu cầu OS</div>
                    <div class="mt-0.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {{ selectedSdk.minOsVersion }}
                    </div>
                  </div>
                </div>

                <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <span><strong>Phụ trách:</strong> {{ selectedSdk.owner }}</span>
                  <span v-if="selectedSdk.trackingBranch">
                    <strong>Nhánh:</strong>
                    <code class="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800">{{ selectedSdk.trackingBranch }}</code>
                  </span>
                  <span v-if="selectedSdk.sourceRepo">
                    <strong>Source:</strong>
                    <code class="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800">{{ selectedSdk.sourceRepo }}</code>
                  </span>
                  <span v-if="selectedSdk.publishRepo">
                    <strong>Publish:</strong>
                    <code class="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800">{{ selectedSdk.publishRepo }}</code>
                  </span>
                  <a
                    v-if="selectedSdk.repoUrl"
                    :href="selectedSdk.repoUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline dark:text-cyan-400"
                  >
                    Repository <ExternalLink class="h-3 w-3" />
                  </a>
                </div>

                <div v-if="selectedSdk.coreDependencies.length > 0">
                  <div class="mb-1.5 text-[11px] font-bold text-slate-500 uppercase">
                    Thành phần lõi / Dependencies
                  </div>
                  <div class="flex flex-wrap gap-1.5">
                    <span
                      v-for="dep in selectedSdk.coreDependencies"
                      :key="dep"
                      class="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {{ dep }}
                    </span>
                  </div>
                </div>

                <div v-if="selectedSdk.relatedNodeIds.length > 0">
                  <div class="mb-1.5 text-[11px] font-bold text-slate-500 uppercase">
                    Luồng liên quan trên Sơ đồ
                  </div>
                  <div class="flex flex-wrap gap-1.5">
                    <button
                      v-for="nodeId in selectedSdk.relatedNodeIds"
                      :key="nodeId"
                      type="button"
                      class="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25 dark:hover:text-cyan-200"
                      @click="emit('jumpNode', nodeId)"
                    >
                      {{ nodeId }}
                    </button>
                  </div>
                </div>

                <!-- Release list for selected SDK -->
                <div class="border-t border-slate-200 pt-4 dark:border-slate-800">
                  <div class="mb-2.5 flex items-center justify-between">
                    <h3 class="text-xs font-bold tracking-wider text-slate-500 uppercase">
                      Lịch sử phát hành ({{ selectedSdk.releases.length }})
                    </h3>
                  </div>

                  <div class="space-y-2.5">
                    <div
                      v-for="rel in selectedSdkReleasesSorted"
                      :key="rel.version"
                      class="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50"
                    >
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-2">
                          <span class="font-mono text-xs font-bold text-slate-900 dark:text-white">
                            v{{ rel.version }}
                          </span>
                          <span class="text-[11px] text-slate-500 dark:text-slate-400">
                            {{ rel.releaseDate }}
                          </span>
                          <span class="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {{ SDK_RELEASE_CHANNEL_LABELS[rel.channel] }}
                          </span>
                          <span class="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                            {{ SDK_RELEASE_STATUS_LABELS[rel.status] }}
                          </span>
                          <span
                            v-if="rel.breakingChanges.length > 0"
                            class="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
                          >
                            {{ rel.breakingChanges.length }} Breaking
                          </span>
                        </div>

                        <div class="flex items-center gap-1">
                          <button
                            type="button"
                            title="Sửa release"
                            class="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                            @click="openEditRelease(selectedSdk, rel)"
                          >
                            <Pencil class="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Xóa release"
                            class="rounded p-1 text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-500/20"
                            @click="handleDeleteRelease(selectedSdk, rel.version)"
                          >
                            <Trash2 class="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <p class="mt-1.5 text-xs text-slate-700 dark:text-slate-300">
                        {{ rel.summary }}
                      </p>

                      <ul v-if="rel.highlights.length > 0" class="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-slate-600 dark:text-slate-400">
                        <li v-for="h in rel.highlights" :key="h">{{ h }}</li>
                      </ul>

                      <div
                        v-if="rel.breakingChanges.length > 0"
                        class="mt-2 rounded-md border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/12 dark:text-rose-200"
                      >
                        <div class="font-bold">Breaking Changes:</div>
                        <ul class="mt-0.5 list-disc space-y-0.5 pl-4">
                          <li v-for="b in rel.breakingChanges" :key="b">{{ b }}</li>
                        </ul>
                        <p v-if="rel.migrationNotes" class="mt-1 font-medium">
                          Nâng cấp: {{ rel.migrationNotes }}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <SdkCapabilitiesPanel
                v-else-if="detailTab === 'capabilities'"
                :sdk="selectedSdk"
                @add-capability="openCreateCapability(selectedSdk)"
                @edit-capability="openEditCapability(selectedSdk, $event)"
                @delete-capability="handleDeleteCapability(selectedSdk, $event)"
                @open-flow="handleOpenFlowFromCapability($event)"
                @open-source-peek="emit('openSourcePeek', $event)"
                @open-compare="setDetailTab('compare')"
              />

              <SdkFlowsPanel
                v-else-if="detailTab === 'flows'"
                :sdk="selectedSdk"
                :focus-flow-id="focusedFlowId"
                @add-flow="openCreateFlow(selectedSdk)"
                @edit-flow="openEditFlow(selectedSdk, $event)"
                @delete-flow="handleDeleteFlow(selectedSdk, $event)"
                @open-source-peek="emit('openSourcePeek', $event)"
              />

              <SdkVersionComparePanel
                v-else-if="detailTab === 'compare'"
                :sdk="selectedSdk"
                @add-snapshot="openCreateSnapshot(selectedSdk)"
                @edit-snapshot="openEditSnapshot(selectedSdk, $event)"
                @delete-snapshot="handleDeleteSnapshot(selectedSdk, $event)"
                @open-source-peek="emit('openSourcePeek', $event)"
                @save-merge-decision="handleSaveMergeDecision(selectedSdk, $event)"
                @delete-merge-decision="handleDeleteMergeDecision(selectedSdk, $event)"
              />
            </div>
          </template>

          <div
            v-else
            class="flex flex-1 items-center justify-center p-8 text-xs text-slate-500 dark:text-slate-400"
          >
            Chọn một gói SDK ở danh sách bên trái để xem chi tiết.
          </div>
        </main>
      </div>

      <!-- TAB 2: RELEASES & BREAKING CHANGES (FULL-PAGE) -->
      <div
        v-else-if="activeTab === 'releases'"
        class="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <div class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-[#0d1424]">
          <div class="flex flex-wrap items-center gap-2">
            <select
              v-model="releaseSdkFilter"
              class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="all">Tất cả SDK</option>
              <option v-for="sdk in props.registry.sdks" :key="sdk.id" :value="sdk.id">
                {{ sdk.name }}
              </option>
            </select>

            <select
              v-model="releaseChannelFilter"
              class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="all">Mọi kênh</option>
              <option v-for="(label, key) in SDK_RELEASE_CHANNEL_LABELS" :key="key" :value="key">
                {{ label }}
              </option>
            </select>

            <label class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-xs font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
              <input v-model="releaseBreakingOnly" type="checkbox" class="rounded" />
              <span>Chỉ bản có Breaking Changes</span>
            </label>
          </div>

          <div class="flex items-center gap-2">
            <div class="relative w-56">
              <Search class="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                v-model="releaseQuery"
                type="text"
                placeholder="Lọc changelog, version..."
                class="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <button
              v-if="releaseTargetSdk"
              type="button"
              class="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
              @click="openCreateRelease(releaseTargetSdk)"
            >
              <Plus class="h-3.5 w-3.5" />
              Thêm Release
            </button>
          </div>
        </div>

        <div class="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
            <div
              v-for="item in filteredReleases"
              :key="`${item.sdk.id}-${item.release.version}`"
              class="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70"
            >
              <div class="flex flex-wrap items-start justify-between gap-2">
                <div class="flex flex-wrap items-center gap-2">
                  <span
                    class="rounded px-2 py-0.5 text-[10.5px] font-bold"
                    :class="
                      item.sdk.group === 'call'
                        ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300'
                        : 'bg-cyan-100 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300'
                    "
                  >
                    {{ item.sdk.group === 'call' ? 'SDK Call' : 'SDK Mini App' }}
                  </span>
                  <span class="text-xs font-bold text-slate-900 dark:text-white">{{ item.sdk.name }}</span>
                  <span class="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    v{{ item.release.version }}
                  </span>
                  <span class="text-[11px] text-slate-500 dark:text-slate-400">
                    {{ item.release.releaseDate }}
                  </span>
                  <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {{ SDK_RELEASE_CHANNEL_LABELS[item.release.channel] }}
                  </span>
                  <span
                    v-if="item.release.breakingChanges.length > 0"
                    class="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
                  >
                    Breaking Change
                  </span>
                </div>

                <div class="flex items-center gap-1">
                  <a
                    v-if="item.release.workTaskUrl"
                    :href="item.release.workTaskUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-indigo-600 hover:bg-slate-50 dark:border-slate-700 dark:text-cyan-400 dark:hover:bg-slate-800 dark:hover:text-cyan-300"
                  >
                    Task <ExternalLink class="h-3 w-3" />
                  </a>
                  <button
                    type="button"
                    class="rounded p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                    @click="openEditRelease(item.sdk, item.release)"
                  >
                    <Pencil class="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    class="rounded p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/20"
                    @click="handleDeleteRelease(item.sdk, item.release.version)"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <p class="mt-2 text-xs text-slate-700 dark:text-slate-300">
                {{ item.release.summary }}
              </p>

              <div class="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2">
                <div v-if="item.release.highlights.length > 0" class="text-[11px]">
                  <div class="font-bold text-slate-600 dark:text-slate-300">Điểm mới:</div>
                  <ul class="mt-0.5 list-disc space-y-0.5 pl-4 text-slate-600 dark:text-slate-400">
                    <li v-for="h in item.release.highlights" :key="h">{{ h }}</li>
                  </ul>
                </div>
                <div v-if="item.release.fixes.length > 0" class="text-[11px]">
                  <div class="font-bold text-slate-600 dark:text-slate-300">Sửa lỗi:</div>
                  <ul class="mt-0.5 list-disc space-y-0.5 pl-4 text-slate-600 dark:text-slate-400">
                    <li v-for="f in item.release.fixes" :key="f">{{ f }}</li>
                  </ul>
                </div>
              </div>

              <div
                v-if="item.release.breakingChanges.length > 0"
                class="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/12 dark:text-rose-200"
              >
                <div class="font-bold">Breaking Changes:</div>
                <ul class="mt-0.5 list-disc space-y-0.5 pl-4">
                  <li v-for="b in item.release.breakingChanges" :key="b">{{ b }}</li>
                </ul>
                <p v-if="item.release.migrationNotes" class="mt-1 font-medium">
                  Hướng dẫn nâng cấp: {{ item.release.migrationNotes }}
                </p>
              </div>
            </div>

            <div
              v-if="filteredReleases.length === 0"
              class="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400"
            >
              Không có bản release nào khớp điều kiện lọc.
            </div>
          </div>
      </div>

      <!-- TAB 3: COMPATIBILITY MATRIX (FULL-PAGE) -->
      <div
        v-else
        class="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <div class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-[#0d1424]">
          <div class="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-semibold dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              class="rounded-md px-2.5 py-1.5 transition"
              :class="matrixStatusFilter === 'all' ? 'bg-slate-900 text-white dark:bg-slate-700' : 'text-slate-600 dark:text-slate-400'"
              @click="matrixStatusFilter = 'all'"
            >
              Tất cả ({{ props.registry.compatibilityMatrix.length }})
            </button>
            <button
              v-for="(label, statusKey) in SDK_COMPAT_STATUS_LABELS"
              :key="statusKey"
              type="button"
              class="rounded-md px-2.5 py-1.5 transition"
              :class="matrixStatusFilter === statusKey ? 'bg-slate-900 text-white dark:bg-slate-700' : 'text-slate-600 dark:text-slate-400'"
              @click="matrixStatusFilter = statusKey"
            >
              {{ label }}
            </button>
          </div>

          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
            @click="openCreateCompat"
          >
            <Plus class="h-3.5 w-3.5" />
            Thêm dòng tương thích
          </button>
        </div>

        <div class="min-h-0 flex-1 overflow-auto p-5">
          <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
            <table class="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
              <thead class="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th class="px-3 py-2.5">Host Release</th>
                  <th class="px-3 py-2.5">Trạng thái</th>
                  <th class="px-3 py-2.5">Call iOS</th>
                  <th class="px-3 py-2.5">Call Android</th>
                  <th class="px-3 py-2.5">VbMaSDK iOS</th>
                  <th class="px-3 py-2.5">vb-ma-android-sdk</th>
                  <th class="px-3 py-2.5">@vbotma/sdk</th>
                  <th class="px-3 py-2.5">Min OS</th>
                  <th class="px-3 py-2.5">Ghi chú</th>
                  <th class="px-3 py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
                <tr
                  v-for="row in filteredMatrixRows"
                  :key="row.id"
                  class="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                >
                  <td class="px-3 py-2.5 align-top">
                    <div class="font-bold text-slate-900 dark:text-slate-100">{{ row.hostRelease }}</div>
                    <div v-if="row.branch" class="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                      {{ row.branch }}
                    </div>
                  </td>
                  <td class="px-3 py-2.5 align-top">
                    <span
                      class="inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                      :class="compatBadgeClass(row.status)"
                    >
                      {{ SDK_COMPAT_STATUS_LABELS[row.status] }}
                    </span>
                    <div v-if="row.verifiedAt" class="mt-1 font-mono text-[10px] text-slate-400">
                      {{ row.verifiedAt }}
                    </div>
                  </td>
                  <td class="px-3 py-2.5 align-top font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {{ row.callIosVersion }}
                  </td>
                  <td class="px-3 py-2.5 align-top font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {{ row.callAndroidVersion }}
                  </td>
                  <td class="px-3 py-2.5 align-top font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {{ row.miniAppHostIosVersion }}
                  </td>
                  <td class="px-3 py-2.5 align-top font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {{ row.miniAppHostAndroidVersion }}
                  </td>
                  <td class="px-3 py-2.5 align-top font-mono text-[11px] text-cyan-700 dark:text-cyan-300">
                    {{ row.miniAppWebSdkRange }}
                  </td>
                  <td class="px-3 py-2.5 align-top text-[11px] text-slate-600 dark:text-slate-300">
                    <div>{{ row.minIosOs }}</div>
                    <div>{{ row.minAndroidApi }}</div>
                  </td>
                  <td class="max-w-xs px-3 py-2.5 align-top text-[11px] text-slate-600 dark:text-slate-300">
                    {{ row.notes ?? '-' }}
                  </td>
                  <td class="px-3 py-2.5 align-top text-right">
                    <div class="inline-flex items-center gap-1">
                      <button
                        type="button"
                        title="Sửa dòng"
                        class="rounded p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                        @click="openEditCompat(row)"
                      >
                        <Pencil class="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Xóa dòng"
                        class="rounded p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/20"
                        @click="handleDeleteCompatRow(row)"
                      >
                        <Trash2 class="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <SdkEditorDrawer
      v-model:open="editorOpen"
      :mode="editorMode"
      :initial-sdk="editingSdk"
      :initial-release="editingRelease"
      :target-sdk-id="editingTargetSdkId"
      :target-sdk-name="editingTargetSdkName"
      :target-sdk-flows="editingTargetSdkFlows"
      :initial-compatibility="editingCompatRow"
      :initial-flow="editingFlow"
      :initial-snapshot="editingSnapshot"
      :initial-capability="editingCapability"
      @submit="handleEditorSubmit"
    />
  </section>
</template>

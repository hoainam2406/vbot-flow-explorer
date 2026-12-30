<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  Compass,
  Download,
  FileText,
  GitBranch,
  History,
  Layers,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-vue-next';
import { copyTextToClipboard, downloadTextFile } from '../core/downloadHelper';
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
  SDK_DISTRIBUTION_LABELS,
  SDK_LIFECYCLE_LABELS,
  SDK_ROLE_LABELS,
  SDK_VISIBILITY_LABELS,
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
import SdkCatalogSidebar from './sdk/SdkCatalogSidebar.vue';
import SdkEditorDrawer, {
  type SdkEditorMode,
  type SdkEditorPayload,
} from './SdkEditorDrawer.vue';
import SdkFlowsPanel from './SdkFlowsPanel.vue';
import SdkMatrixTab from './sdk/SdkMatrixTab.vue';
import SdkOverviewTab from './sdk/SdkOverviewTab.vue';
import SdkReleasesTab from './sdk/SdkReleasesTab.vue';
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

const selectedSdk = computed<SdkPackage | null>(() => {
  const exact = filteredSdks.value.find((s) => s.id === selectedSdkId.value);
  return exact ?? filteredSdks.value[0] ?? null;
});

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

const copyShareLink = async () => {
  const ok = await copyTextToClipboard(window.location.href);
  pushToast(
    ok ? 'Đã sao chép liên kết chia sẻ' : 'Không thể sao chép liên kết',
    ok ? 'success' : 'error',
  );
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
          title="Sao chép liên kết chia sẻ"
          class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
          @click="copyShareLink"
        >
          <Link2 class="h-3.5 w-3.5" />
          <span class="hidden md:inline">Copy link</span>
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
        <SdkCatalogSidebar
          :sdks="filteredSdks"
          :total-count="props.registry.sdks.length"
          :selected-sdk-id="selectedSdk?.id ?? selectedSdkId"
          v-model:collapsed="sidebarCollapsed"
          v-model:group-filter="groupFilter"
          v-model:visibility-filter="visibilityFilter"
          v-model:query="catalogQuery"
          @update:selected-sdk-id="selectedSdkId = $event"
        />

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
              <SdkOverviewTab
                v-if="detailTab === 'overview'"
                :sdk="selectedSdk"
                @jump-node="emit('jumpNode', $event)"
                @edit-release="openEditRelease(selectedSdk, $event)"
                @delete-release="handleDeleteRelease(selectedSdk, $event)"
              />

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
      <SdkReleasesTab
        v-else-if="activeTab === 'releases'"
        :sdks="props.registry.sdks"
        :releases="filteredReleases"
        v-model:sdk-filter="releaseSdkFilter"
        v-model:channel-filter="releaseChannelFilter"
        v-model:breaking-only="releaseBreakingOnly"
        v-model:query="releaseQuery"
        :has-release-target="Boolean(releaseTargetSdk)"
        @create-release="releaseTargetSdk && openCreateRelease(releaseTargetSdk)"
        @edit-release="openEditRelease"
        @delete-release="handleDeleteRelease"
      />

      <!-- TAB 3: COMPATIBILITY MATRIX (FULL-PAGE) -->
      <SdkMatrixTab
        v-else
        :rows="filteredMatrixRows"
        :total-count="props.registry.compatibilityMatrix.length"
        v-model:status-filter="matrixStatusFilter"
        @create-row="openCreateCompat"
        @edit-row="openEditCompat"
        @delete-row="handleDeleteCompatRow"
      />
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

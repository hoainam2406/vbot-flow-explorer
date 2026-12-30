<script setup lang="ts">
import { computed, defineAsyncComponent, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Grid2x2,
  HelpCircle,
  Layers,
  Link2,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PlayCircle,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
} from 'lucide-vue-next';
import { miniAppRegistry } from 'virtual:miniapp-registry';
import { miniAppUiCatalog } from 'virtual:miniapp-ui-catalog';
import { FLOW_EXPLORER_KEY } from '../composables/useFlowExplorer';
import { useTheme } from '../composables/useTheme';
import { useToast } from '../composables/useToast';
import { createSecretClickTracker } from '../core/adminAccess';
import { copyTextToClipboard, downloadTextFile } from '../core/downloadHelper';
import {
  loadStudioBannerDismissed,
  saveStudioBannerDismissed,
  STUDIO_TOUR_STEPS,
  type BridgeModalTabId,
  type StudioQuickRecipe,
} from '../core/miniAppStudioGuide';
import {
  BRIDGE_PARITY_ALERTS,
  CORE_BRIDGE_SPECS,
  exportMiniAppBridgeMarkdown,
  MINI_APP_CATALOG,
  MINI_APP_SIMULATOR_FLOWS,
  type MiniAppCatalogEntry,
} from '../data/miniAppBridgeCatalog';
import {
  buildMiniAppCatalogFromRegistry,
  deleteMiniAppRegistryRecord,
  loadMiniAppRegistryDraft,
  saveMiniAppRegistryDraft,
  saveMiniAppRegistryToWorkspace,
  scanLocalMiniAppReposClient,
  upsertMiniAppRegistryRecord,
} from '../core/miniAppRegistryStore';
import type {
  MiniAppLocalScanReport,
  MiniAppRegistryFile,
  MiniAppRegistryRecord,
} from '../data/miniAppRegistrySchema';
import BridgeFlowSimulator from './BridgeFlowSimulator.vue';
import MiniAppCatalogTab from './miniapp/MiniAppCatalogTab.vue';
import MiniAppDevStudio from './MiniAppDevStudio.vue';
import MiniAppParityTab from './miniapp/MiniAppParityTab.vue';
import MiniAppPermissionsPanel from './MiniAppPermissionsPanel.vue';
import MiniAppProtocolTab from './miniapp/MiniAppProtocolTab.vue';
import MiniAppRegistryEditorDrawer from './MiniAppRegistryEditorDrawer.vue';
import MiniAppStudioGuidePopover from './MiniAppStudioGuidePopover.vue';
import MiniAppStudioTourOverlay from './MiniAppStudioTourOverlay.vue';
import MiniAppToolsTab from './miniapp/MiniAppToolsTab.vue';
import TechPlatformSwitcher from './TechPlatformSwitcher.vue';

const MiniAppUiKitPanel = __ENABLE_TECH_MODE__
  ? defineAsyncComponent(() => import('./MiniAppUiKitPanel.vue'))
  : null;

export interface MiniAppBridgeLaunchContext {
  tab?: 'sandbox' | 'simulator' | 'protocol' | 'ui-kit' | 'catalog' | 'permissions' | 'parity' | 'tools';
  flowId?: string;
  subFlowId?: string;
  miniAppId?: string;
  componentId?: string;
}

const props = defineProps<{
  open: boolean;
  initialContext?: MiniAppBridgeLaunchContext | null;
  standaloneMode?: boolean;
  registry?: MiniAppRegistryFile | null;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  'update:registry': [registry: MiniAppRegistryFile];
  requestUnlock: [];
  contextChange: [context: MiniAppBridgeLaunchContext];
}>();

const explorer = inject(FLOW_EXPLORER_KEY);
if (!explorer) {
  throw new Error('FLOW_EXPLORER_KEY must be provided');
}

const { isDark, toggleTheme } = useTheme();
const { pushToast } = useToast();
const secretClickTracker = createSecretClickTracker();

type ModalTab = 'sandbox' | 'simulator' | 'protocol' | 'ui-kit' | 'catalog' | 'permissions' | 'parity' | 'tools';

const activeTab = ref<ModalTab>('sandbox');
const toolsSubTab = ref<'validator' | 'starter'>('validator');
const validatorIncomingJson = ref('');

// Mini App Registry state (Group 2)
const baseRegistry: MiniAppRegistryFile = miniAppRegistry ?? {
  schemaVersion: '1.0',
  updatedAt: '2026-12-25',
  targetSdkVersions: { webSdk: '1.3.3', uiKit: '1.8.3', iosSdk: '0.1.0-31a4302', androidSdk: '1.5.0' },
  apps: MINI_APP_CATALOG.map((c) => ({
    id: c.id,
    nameVi: c.nameVi,
    nameEn: c.nameEn,
    category: c.category,
    placement: c.placement,
    accessLevel: c.accessLevel,
    bridgeTier: c.bridgeTier,
    lifecycle: c.placement === 'hidden_setting' ? 'hidden' : c.placement === 'in_call' ? 'in_call_only' : 'active',
    version: '1.0.0',
    signatureStatus: 'pending',
    iosPermissionRule: c.iosPermissionRule,
    androidPermissionRule: c.androidPermissionRule,
    customActions: c.customActions ?? [],
    simulatorFlowId: c.simulatorFlowId,
    relatedNodeId: c.relatedNodeId,
    parityNote: c.parityNote,
    branchNotes: {},
  })),
};
const localRegistryState = ref<MiniAppRegistryFile>(loadMiniAppRegistryDraft() ?? baseRegistry);
const registryState = computed<MiniAppRegistryFile>(() => props.registry ?? localRegistryState.value);
const setRegistryState = (next: MiniAppRegistryFile) => {
  localRegistryState.value = next;
  emit('update:registry', next);
};
const activeCatalog = computed<MiniAppCatalogEntry[]>(() =>
  buildMiniAppCatalogFromRegistry(registryState.value),
);
const registryById = computed(() => {
  const map = new Map<string, MiniAppRegistryRecord>();
  for (const app of registryState.value.apps) map.set(app.id, app);
  return map;
});
const devUrlByAppId = computed<Record<string, string>>(() => {
  const out: Record<string, string> = {};
  for (const app of registryState.value.apps) {
    if (app.devUrl && app.devUrl.trim()) {
      out[app.id] = app.devUrl.trim();
    }
  }
  return out;
});
const editorOpen = ref(false);
const editorRecord = ref<MiniAppRegistryRecord | null>(null);
const editorIsNew = ref(false);
const editorSaving = ref(false);
const scanReport = ref<MiniAppLocalScanReport | null>(null);
const scanningLocal = ref(false);

const openCreateAppDrawer = () => {
  if (props.standaloneMode) return;
  editorRecord.value = null;
  editorIsNew.value = true;
  editorOpen.value = true;
};

const openEditAppDrawer = (app: MiniAppRegistryRecord | MiniAppCatalogEntry) => {
  if (props.standaloneMode) return;
  const existing = registryById.value.get(app.id);
  editorRecord.value = existing ?? {
    id: app.id,
    nameVi: app.nameVi,
    nameEn: app.nameEn,
    category: app.category,
    placement: app.placement,
    accessLevel: app.accessLevel,
    bridgeTier: app.bridgeTier,
    lifecycle: 'active',
    version: '1.0.0',
    signatureStatus: 'pending',
    iosPermissionRule: app.iosPermissionRule,
    androidPermissionRule: app.androidPermissionRule,
    customActions: app.customActions ?? [],
    simulatorFlowId: app.simulatorFlowId,
    relatedNodeId: app.relatedNodeId,
    parityNote: app.parityNote,
    branchNotes: {},
  };
  editorIsNew.value = false;
  editorOpen.value = true;
};

const handleSaveRegistryRecord = async (record: MiniAppRegistryRecord, persistToDisk: boolean) => {
  if (props.standaloneMode) return;
  const next = upsertMiniAppRegistryRecord(registryState.value, record);
  setRegistryState(next);
  saveMiniAppRegistryDraft(next);
  if (!persistToDisk) {
    editorOpen.value = false;
    pushToast(`Đã lưu nháp ${record.id}`, 'success');
    return;
  }
  editorSaving.value = true;
  const res = await saveMiniAppRegistryToWorkspace(next);
  editorSaving.value = false;
  if (res.ok) {
    editorOpen.value = false;
    pushToast(`Đã ghi ${record.id} vào data/miniapps.json`, 'success');
  } else {
    pushToast(`Lưu nháp OK, ghi đĩa lỗi: ${res.error}`, 'error');
  }
};

const handleDeleteRegistryRecord = async (appId: string, persistToDisk: boolean) => {
  if (props.standaloneMode) return;
  const next = deleteMiniAppRegistryRecord(registryState.value, appId);
  if (next.apps.length === 0) {
    pushToast('Không thể xoá Mini App cuối cùng trong Registry.', 'error');
    return;
  }
  setRegistryState(next);
  saveMiniAppRegistryDraft(next);
  if (!persistToDisk) {
    editorOpen.value = false;
    pushToast(`Đã xoá ${appId} khỏi bản nháp Registry`, 'info');
    return;
  }
  editorSaving.value = true;
  const res = await saveMiniAppRegistryToWorkspace(next);
  editorSaving.value = false;
  if (res.ok) {
    editorOpen.value = false;
    pushToast(`Đã xoá ${appId} và cập nhật data/miniapps.json`, 'success');
  } else {
    pushToast(`Đã xoá bản nháp, ghi data/miniapps.json lỗi: ${res.error}`, 'error');
  }
};

const runLocalMiniAppScan = async () => {
  if (props.standaloneMode) return;
  scanningLocal.value = true;
  const res = await scanLocalMiniAppReposClient(undefined, registryState.value);
  scanningLocal.value = false;
  if (res.ok) {
    scanReport.value = res.report;
    pushToast(`Đã quét ${res.report.items.length} repo vb-ma-* (${res.report.issueCount} cảnh báo)`, 'info');
  } else {
    pushToast(`Không thể quét repo local: ${res.error}`, 'error');
  }
};

const handleValidateGeneratedManifest = (manifestJson: string) => {
  validatorIncomingJson.value = manifestJson;
  toolsSubTab.value = 'validator';
  activeTab.value = 'tools';
};
const sidebarCollapsed = ref(false);
const studioAppId = ref<string>('vb-ma-autodial');
const uiKitComponentId = ref<string | undefined>(undefined);
const devStudioRef = ref<InstanceType<typeof MiniAppDevStudio> | null>(null);
const guidePopoverOpen = ref(false);
const tourActive = ref(false);
const tourStepIndex = ref(0);
const studioBannerDismissed = ref(loadStudioBannerDismissed());
const selectedFlowId = ref<string>(MINI_APP_SIMULATOR_FLOWS[0]?.id ?? 'flow-autodial');
const selectedSubFlowId = ref<string | undefined>(undefined);
const permissionsFilterAppId = ref('');

const catalogQuery = ref('');

const copiedKey = ref<string | null>(null);
const copiedSpecMd = ref(false);
let copyResetTimer: ReturnType<typeof setTimeout> | null = null;
let specResetTimer: ReturnType<typeof setTimeout> | null = null;

const close = () => {
  if (props.standaloneMode) return;
  emit('update:open', false);
};

const copyShareLink = async () => {
  const ok = await copyTextToClipboard(window.location.href);
  pushToast(
    ok ? 'Đã sao chép liên kết chia sẻ' : 'Không thể sao chép liên kết',
    ok ? 'success' : 'error',
  );
};

const handleBrandClick = () => {
  if (!props.standaloneMode) return;
  if (secretClickTracker.registerClick()) {
    emit('requestUnlock');
  }
};

const onToggleTheme = () => {
  const next = toggleTheme();
  pushToast(next === 'dark' ? 'Đã chuyển sang giao diện Tối' : 'Đã chuyển sang giao diện Sáng', 'info');
};

const jumpToCanvasNode = (nodeId: string) => {
  if (props.standaloneMode) return;
  close();
  explorer.jumpToNode(nodeId);
};

const openPermissionsForApp = (appId: string) => {
  permissionsFilterAppId.value = appId;
  activeTab.value = 'permissions';
};

const openDevStudioForApp = (appId: string) => {
  studioAppId.value = appId;
  activeTab.value = 'sandbox';
};

const startStudioTour = async () => {
  guidePopoverOpen.value = false;
  activeTab.value = 'sandbox';
  tourStepIndex.value = 0;
  await nextTick();
  const firstStep = STUDIO_TOUR_STEPS[0];
  if (firstStep) {
    await devStudioRef.value?.prepareForTourStep(firstStep);
  }
  tourActive.value = true;
};

const handleTourStepChange = async (nextIdx: number) => {
  tourStepIndex.value = nextIdx;
  await nextTick();
  const step = STUDIO_TOUR_STEPS[nextIdx];
  if (step) {
    await devStudioRef.value?.prepareForTourStep(step);
  }
};

const handleTourClose = (completed: boolean) => {
  tourActive.value = false;
  if (completed) {
    saveStudioBannerDismissed(true);
    studioBannerDismissed.value = true;
    devStudioRef.value?.setBannerDismissed(true);
  }
};

const handleRunQuickRecipe = async (recipe: StudioQuickRecipe) => {
  guidePopoverOpen.value = false;
  tourActive.value = false;
  activeTab.value = 'sandbox';
  await nextTick();
  await devStudioRef.value?.runQuickRecipe(recipe);
};

const handleRestoreBanner = async () => {
  saveStudioBannerDismissed(false);
  studioBannerDismissed.value = false;
  guidePopoverOpen.value = false;
  activeTab.value = 'sandbox';
  await nextTick();
  devStudioRef.value?.setBannerDismissed(false);
};

const handleGuideJumpTab = (tab: BridgeModalTabId) => {
  guidePopoverOpen.value = false;
  if (tab !== 'permissions') {
    permissionsFilterAppId.value = '';
  }
  activeTab.value = tab;
};

const runSimulatorFlow = (flowId: string, subFlowId?: string) => {
  selectedFlowId.value = flowId;
  selectedSubFlowId.value = subFlowId;
  activeTab.value = 'simulator';
};

const copyValue = async (key: string, value: string) => {
  const ok = await copyTextToClipboard(value);
  if (ok) {
    copiedKey.value = key;
    pushToast('Đã sao chép vào clipboard', 'success');
    if (copyResetTimer) clearTimeout(copyResetTimer);
    copyResetTimer = setTimeout(() => {
      copiedKey.value = null;
    }, 1500);
  }
};

const copyMarkdownSpec = async () => {
  const ok = await copyTextToClipboard(exportMiniAppBridgeMarkdown());
  if (ok) {
    copiedSpecMd.value = true;
    pushToast('Đã sao chép Spec Markdown', 'success');
    if (specResetTimer) clearTimeout(specResetTimer);
    specResetTimer = setTimeout(() => {
      copiedSpecMd.value = false;
    }, 2000);
  }
};

const downloadMarkdownSpec = () => {
  downloadTextFile(
    'vbot-miniapp-bridge-spec.md',
    exportMiniAppBridgeMarkdown(),
    'text/markdown;charset=utf-8',
  );
  pushToast('Đã tải file Spec Markdown (.md)', 'success');
};

const onWindowKeyDown = (event: KeyboardEvent) => {
  if (!props.open) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    if (tourActive.value) {
      handleTourClose(false);
      return;
    }
    if (guidePopoverOpen.value) {
      guidePopoverOpen.value = false;
      return;
    }
    if (!props.standaloneMode) {
      close();
    }
  }
};

const SIDEBAR_TABS = computed<Array<{
  id: ModalTab;
  label: string;
  icon: typeof Terminal;
  badge?: number;
  activeCls: string;
  badgeCls?: string;
}>>(() => [
  {
    id: 'sandbox',
    label: 'Dev Studio · Mô phỏng',
    icon: Terminal,
    activeCls:
      'bg-cyan-50 text-cyan-800 ring-1 ring-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:ring-cyan-500/35',
  },
  {
    id: 'simulator',
    label: 'Chạy thử luồng',
    icon: PlayCircle,
    badge: MINI_APP_SIMULATOR_FLOWS.length,
    activeCls:
      'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/35',
    badgeCls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  },
  {
    id: 'protocol',
    label: 'Tra cứu Hàm & Event',
    icon: BookOpen,
    badge: CORE_BRIDGE_SPECS.length,
    activeCls:
      'bg-slate-100 text-slate-900 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-white dark:ring-slate-700',
    badgeCls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  },
  {
    id: 'ui-kit',
    label: 'UI Kit (@vbotma/ui)',
    icon: Layers,
    badge: miniAppUiCatalog?.components.length ?? 61,
    activeCls:
      'bg-cyan-50 text-cyan-800 ring-1 ring-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:ring-cyan-500/35',
    badgeCls: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300',
  },
  {
    id: 'catalog',
    label: 'Danh mục Mini App',
    icon: Grid2x2,
    badge: activeCatalog.value.length,
    activeCls:
      'bg-cyan-50 text-cyan-800 ring-1 ring-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:ring-cyan-500/35',
    badgeCls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  },
  {
    id: 'permissions',
    label: 'Quản lý Quyền (RBAC)',
    icon: ShieldCheck,
    activeCls:
      'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/35',
  },
  {
    id: 'parity',
    label: 'Lệch iOS ↔ Android',
    icon: AlertTriangle,
    badge: BRIDGE_PARITY_ALERTS.length,
    activeCls:
      'bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/35',
    badgeCls:
      'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
  },
  {
    id: 'tools',
    label: 'Kiểm duyệt & Khởi tạo',
    icon: Sparkles,
    activeCls:
      'bg-violet-50 text-violet-800 ring-1 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/35',
  },
]);

const ACTIVE_TAB_META = computed<Record<
  Exclude<ModalTab, 'sandbox'>,
  { title: string; subtitle: string }
>>(() => ({
  simulator: {
    title: 'Chạy thử luồng giao tiếp (4-lane SVG)',
    subtitle: 'Mô phỏng từng bước tuần tự giữa Mini App, @vbotma/sdk, Host Native và Backend',
  },
  protocol: {
    title: 'Tra cứu Hàm & Event (@vbotma/sdk)',
    subtitle: 'Danh sách hàm gửi lên Host, Host Action, sự kiện đẩy xuống và handler iOS/Android',
  },
  'ui-kit': {
    title: `Mini App UI Kit (${miniAppUiCatalog?.packageName ?? '@vbotma/ui'} v${miniAppUiCatalog?.version ?? '1.8.3'})`,
    subtitle: 'Xem giao diện thật Svelte 5 của 61 nhóm component, tuỳ chỉnh props trực tiếp và copy code sử dụng',
  },
  catalog: {
    title: `Danh mục ${activeCatalog.value.length} Mini App`,
    subtitle: 'Registry phiên bản, vòng đời, Drift Radar local (vb-ma-*), ghi chú nhánh và Custom Host Action',
  },
  permissions: {
    title: 'Quản lý Quyền 2 tầng (RBAC)',
    subtitle: 'Đối chiếu giao của manifest.json và phân quyền vai trò User trên Host',
  },
  parity: {
    title: `Lệch iOS ↔ Android (${BRIDGE_PARITY_ALERTS.length})`,
    subtitle: 'Các điểm khác biệt giữa Swift Host và Kotlin Host ảnh hưởng trực tiếp tới Mini App',
  },
  tools: {
    title: 'Kiểm duyệt Manifest & Khởi tạo Mini App',
    subtitle: 'Đánh giá sẵn sàng phát hành (Readiness Score), tính Host tối thiểu và sinh starter kit Svelte 5',
  },
}));

const selectSidebarTab = (tab: ModalTab) => {
  if (tab !== 'permissions') {
    permissionsFilterAppId.value = '';
  }
  activeTab.value = tab;
};

const serializeContextKey = (ctx?: MiniAppBridgeLaunchContext | null): string =>
  JSON.stringify({
    tab: ctx?.tab ?? 'sandbox',
    miniAppId: ctx?.miniAppId ?? null,
    componentId: ctx?.componentId ?? null,
    flowId: ctx?.flowId ?? null,
    subFlowId: ctx?.subFlowId ?? null,
  });

let lastEmittedKey: string | null = null;
let wasOpen = false;

watch(
  () => [props.open, props.initialContext] as const,
  ([isOpen, ctx]) => {
    if (!isOpen) {
      wasOpen = false;
      lastEmittedKey = null;
      guidePopoverOpen.value = false;
      tourActive.value = false;
      window.removeEventListener('keydown', onWindowKeyDown, true);
      return;
    }

    const isOpening = !wasOpen;
    if (!isOpening && lastEmittedKey !== null && serializeContextKey(ctx) === lastEmittedKey) {
      return;
    }
    wasOpen = true;

    if (isOpening) {
      window.addEventListener('keydown', onWindowKeyDown, true);
      studioBannerDismissed.value = loadStudioBannerDismissed();
    }

    activeTab.value = ctx?.tab ?? 'sandbox';

    if (ctx?.miniAppId && /^vb-ma-[a-z0-9-]+$/i.test(ctx.miniAppId)) {
      studioAppId.value = ctx.miniAppId;
    }
    if (isOpening || ctx?.tab === 'ui-kit' || ctx?.componentId !== undefined) {
      uiKitComponentId.value = ctx?.componentId;
    }
    if (ctx?.flowId && MINI_APP_SIMULATOR_FLOWS.some((f) => f.id === ctx.flowId)) {
      selectedFlowId.value = ctx.flowId;
      const matchedFlow = MINI_APP_SIMULATOR_FLOWS.find((f) => f.id === ctx.flowId);
      selectedSubFlowId.value =
        ctx.subFlowId && matchedFlow?.subFlows?.some((sf) => sf.id === ctx.subFlowId)
          ? ctx.subFlowId
          : undefined;
    } else if (ctx?.subFlowId) {
      const currentFlow = MINI_APP_SIMULATOR_FLOWS.find((f) => f.id === selectedFlowId.value);
      selectedSubFlowId.value = currentFlow?.subFlows?.some((sf) => sf.id === ctx.subFlowId)
        ? ctx.subFlowId
        : undefined;
    } else if (isOpening) {
      selectedSubFlowId.value = undefined;
    }
    if (isOpening || ctx?.tab === 'catalog') {
      catalogQuery.value =
        ctx?.tab === 'catalog' && ctx.miniAppId && /^vb-ma-[a-z0-9-]+$/i.test(ctx.miniAppId)
          ? ctx.miniAppId
          : '';
    }
    if (isOpening || ctx?.tab === 'permissions') {
      permissionsFilterAppId.value =
        ctx?.tab === 'permissions' && ctx.miniAppId && /^vb-ma-[a-z0-9-]+$/i.test(ctx.miniAppId)
          ? ctx.miniAppId
          : '';
    }
  },
  { immediate: true },
);

watch(activeTab, (tab) => {
  if (tab !== 'permissions') {
    permissionsFilterAppId.value = '';
  }
});

watch(
  [
    () => props.open,
    activeTab,
    studioAppId,
    uiKitComponentId,
    selectedFlowId,
    selectedSubFlowId,
    permissionsFilterAppId,
  ],
  ([isOpen, tab, appId, componentId, flowId, subFlowId, permAppId]) => {
    if (!isOpen) return;
    const payload: MiniAppBridgeLaunchContext = {
      tab,
      ...(tab === 'sandbox' && appId ? { miniAppId: appId } : {}),
      ...(tab === 'ui-kit' && appId ? { miniAppId: appId } : {}),
      ...(tab === 'ui-kit' && componentId ? { componentId } : {}),
      ...(tab === 'permissions' && permAppId ? { miniAppId: permAppId } : {}),
      ...(tab === 'simulator' && flowId ? { flowId } : {}),
      ...(tab === 'simulator' && subFlowId ? { subFlowId } : {}),
    };
    lastEmittedKey = serializeContextKey(payload);
    emit('contextChange', payload);
  },
);

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onWindowKeyDown, true);
  if (copyResetTimer) clearTimeout(copyResetTimer);
  if (specResetTimer) clearTimeout(specResetTimer);
});
</script>

<template>
  <div
    v-if="props.open"
    role="region"
    aria-label="Mini App Studio — Cầu nối Host App và Mini App"
    class="flex h-full w-full min-h-0 flex-col overflow-hidden bg-slate-50 lg:flex-row dark:bg-[#090d16]"
  >
    <!-- Vertical Sidebar (Horizontal bar on < lg, collapsible rail/drawer on lg+) -->
    <aside
      class="flex shrink-0 flex-col border-b border-slate-200 bg-white transition-all duration-200 lg:border-r lg:border-b-0 dark:border-slate-800 dark:bg-[#0b1120]"
      :class="sidebarCollapsed ? 'lg:w-16' : 'lg:w-60'"
    >
      <!-- Sidebar Header -->
      <div
        class="flex items-center justify-between gap-2 border-b border-slate-200/80 px-3 py-2.5 dark:border-slate-800/80"
        :class="sidebarCollapsed ? 'lg:justify-center lg:px-2' : ''"
      >
        <div
          v-if="!sidebarCollapsed"
          class="flex min-w-0 select-none items-center gap-2.5"
          @click="handleBrandClick"
        >
          <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:ring-cyan-500/35">
            <ArrowLeftRight class="h-4 w-4" />
          </span>
          <div class="min-w-0">
            <div class="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
              Mini App Studio
            </div>
            <div class="truncate font-mono text-[10px] font-medium text-slate-500 dark:text-slate-400">
              {{ activeCatalog.length }} app · {{ MINI_APP_SIMULATOR_FLOWS.length }} luồng
            </div>
          </div>
        </div>

        <button
          type="button"
          class="hidden shrink-0 rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 lg:inline-flex dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          :title="sidebarCollapsed ? 'Mở rộng Sidebar' : 'Thu gọn Sidebar'"
          :aria-label="sidebarCollapsed ? 'Mở rộng Sidebar' : 'Thu gọn Sidebar'"
          @click="sidebarCollapsed = !sidebarCollapsed"
        >
          <PanelLeftOpen v-if="sidebarCollapsed" class="h-4 w-4" />
          <PanelLeftClose v-else class="h-4 w-4" />
        </button>

        <!-- Mobile quick actions (< lg) -->
        <div class="flex items-center gap-1.5 lg:hidden">
          <button
            type="button"
            title="Sao chép liên kết chia sẻ"
            aria-label="Sao chép liên kết chia sẻ"
            class="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            @click="copyShareLink"
          >
            <Link2 class="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-lg border border-cyan-200 bg-cyan-50 px-2 py-1 text-[11px] font-semibold text-cyan-800 transition hover:bg-cyan-100 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25"
            @click="guidePopoverOpen = true"
          >
            <HelpCircle class="h-3.5 w-3.5" />
            Hướng dẫn
          </button>
          <button
            v-if="props.standaloneMode"
            type="button"
            :aria-label="isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'"
            :title="isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'"
            class="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            @click="onToggleTheme"
          >
            <Sun v-if="isDark" class="h-3.5 w-3.5 text-amber-400" />
            <Moon v-else class="h-3.5 w-3.5" />
          </button>
          <button
            v-if="!props.standaloneMode"
            type="button"
            class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            @click="close"
          >
            <ArrowLeft class="h-3.5 w-3.5" />
            Sơ đồ
          </button>
        </div>
      </div>

      <!-- 6 Navigation Items -->
      <nav
        data-studio-tour="modal-tabs"
        role="tablist"
        aria-label="Mục trong Cầu nối Mini App"
        class="flex flex-row gap-1 overflow-x-auto p-2 lg:flex-1 lg:flex-col lg:overflow-x-visible lg:overflow-y-auto"
      >
        <button
          v-for="tab in SIDEBAR_TABS"
          :key="tab.id"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.id"
          :title="tab.label"
          class="group flex shrink-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition"
          :class="[
            activeTab === tab.id
              ? tab.activeCls
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-200',
            sidebarCollapsed ? 'lg:justify-center lg:px-2' : 'lg:w-full lg:justify-between',
          ]"
          @click="selectSidebarTab(tab.id)"
        >
          <span class="flex min-w-0 items-center gap-2.5">
            <component :is="tab.icon" class="h-4 w-4 shrink-0" />
            <span
              class="truncate"
              :class="sidebarCollapsed ? 'lg:hidden' : ''"
            >
              {{ tab.label }}
            </span>
          </span>
          <span
            v-if="tab.badge !== undefined"
            class="rounded-full px-1.5 py-0.2 font-mono text-[10px] font-bold"
            :class="[
              tab.badgeCls ?? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
              sidebarCollapsed ? 'lg:hidden' : '',
            ]"
          >
            {{ tab.badge }}
          </span>
        </button>
      </nav>

      <!-- Desktop Sidebar Footer -->
      <div
        class="hidden flex-col gap-1 border-t border-slate-200/80 p-2 lg:flex dark:border-slate-800/80"
      >
        <button
          type="button"
          class="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          :class="sidebarCollapsed ? 'justify-center px-2' : 'w-full'"
          title="Sao chép liên kết chia sẻ"
          @click="copyShareLink"
        >
          <Link2 class="h-4 w-4 shrink-0" />
          <span v-if="!sidebarCollapsed" class="truncate">Copy link</span>
        </button>
        <button
          type="button"
          class="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-cyan-700 transition hover:bg-cyan-50 dark:text-cyan-300 dark:hover:bg-cyan-500/15"
          :class="sidebarCollapsed ? 'justify-center px-2' : 'w-full'"
          title="Mở hướng dẫn dùng Dev Studio, chạy lại Tour hoặc xem 5 kịch bản thực hành mẫu"
          @click="guidePopoverOpen = true"
        >
          <HelpCircle class="h-4 w-4 shrink-0" />
          <span v-if="!sidebarCollapsed" class="truncate">Hướng dẫn &amp; Tour</span>
        </button>
        <button
          v-if="props.standaloneMode"
          type="button"
          class="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          :class="sidebarCollapsed ? 'justify-center px-2' : 'w-full'"
          :title="isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'"
          :aria-label="isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'"
          @click="onToggleTheme"
        >
          <Sun v-if="isDark" class="h-4 w-4 shrink-0 text-amber-400" />
          <Moon v-else class="h-4 w-4 shrink-0" />
          <span v-if="!sidebarCollapsed" class="truncate">
            {{ isDark ? 'Giao diện Sáng' : 'Giao diện Tối' }}
          </span>
        </button>
        <button
          v-if="!props.standaloneMode"
          type="button"
          class="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          :class="sidebarCollapsed ? 'justify-center px-2' : 'w-full'"
          title="Quay lại Sơ đồ luồng"
          @click="close"
        >
          <ArrowLeft class="h-4 w-4 shrink-0" />
          <span v-if="!sidebarCollapsed" class="truncate">Quay lại Sơ đồ</span>
        </button>
      </div>
    </aside>

    <!-- Main Workspace Area -->
    <main class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-white dark:bg-[#0f172a]">
      <!-- Thin Context Header for non-sandbox tabs -->
      <div
        v-if="activeTab !== 'sandbox'"
        class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-2.5 dark:border-slate-800 dark:bg-slate-900/70"
      >
        <div class="min-w-0">
          <h2 class="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
            {{ ACTIVE_TAB_META[activeTab].title }}
          </h2>
          <p class="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
            {{ ACTIVE_TAB_META[activeTab].subtitle }}
          </p>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <button
            type="button"
            title="Sao chép liên kết chia sẻ"
            class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            @click="copyShareLink"
          >
            <Link2 class="h-3.5 w-3.5" />
            <span class="hidden sm:inline">Copy link</span>
          </button>
          <TechPlatformSwitcher :show-parity="false" />
        </div>
      </div>

      <!-- TAB 1: Interactive Mini App Dev Studio & Sandbox -->
      <MiniAppDevStudio
        v-if="activeTab === 'sandbox'"
        ref="devStudioRef"
        :initial-app-id="studioAppId"
        :platform-mode="explorer.platformMode.value"
        :catalog="activeCatalog"
        :dev-url-by-app-id="devUrlByAppId"
        @app-changed="studioAppId = $event"
        @open-flow="runSimulatorFlow"
        @start-tour="startStudioTour"
        @open-guide="guidePopoverOpen = true"
        @banner-dismissed-change="studioBannerDismissed = $event"
      />

          <!-- TAB 2: Interactive Simulator -->
          <div v-else-if="activeTab === 'simulator'" class="min-h-0 flex-1 overflow-hidden">
            <BridgeFlowSimulator
              :flows="MINI_APP_SIMULATOR_FLOWS"
              :selected-flow-id="selectedFlowId"
              :selected-sub-flow-id="selectedSubFlowId"
              :platform-mode="explorer.platformMode.value"
              :hide-canvas-links="props.standaloneMode"
              @select-flow="
                (id) => {
                  selectedFlowId = id;
                  selectedSubFlowId = undefined;
                }
              "
              @select-sub-flow="selectedSubFlowId = $event"
              @jump-node="jumpToCanvasNode"
            />
          </div>

          <!-- TAB UI KIT: Live @vbotma/ui Playground -->
          <component
            :is="MiniAppUiKitPanel"
            v-else-if="activeTab === 'ui-kit' && MiniAppUiKitPanel"
            :initial-component-id="uiKitComponentId"
            @select-component="uiKitComponentId = $event"
          />

          <!-- TAB 2: Protocol Reference -->
          <MiniAppProtocolTab
            v-else-if="activeTab === 'protocol'"
            :platform-mode="explorer.platformMode.value"
            :copied-key="copiedKey"
            @copy-value="copyValue"
          />

          <!-- TAB 3: Full Mini App Catalog -->
          <MiniAppCatalogTab
            v-else-if="activeTab === 'catalog'"
            :registry-apps="registryState.apps"
            :active-catalog="activeCatalog"
            :registry-by-id="registryById"
            :active-branch-id="explorer.activeBranchId.value"
            :platform-mode="explorer.platformMode.value"
            :standalone-mode="props.standaloneMode"
            :scanning-local="scanningLocal"
            :scan-report="scanReport"
            :copied-key="copiedKey"
            v-model:query="catalogQuery"
            @copy-value="copyValue"
            @scan-local="runLocalMiniAppScan"
            @create-app="openCreateAppDrawer"
            @edit-app="openEditAppDrawer"
            @open-dev-studio="openDevStudioForApp"
            @run-flow="runSimulatorFlow"
            @open-permissions="openPermissionsForApp"
            @jump-node="jumpToCanvasNode"
          />

          <!-- TAB 4: 2-Tier Mini App Permissions Manager -->
          <MiniAppPermissionsPanel
            v-else-if="activeTab === 'permissions'"
            :platform-mode="explorer.platformMode.value"
            :initial-app-filter="permissionsFilterAppId"
            :hide-canvas-links="props.standaloneMode"
            :catalog="activeCatalog"
            @open-flow="runSimulatorFlow"
            @jump-node="jumpToCanvasNode"
          />

          <!-- TAB 5: Manifest Validator & Starter Generator -->
          <MiniAppToolsTab
            v-else-if="activeTab === 'tools'"
            v-model:sub-tab="toolsSubTab"
            :incoming-manifest-json="validatorIncomingJson"
            @validate-manifest="handleValidateGeneratedManifest"
          />

          <!-- TAB 6: Parity Alerts & Markdown Spec Export -->
          <MiniAppParityTab
            v-else
            :standalone-mode="props.standaloneMode"
            :copied-spec-md="copiedSpecMd"
            @copy-markdown="copyMarkdownSpec"
            @download-markdown="downloadMarkdownSpec"
            @run-flow="runSimulatorFlow"
            @jump-node="jumpToCanvasNode"
          />
    </main>

    <MiniAppStudioGuidePopover
      v-model:open="guidePopoverOpen"
      :banner-dismissed="studioBannerDismissed"
      @start-tour="startStudioTour"
      @run-recipe="handleRunQuickRecipe"
      @jump-tab="handleGuideJumpTab"
      @restore-banner="handleRestoreBanner"
    />

    <MiniAppStudioTourOverlay
      :open="tourActive"
      :steps="STUDIO_TOUR_STEPS"
      :step-index="tourStepIndex"
      @update:step-index="handleTourStepChange"
      @close="handleTourClose"
    />

    <MiniAppRegistryEditorDrawer
      v-if="!props.standaloneMode"
      v-model:open="editorOpen"
      :record="editorRecord"
      :is-new="editorIsNew"
      :saving="editorSaving"
      @save="handleSaveRegistryRecord"
      @delete="handleDeleteRegistryRecord"
    />
  </div>
</template>

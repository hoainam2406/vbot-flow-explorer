<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, provide, ref, watch } from 'vue';
import { Minimize2 } from 'lucide-vue-next';
import dataset from 'virtual:flow-dataset';
import { branches as availableBranches, defaultBranchId, loadBranchDataset } from 'virtual:flow-branches';
import FlowCanvas from './components/FlowCanvas.vue';
import AppWalkthroughOverlay from './components/AppWalkthroughOverlay.vue';
import GuideGlossaryModal from './components/GuideGlossaryModal.vue';
import ScenarioFlowDialog from './components/ScenarioFlowDialog.vue';
import SearchModal from './components/SearchModal.vue';
import ToastHost from './components/ToastHost.vue';
import TopBar from './components/TopBar.vue';
import DetailDrawer from './components/drawer/DetailDrawer.vue';
import type { GovernanceHubTab } from './components/GovernanceHubModal.vue';
import type { ImpactLaunchContext } from './components/ImpactAnalysisModal.vue';
import type { SourcePeekLaunchContext } from './core/sourcePeekClient';
import { useAdminGate } from './composables/useAdminGate';
import { useCodebaseWorkspace } from './composables/useCodebaseWorkspace';
import { useFlowDrafts } from './composables/useFlowDrafts';
import { useHostApiWorkspace } from './composables/useHostApiWorkspace';
import { createFlowExplorerState, FLOW_EXPLORER_KEY } from './composables/useFlowExplorer';
import { computeDagreGraphLayout } from './composables/useGraphLayout';
import { useKeyboardNavigation } from './composables/useKeyboardNavigation';
import { useMiniAppWorkspace } from './composables/useMiniAppWorkspace';
import { useSdkWorkspace } from './composables/useSdkWorkspace';
import { useToast } from './composables/useToast';
import { useWorkspaceUrlSync } from './composables/useWorkspaceUrlSync';
import { getConfiguredAdminPasscodeHash } from './core/adminAccess';
import {
  loadAppTourCompleted,
  resolveTourStepsForTrack,
  saveAppTourCompleted,
  type AppTourStep,
  type AppTourTrack,
  type GuideQuickAction,
} from './core/appTourEngine';
import { exportFlowToPng, exportFlowToSvg, type DiagramExportOptions } from './core/diagramExport';
import { copyTextToClipboard, downloadTextFile, slugifyFilename } from './core/downloadHelper';
import {
  loadSavedExplorerPrefs,
  loadSavedLayoutDirection,
  resolveInitialBranchId,
  resolveInitialExplorerState,
  saveLayoutDirection,
} from './core/explorerPreferences';
import { getNodeDisplayLabel } from './core/graphEngine';
import { exportFlowToMermaid } from './core/mermaidExport';
import { exportNodeOverviewMarkdown } from './core/publicMarkdownExport';
import { resolveVbotWorkUrl, type VbotWorkTaskDraft } from './core/vbotWorkTemplates';
import { loadDevWorkspaceSettings } from './core/workspaceSettings';
import { PUBLIC_TOUR_STEPS } from './data/publicGuideData';
import type { FlowEdgeData, FlowNodeData, Scenario } from './data/schema';

const ParityMatrixModal = __ENABLE_TECH_MODE__
  ? defineAsyncComponent(() => import('./components/ParityMatrixModal.vue'))
  : null;
const MiniAppBridgeModal = __ENABLE_TECH_MODE__
  ? defineAsyncComponent(() => import('./components/MiniAppBridgeModal.vue'))
  : null;
const DevSettingsModal = __ENABLE_TECH_MODE__
  ? defineAsyncComponent(() => import('./components/DevSettingsModal.vue'))
  : null;
const ImpactAnalysisModal = __ENABLE_TECH_MODE__
  ? defineAsyncComponent(() => import('./components/ImpactAnalysisModal.vue'))
  : null;
const DraftBanner = __ENABLE_TECH_MODE__
  ? defineAsyncComponent(() => import('./components/DraftBanner.vue'))
  : null;
const AddFlowElementModal = __ENABLE_TECH_MODE__
  ? defineAsyncComponent(() => import('./components/AddFlowElementModal.vue'))
  : null;
const GovernanceHubModal = __ENABLE_TECH_MODE__
  ? defineAsyncComponent(() => import('./components/GovernanceHubModal.vue'))
  : null;
const EdgeEditorPopover = __ENABLE_TECH_MODE__
  ? defineAsyncComponent(() => import('./components/EdgeEditorPopover.vue'))
  : null;
const ScenarioEditorModal = __ENABLE_TECH_MODE__
  ? defineAsyncComponent(() => import('./components/ScenarioEditorModal.vue'))
  : null;
const SourcePeekModal = __ENABLE_TECH_MODE__
  ? defineAsyncComponent(() => import('./components/SourcePeekModal.vue'))
  : null;
const SdkManagerModal = __ENABLE_TECH_MODE__
  ? defineAsyncComponent(() => import('./components/SdkManagerModal.vue'))
  : null;
const CodebaseNavigatorModal = __ENABLE_TECH_MODE__
  ? defineAsyncComponent(() => import('./components/CodebaseNavigatorModal.vue'))
  : null;
const AdminUnlockModal = __ENABLE_TECH_MODE__
  ? defineAsyncComponent(() => import('./components/AdminUnlockModal.vue'))
  : null;
const CreateVbotWorkTaskModal = __ENABLE_TECH_MODE__
  ? defineAsyncComponent(() => import('./components/CreateVbotWorkTaskModal.vue'))
  : null;

const explorer = createFlowExplorerState(dataset, __ENABLE_TECH_MODE__);
provide(FLOW_EXPLORER_KEY, explorer);
const { pushToast } = useToast();

const hydrated = ref(false);
const searchOpen = ref(false);
const parityOpen = ref(false);
const guideOpen = ref(false);
const tourOpen = ref(false);
const tourSteps = ref<AppTourStep[]>(PUBLIC_TOUR_STEPS);
const tourStepIndex = ref(0);
const tourTrack = ref<AppTourTrack>('overview');
const tourCompleted = ref(loadAppTourCompleted());
const settingsOpen = ref(false);
const settingsInitialTab = ref<'paths' | 'media' | 'backup'>('paths');
const impactOpen = ref(false);
const impactLaunchContext = ref<ImpactLaunchContext | null>(null);
const impactTaskOpen = ref(false);
const impactTaskDraft = ref<VbotWorkTaskDraft | null>(null);
const pendingHostApiTaskCtx = ref<{ branchId: string; entryId: string } | null>(null);
const impactVbotWorkFallbackUrl = computed(() =>
  __ENABLE_TECH_MODE__
    ? resolveVbotWorkUrl(loadDevWorkspaceSettings(), explorer.dataset.app.repoConfig, 'general')
    : '',
);
const addFlowOpen = ref(false);
const addFlowAnchor = ref<FlowNodeData | null>(null);
const governanceOpen = ref(false);
const governanceTab = ref<GovernanceHubTab>('dashboard');
const sourcePeekOpen = ref(false);
const sourcePeekContext = ref<SourcePeekLaunchContext | null>(null);
const edgeEditorOpen = ref(false);
const editingEdge = ref<FlowEdgeData | null>(null);
const editingEdgeParentId = ref('');
const scenarioEditorOpen = ref(false);
const editingScenario = ref<Scenario | null>(null);
const editingScenarioParentId = ref<string | null>(null);
const scenarioRecordedIds = ref<string[] | null>(null);
const branchLoading = ref(false);
let branchSwitchSeq = 0;
let syncToUrl = () => {};
let hydrateAdminWorkspace: () => Promise<void> = async () => {};

const {
  adminPasscodeHash,
  adminGateActive,
  isMiniAppOnlyMode,
  unlockModalOpen,
  adminWorkspaceHydrated,
  handleUnlockSuccess: handleAdminUnlocked,
  lockAdmin: handleLockAdmin,
} = useAdminGate({
  enableTechMode: __ENABLE_TECH_MODE__,
  passcodeHash: __ENABLE_TECH_MODE__ ? getConfiguredAdminPasscodeHash() : '',
  isDev: import.meta.env.DEV,
  onUnlocked: async () => {
    hydrated.value = false;
    const savedPrefs = loadSavedExplorerPrefs();
    const savedDir = loadSavedLayoutDirection();
    miniAppModalOpen.value = false;
    miniAppLaunchContext.value = null;
    await hydrateAdminWorkspace();
    if (isMiniAppOnlyMode.value) return;
    const resolved = resolveInitialExplorerState({
      allowTechMode: __ENABLE_TECH_MODE__,
      search: '',
      hash: '',
      savedPrefs,
    });
    if (savedDir) explorer.setLayoutDirection(savedDir);
    explorer.setAudienceMode(resolved.audienceMode);
    explorer.setPlatformMode(resolved.platformMode);
    hydrated.value = true;
    syncToUrl();
    pushToast('Đã mở khóa chế độ quản lý', 'success');
  },
  onLockReset: () => {
    branchSwitchSeq += 1;
    adminWorkspaceHydrated.value = false;
    parityOpen.value = false;
    governanceOpen.value = false;
    resetDraftsOnLock();
    resetSdkOnLock();
    resetCodebaseOnLock();
    resetHostApiOnLock();
    pendingHostApiTaskCtx.value = null;
    searchOpen.value = false;
    guideOpen.value = false;
    tourOpen.value = false;
    settingsOpen.value = false;
    impactOpen.value = false;
    impactLaunchContext.value = null;
    impactTaskOpen.value = false;
    impactTaskDraft.value = null;
    addFlowOpen.value = false;
    edgeEditorOpen.value = false;
    scenarioEditorOpen.value = false;
    sourcePeekOpen.value = false;
    unlockModalOpen.value = false;
    explorer.setZenMode(false);
    explorer.setAudienceMode('tech');
    explorer.setPlatformMode('compare');
    miniAppLaunchContext.value = { tab: 'sandbox' };
    miniAppModalOpen.value = true;
  },
  onLocked: () => {
    syncToUrl();
    pushToast('Đã khóa về chế độ chỉ xem Mini App Studio', 'info');
  },
});

const importPatchInputRef = ref<HTMLInputElement | null>(null);
const {
  draftPatches, localDevWritable, savingDraft, localGitStatus,
  syncDraftOverlay, loadSavedDraftsForBranch, handleImportPatchFile, triggerImportPatchFromPalette,
  onPalettePatchFileSelected, handleApplyDraftPatch, handleApplyDraftPatches, handleUndoDraftPatch,
  handleDiscardDraftPatches, handleCopyDraftPatch, handleDownloadDraftPatch, handleSaveLocalDraft,
  refreshLocalGitStatus, probeLocalDevWritable, handleHighlightGitDirty,
  invalidatePendingDraftOps, resetOnLock: resetDraftsOnLock,
} = useFlowDrafts({ explorer, isMiniAppOnlyMode, pushToast, importPatchInputRef });

const {
  miniAppModalOpen, miniAppLaunchContext, miniAppActiveRegistry, miniAppUiCatalogRef,
  loadMiniAppWorkspaceRegistries, openMiniAppBridge, handleMiniAppContextChange,
} = useMiniAppWorkspace({
  isMiniAppOnlyMode,
  hydrated,
  onBeforeOpen: () => {
    parityOpen.value = false;
    governanceOpen.value = false;
    sdkManagerOpen.value = false;
    codebaseNavigatorOpen.value = false;
  },
  onSyncUrl: () => syncToUrl(),
});

const {
  sdkManagerOpen, sdkManagerTab, sdkDetailTab, sdkSelectedId, sdkLaunchContext,
  sdkActiveRegistry, sdkUndoStack, sdkHasDraft, sdkSaving, sdkWarningCount,
  openSdkManager, loadSdkRegistryForCurrentBranch, handleUpdateSdkRegistry, handleUndoSdkDraft,
  handleDiscardSdkDraft, handleSaveLocalSdkRegistry, handleImportSdkJson,
  resetOnLock: resetSdkOnLock,
} = useSdkWorkspace({
  activeBranchId: explorer.activeBranchId,
  isMiniAppOnlyMode,
  localDevWritable,
  pushToast,
  onBeforeOpen: () => {
    miniAppModalOpen.value = false;
    parityOpen.value = false;
    governanceOpen.value = false;
    codebaseNavigatorOpen.value = false;
    explorer.setAudienceMode('tech');
  },
});

const {
  codebaseNavigatorOpen, codebaseLaunchContext, codebaseActiveRegistry, codebaseUndoStack,
  codebaseHasDraft, codebaseSaving, openCodebaseNavigator, handleCodebaseContextChange,
  loadCodebaseRegistryForCurrentBranch, handleUpdateCodebaseRegistry, handleUndoCodebaseDraft,
  handleDiscardCodebaseDraft, handleSaveLocalCodebaseRegistry, handleImportCodebaseJson,
  resetOnLock: resetCodebaseOnLock,
} = useCodebaseWorkspace({
  activeBranchId: explorer.activeBranchId,
  isMiniAppOnlyMode,
  localDevWritable,
  hydrated,
  pushToast,
  onBeforeOpen: () => {
    miniAppModalOpen.value = false;
    parityOpen.value = false;
    governanceOpen.value = false;
    sdkManagerOpen.value = false;
    explorer.setAudienceMode('tech');
  },
  onSyncUrl: () => syncToUrl(),
});

const {
  hostApiActiveRegistry,
  hostApiUndoStack,
  hostApiHasDraft,
  hostApiHasUnsavedScan,
  hostApiSaving,
  hostApiIsScanning,
  hostApiLoadedBranch,
  hostApiCapabilities,
  hostApiReappearedIds,
  hostApiMassVanishWarning,
  hostApiCleanupDiff,
  hostApiIsDiffing,
  loadHostApiRegistryForCurrentBranch,
  handleUpdateHostApiRegistry,
  handleUndoHostApiDraft,
  handleDiscardHostApiDraft,
  handleScanHostApis,
  handleDiffWorkingTree,
  handleClearCleanupDiff,
  handleSaveLocalHostApiRegistry,
  resetOnLock: resetHostApiOnLock,
} = useHostApiWorkspace({
  activeBranchId: explorer.activeBranchId,
  isMiniAppOnlyMode,
  pushToast,
});

const closeWorkspaceOverlays = () => {
  miniAppModalOpen.value = false;
  parityOpen.value = false;
  governanceOpen.value = false;
  sdkManagerOpen.value = false;
  codebaseNavigatorOpen.value = false;
};

const openParity = () => {
  if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
  closeWorkspaceOverlays();
  explorer.setAudienceMode('tech');
  parityOpen.value = true;
};

const openGovernance = (tab: GovernanceHubTab = 'dashboard') => {
  if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
  closeWorkspaceOverlays();
  explorer.setAudienceMode('tech');
  if (!codebaseActiveRegistry.value) {
    void loadCodebaseRegistryForCurrentBranch(explorer.activeBranchId.value);
  }
  if ((tab === 'atlas' || tab === 'dashboard') && hostApiLoadedBranch.value !== explorer.activeBranchId.value) {
    void loadHostApiRegistryForCurrentBranch(explorer.activeBranchId.value);
  }
  governanceTab.value = tab;
  governanceOpen.value = true;
};

const urlSync = useWorkspaceUrlSync({
  allowTechMode: __ENABLE_TECH_MODE__,
  explorer, isMiniAppOnlyMode, hydrated, branchCount: availableBranches.length,
  miniAppModalOpen, miniAppLaunchContext, parityOpen, governanceOpen, governanceTab,
  sdkManagerOpen, sdkManagerTab, sdkDetailTab, sdkSelectedId,
  codebaseNavigatorOpen, codebaseLaunchContext,
  openMiniAppBridge, openParity, openGovernance, openSdkManager, openCodebaseNavigator,
});
syncToUrl = urlSync.syncStateToUrl;

const openSourcePeek = (context?: SourcePeekLaunchContext) => {
  if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
  sourcePeekContext.value = context ?? null;
  sourcePeekOpen.value = true;
};

const openSettings = (tab: 'paths' | 'media' | 'backup' = 'paths') => {
  if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
  settingsInitialTab.value = tab;
  settingsOpen.value = true;
};

const openImpact = (context?: ImpactLaunchContext) => {
  if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
  void loadMiniAppWorkspaceRegistries();
  if (!sdkActiveRegistry.value) void loadSdkRegistryForCurrentBranch(explorer.activeBranchId.value);
  if (!codebaseActiveRegistry.value) void loadCodebaseRegistryForCurrentBranch(explorer.activeBranchId.value);
  if (hostApiLoadedBranch.value !== explorer.activeBranchId.value) {
    void loadHostApiRegistryForCurrentBranch(explorer.activeBranchId.value);
  }
  impactLaunchContext.value = context ?? null;
  impactOpen.value = true;
};

const handleImpactCreateTaskDraft = (draft: VbotWorkTaskDraft) => {
  if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
  pendingHostApiTaskCtx.value = null;
  impactTaskDraft.value = draft;
  impactTaskOpen.value = true;
};

const handleHostApiCreateTaskDraft = (draft: VbotWorkTaskDraft) => {
  if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
  if (draft.itemKey.startsWith('host-api:')) {
    pendingHostApiTaskCtx.value = {
      branchId: explorer.activeBranchId.value,
      entryId: draft.itemKey.slice('host-api:'.length),
    };
  } else {
    pendingHostApiTaskCtx.value = null;
  }
  impactTaskDraft.value = draft;
  impactTaskOpen.value = true;
};

const handleWorkTaskCreated = async (payload: {
  itemKey: string;
  task: { url?: string };
}) => {
  if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
  const ctx = pendingHostApiTaskCtx.value;
  pendingHostApiTaskCtx.value = null;
  if (!ctx || !payload.itemKey.startsWith('host-api:') || !payload.task.url) return;
  if (ctx.branchId !== explorer.activeBranchId.value || !hostApiActiveRegistry.value) return;
  const { isSafeHttpUrl } = await import('./data/hostApiSchema');
  if (!isSafeHttpUrl(payload.task.url)) return;
  const next = {
    ...hostApiActiveRegistry.value,
    entries: hostApiActiveRegistry.value.entries.map((entry) =>
      entry.id === ctx.entryId
        ? {
            ...entry,
            triage: {
              ...(entry.triage ?? { cleanupStage: 'none' as const }),
              vbotWorkTaskUrl: payload.task.url,
            },
          }
        : entry,
    ),
  };
  await handleUpdateHostApiRegistry(next);
};

const openAddFlow = (anchorNode: FlowNodeData) => {
  if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
  addFlowAnchor.value = anchorNode;
  addFlowOpen.value = true;
};

const handleCompareBranch = async (targetBranchId: string) => {
  if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
  try {
    const [{ diffDatasets }, baseDs] = await Promise.all([
      import('./core/flowSnapshotDiff'),
      loadBranchDataset(targetBranchId),
    ]);
    const report = diffDatasets(baseDs, explorer.dataset, {
      baseLabel: `Nhánh ${targetBranchId}`,
      currentLabel: `Nhánh ${explorer.activeBranchId.value}`,
    });
    const statusMap: Record<string, 'added' | 'modified'> = {};
    for (const item of report.items) {
      if (item.entityKind === 'node' && (item.change === 'added' || item.change === 'modified')) {
        statusMap[item.id] = item.change;
      }
    }
    if (Object.keys(statusMap).length === 0) {
      pushToast(`Không có khác biệt node nào so với nhánh ${targetBranchId}`, 'info');
      return;
    }
    explorer.setAudienceMode('tech');
    explorer.setSnapshotDiffOverlay(statusMap, `${targetBranchId} ↔ ${explorer.activeBranchId.value}`);
    pushToast(`Đã bật Diff ${targetBranchId} ↔ ${explorer.activeBranchId.value} (${Object.keys(statusMap).length} node)`, 'success');
  } catch (err) {
    pushToast(err instanceof Error ? err.message : `Không thể so sánh với nhánh ${targetBranchId}`, 'error');
  }
};

const startAppTour = async (requestedTrack?: AppTourTrack) => {
  if (isMiniAppOnlyMode.value) return;
  const track: AppTourTrack =
    __ENABLE_TECH_MODE__ && (requestedTrack === 'tech' || (!requestedTrack && explorer.audienceMode.value === 'tech'))
      ? 'tech' : 'overview';
  closeWorkspaceOverlays();
  guideOpen.value = false;
  searchOpen.value = false;
  settingsOpen.value = false;
  impactOpen.value = false;
  explorer.setZenMode(false);
  let techSteps: AppTourStep[] | null = null;
  if (track === 'tech' && __ENABLE_TECH_MODE__) {
    explorer.setAudienceMode('tech');
    techSteps = (await import('./data/techGuideHandbookData')).TECH_TOUR_STEPS;
  }
  tourTrack.value = track;
  tourSteps.value = resolveTourStepsForTrack(PUBLIC_TOUR_STEPS, techSteps, track);
  tourStepIndex.value = 0;
  tourOpen.value = true;
};

const handleTourClose = (completed: boolean) => {
  tourOpen.value = false;
  if (!completed) return;
  saveAppTourCompleted(true);
  tourCompleted.value = true;
  pushToast('Đã hoàn tất Tour hướng dẫn! Bạn có thể bấm phím ? bất kỳ lúc nào để mở Sổ tay.', 'success');
};

const handleGuideQuickAction = (action: GuideQuickAction) => {
  if (action.type === 'start_tour') return void startAppTour(action.track);
  if (action.type === 'open_search') return void (searchOpen.value = true);
  if (action.type === 'toggle_zen') {
    return void pushToast(explorer.toggleZenMode() ? 'Đã bật Zen Mode (Esc hoặc Z để thoát)' : 'Đã thoát Zen Mode', 'info');
  }
  if (action.type === 'toggle_direction') {
    const next = explorer.toggleLayoutDirection();
    saveLayoutDirection(next);
    return void pushToast(next === 'TB' ? 'Sơ đồ hướng dọc (TB)' : 'Sơ đồ hướng ngang (LR)', 'info');
  }
  if (action.type === 'jump_node') {
    closeWorkspaceOverlays();
    if (action.platform && __ENABLE_TECH_MODE__) {
      explorer.setAudienceMode('tech');
      explorer.setPlatformMode(action.platform);
    }
    if (explorer.findNode(action.nodeId)) {
      if (action.expand && !explorer.expandedIds.value.has(action.nodeId)) explorer.toggleExpand(action.nodeId);
      explorer.jumpToNode(action.nodeId);
    }
    return;
  }
  if (!__ENABLE_TECH_MODE__) return;
  if (action.type === 'open_governance') openGovernance(action.tab);
  else if (action.type === 'open_parity') openParity();
  else if (action.type === 'open_miniapp_studio') { explorer.setAudienceMode('tech'); openMiniAppBridge({ tab: action.tab ?? 'sandbox' }); }
  else if (action.type === 'open_settings') { explorer.setAudienceMode('tech'); openSettings(action.tab ?? 'paths'); }
  else if (action.type === 'open_impact') { explorer.setAudienceMode('tech'); openImpact(); }
};

const handleEditEdge = (edgeId: string) => {
  if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
  const branchEdge = explorer.dataset.branchEdges.find((e) => e.id === edgeId);
  if (branchEdge) {
    editingEdgeParentId.value = explorer.dataset.rootNode.id;
    editingEdge.value = branchEdge;
    edgeEditorOpen.value = true;
    return;
  }
  for (const [parentId, sub] of Object.entries(explorer.dataset.subtreesByParentId)) {
    const found = sub.edges.find((e) => e.id === edgeId);
    if (found) {
      editingEdgeParentId.value = parentId;
      editingEdge.value = found;
      edgeEditorOpen.value = true;
      return;
    }
  }
  pushToast('Cạnh tự nối tắt hoặc cạnh mở nhánh không thể sửa trực tiếp.', 'info');
};

const makePatchMeta = () => ({ id: `patch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, timestamp: Date.now() });
const handleSaveEdge = async (p: { parentId: string; edgeId: string; edge: FlowEdgeData }) =>
  handleApplyDraftPatch({ ...makePatchMeta(), kind: 'update_edge', parentId: p.parentId, edgeId: p.edgeId, edge: p.edge });
const handleDeleteEdge = async (p: { parentId: string; edgeId: string }) =>
  handleApplyDraftPatch({ ...makePatchMeta(), kind: 'delete_edge', parentId: p.parentId, edgeId: p.edgeId });

const findScenarioOwnerParentId = (scenarioId: string): string | null =>
  Object.entries(explorer.dataset.subtreesByParentId).find(([, s]) => s.scenarios?.some((x) => x.id === scenarioId))?.[0] ?? null;

const handleCreateScenario = () => {
  if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
  editingScenario.value = null;
  editingScenarioParentId.value =
    (explorer.focusRootId.value && explorer.dataset.subtreesByParentId[explorer.focusRootId.value] ? explorer.focusRootId.value : null) ??
    [...explorer.expandedIds.value].find((id) => Boolean(explorer.dataset.subtreesByParentId[id])) ??
    Object.keys(explorer.dataset.subtreesByParentId)[0] ?? null;
  scenarioRecordedIds.value = null;
  scenarioEditorOpen.value = true;
};

const handleEditScenario = (sc: Scenario) => {
  if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
  editingScenario.value = sc;
  editingScenarioParentId.value = findScenarioOwnerParentId(sc.id);
  scenarioRecordedIds.value = null;
  scenarioEditorOpen.value = true;
};

const handlePickScenarioOnCanvas = (p: { parentId: string; nodeIds: string[] }) => {
  if (!__ENABLE_TECH_MODE__) return;
  editingScenarioParentId.value = p.parentId;
  explorer.selectScenario(null);
  explorer.startScenarioRecording(p.parentId, p.nodeIds);
  pushToast('Click vào các node trên sơ đồ để thêm/bỏ bước kịch bản', 'info');
};

const handleFinishScenarioRecording = () => {
  if (!__ENABLE_TECH_MODE__) return;
  scenarioRecordedIds.value = [...explorer.scenarioRecordingNodeIds.value];
  explorer.stopScenarioRecording();
  scenarioEditorOpen.value = true;
};

const handleSwitchBranch = async (nextBranchId: string, options?: { silent?: boolean; force?: boolean }) => {
  if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
  if (!availableBranches.some((b) => b.id === nextBranchId)) {
    pushToast(`Không tìm thấy nhánh "${nextBranchId}"`, 'error');
    return;
  }
  if (!options?.force && nextBranchId === explorer.activeBranchId.value) return;
  const reqSeq = ++branchSwitchSeq;
  branchLoading.value = true;
  try {
    const loaded = await loadBranchDataset(nextBranchId);
    if (reqSeq !== branchSwitchSeq || isMiniAppOnlyMode.value) return;
    invalidatePendingDraftOps();
    explorer.setBaseDataset(loaded, nextBranchId);
    await loadSavedDraftsForBranch(nextBranchId);
    if (reqSeq !== branchSwitchSeq || isMiniAppOnlyMode.value) return;
    await loadSdkRegistryForCurrentBranch(nextBranchId);
    if (reqSeq !== branchSwitchSeq || isMiniAppOnlyMode.value) return;
    await loadCodebaseRegistryForCurrentBranch(nextBranchId);
    if (reqSeq !== branchSwitchSeq || isMiniAppOnlyMode.value) return;
    if (hostApiLoadedBranch.value !== null || (governanceOpen.value && governanceTab.value === 'atlas')) {
      await loadHostApiRegistryForCurrentBranch(nextBranchId);
      if (reqSeq !== branchSwitchSeq || isMiniAppOnlyMode.value) return;
    }
    if (!options?.silent) pushToast(`Đã chuyển sang nhánh ${nextBranchId}`, 'success');
  } catch (err) {
    if (reqSeq === branchSwitchSeq && !isMiniAppOnlyMode.value) {
      pushToast(err instanceof Error ? err.message : `Không thể tải dữ liệu nhánh ${nextBranchId}`, 'error');
    }
  } finally {
    if (reqSeq === branchSwitchSeq) branchLoading.value = false;
  }
};

hydrateAdminWorkspace = async () => {
  if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value || adminWorkspaceHydrated.value) return;
  adminWorkspaceHydrated.value = true;
  const initialBranchId = resolveInitialBranchId({
    allowTechMode: __ENABLE_TECH_MODE__,
    search: window.location.search,
    hash: window.location.hash,
    savedPrefs: loadSavedExplorerPrefs(),
    availableBranchIds: availableBranches.map((b) => b.id),
    defaultBranchId,
  });
  if (initialBranchId && initialBranchId !== defaultBranchId) {
    await handleSwitchBranch(initialBranchId, { silent: true, force: true });
  } else {
    const { loadDraftPatches } = await import('./core/datasetDraftStore');
    if (isMiniAppOnlyMode.value) { adminWorkspaceHydrated.value = false; return; }
    const saved = loadDraftPatches(explorer.activeBranchId.value);
    if (saved.length > 0) await syncDraftOverlay(saved, false);
    if (isMiniAppOnlyMode.value) { adminWorkspaceHydrated.value = false; return; }
    await loadSdkRegistryForCurrentBranch(explorer.activeBranchId.value);
    if (isMiniAppOnlyMode.value) { adminWorkspaceHydrated.value = false; return; }
    await loadCodebaseRegistryForCurrentBranch(explorer.activeBranchId.value);
    if (governanceOpen.value && governanceTab.value === 'atlas') {
      await loadHostApiRegistryForCurrentBranch(explorer.activeBranchId.value);
    }
  }
  if (isMiniAppOnlyMode.value) { adminWorkspaceHydrated.value = false; return; }
  void loadMiniAppWorkspaceRegistries();
  void probeLocalDevWritable();
};

const buildPaletteDiagramOptions = (): { options: DiagramExportOptions; filenameBase: string } => {
  const flow = explorer.visibleFlow.value;
  const layout = computeDagreGraphLayout(flow.nodes, flow.edges, { direction: explorer.layoutDirection.value, showCanvasMedia: false });
  const focusNode = explorer.focusRootId.value ? explorer.findNode(explorer.focusRootId.value) : undefined;
  const focusLabel = focusNode ? getNodeDisplayLabel(focusNode, explorer.audienceMode.value) : undefined;
  let subtitle = focusNode ? explorer.dataset.app.name : explorer.dataset.app.tagline;
  const includeTechBadges = __ENABLE_TECH_MODE__ && explorer.audienceMode.value === 'tech';
  if (includeTechBadges) {
    const plat = explorer.platformMode.value === 'compare' ? 'So sánh iOS vs Android' : explorer.platformMode.value === 'ios' ? 'iOS' : 'Android';
    subtitle = `${subtitle} · Kỹ thuật (${plat})`;
  }
  const childCounts: Record<string, number> = {};
  for (const n of flow.nodes) {
    if (explorer.hasSubtree(n.id) && explorer.getChildCount(n.id) > 0) childCounts[n.id] = explorer.getChildCount(n.id);
  }
  const sc = explorer.activeScenario.value;
  return {
    filenameBase: focusLabel ? `vbot-${focusLabel}` : 'vbot-app-flow',
    options: {
      nodes: layout.nodes, edges: flow.edges, edgeRoutes: layout.edgeRoutes,
      title: focusLabel ?? explorer.dataset.app.name, subtitle,
      activeEdgeIds: sc ? new Set(sc.edgeIds) : undefined, dimInactive: Boolean(sc),
      includeTechBadges, platformMode: explorer.platformMode.value, childCounts, expandedIds: explorer.expandedIds.value,
    },
  };
};

const handlePaletteExportPng = async () => {
  try {
    const { options, filenameBase } = buildPaletteDiagramOptions();
    await exportFlowToPng(options, filenameBase, 2);
    pushToast('Đã xuất sơ đồ PNG (2×)', 'success');
  } catch (err) {
    pushToast(err instanceof Error ? err.message : 'Không thể xuất ảnh PNG', 'error');
  }
};
const handlePaletteExportSvg = () => {
  const { options, filenameBase } = buildPaletteDiagramOptions();
  exportFlowToSvg(options, filenameBase);
  pushToast('Đã xuất sơ đồ SVG', 'success');
};
const handlePaletteExportMd = async () => {
  const target = explorer.selectedNode.value ?? (explorer.focusRootId.value ? explorer.findNode(explorer.focusRootId.value) : undefined) ?? explorer.dataset.rootNode;
  const md = __ENABLE_TECH_MODE__ && explorer.audienceMode.value === 'tech'
    ? (await import('./core/techMarkdownExport')).exportNodeTechMarkdown(target, explorer.dataset, explorer.platformMode.value, { includeSubtree: true })
    : exportNodeOverviewMarkdown(target, explorer.dataset, { includeSubtree: true });
  downloadTextFile(`${slugifyFilename(getNodeDisplayLabel(target, explorer.audienceMode.value))}.md`, md);
  pushToast('Đã tải tài liệu Markdown (.md)', 'success');
};
const handlePaletteExportMermaid = async () => {
  const sc = explorer.activeScenario.value;
  const mmd = exportFlowToMermaid(explorer.visibleFlow.value, { direction: explorer.layoutDirection.value, mode: explorer.audienceMode.value, activeEdgeIds: sc ? new Set(sc.edgeIds) : undefined });
  const ok = await copyTextToClipboard(mmd);
  pushToast(ok ? 'Đã sao chép mã Mermaid vào clipboard' : 'Không thể sao chép vào clipboard', ok ? 'success' : 'error');
};

useKeyboardNavigation({
  explorer,
  isAnyModalOpen: () =>
    isMiniAppOnlyMode.value || unlockModalOpen.value || searchOpen.value || parityOpen.value ||
    guideOpen.value || tourOpen.value || settingsOpen.value || impactOpen.value || impactTaskOpen.value ||
    addFlowOpen.value || governanceOpen.value || sdkManagerOpen.value || codebaseNavigatorOpen.value ||
    edgeEditorOpen.value || scenarioEditorOpen.value || miniAppModalOpen.value || sourcePeekOpen.value ||
    explorer.scenarioDialogOpen.value,
  onToggleSearch: () => { if (!isMiniAppOnlyMode.value) searchOpen.value = !searchOpen.value; },
  onOpenGuide: () => { if (!isMiniAppOnlyMode.value) guideOpen.value = true; },
});
const exitZenMode = () => { explorer.setZenMode(false); pushToast('Đã thoát Zen Mode', 'info'); };

onMounted(async () => {
  if (__ENABLE_TECH_MODE__ && !isMiniAppOnlyMode.value) await hydrateAdminWorkspace();
  urlSync.applyInitialDeepLink();
  urlSync.syncStateToUrl();
});
urlSync.setupUrlSyncWatchers();
watch(() => [tourOpen.value, tourStepIndex.value] as const, ([isOpen, idx]) => {
  if (!isOpen) return;
  const step = tourSteps.value[idx];
  if (step?.ensureSampleExpanded && explorer.visibleFlow.value.activeScenarios.length === 0 && explorer.findNode('mod-calling') && !explorer.expandedIds.value.has('mod-calling')) {
    explorer.toggleExpand('mod-calling');
  }
});
watch(() => explorer.audienceMode.value, (mode) => { if (mode !== 'tech') closeWorkspaceOverlays(); });
watch(() => searchOpen.value, (isOpen) => { if (isOpen && __ENABLE_TECH_MODE__) void loadMiniAppWorkspaceRegistries(); });
watch(() => settingsOpen.value, (isOpen) => { if (!isOpen) void refreshLocalGitStatus(); });
</script>

<template>
  <div class="flex h-full flex-col overflow-hidden bg-slate-50 dark:bg-[#090d16]">
    <template v-if="!isMiniAppOnlyMode">
    <TopBar
      v-if="!explorer.zenMode.value"
      :mini-app-studio-open="miniAppModalOpen"
      :sdk-manager-open="sdkManagerOpen"
      :sdk-warning-count="sdkWarningCount"
      :codebase-navigator-open="codebaseNavigatorOpen"
      :parity-page-open="parityOpen"
      :governance-page-open="governanceOpen"
      :available-branches="availableBranches"
      :active-branch-id="explorer.activeBranchId.value"
      :branch-loading="branchLoading"
      :local-git-status="localGitStatus"
      :can-lock-admin="adminGateActive"
      @switch-branch="handleSwitchBranch($event)"
      @compare-branch="handleCompareBranch($event)"
      @highlight-git-dirty="handleHighlightGitDirty()"
      @open-search="searchOpen = true"
      @open-parity="openParity()"
      @close-parity="parityOpen = false"
      @open-guide="guideOpen = true"
      @open-settings="openSettings()"
      @open-miniapp-bridge="openMiniAppBridge()"
      @close-miniapp-bridge="miniAppModalOpen = false"
      @open-sdk-manager="openSdkManager()"
      @close-sdk-manager="sdkManagerOpen = false"
      @open-codebase-navigator="openCodebaseNavigator()"
      @close-codebase-navigator="codebaseNavigatorOpen = false"
      @open-governance="openGovernance()"
      @close-governance="governanceOpen = false"
      @lock-admin="handleLockAdmin()"
    />

    <input
      v-if="GovernanceHubModal"
      ref="importPatchInputRef"
      type="file"
      accept="application/json,.json"
      class="hidden"
      @change="onPalettePatchFileSelected"
    />

    <component
      :is="DraftBanner"
      v-if="DraftBanner && draftPatches.length > 0 && !explorer.zenMode.value"
      :patches="draftPatches"
      :base-dataset="explorer.baseDataset"
      :current-dataset="explorer.dataset"
      :local-dev-writable="localDevWritable"
      :saving="savingDraft"
      @undo="handleUndoDraftPatch"
      @discard-all="handleDiscardDraftPatches"
      @save-local="handleSaveLocalDraft"
      @download-patch="handleDownloadDraftPatch"
      @copy-patch="handleCopyDraftPatch"
      @import-patch-file="handleImportPatchFile"
    />

    <div class="relative flex min-h-0 flex-1 overflow-hidden">
      <div v-show="!miniAppModalOpen && !sdkManagerOpen && !codebaseNavigatorOpen && !parityOpen && !governanceOpen" class="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <FlowCanvas
          class="min-w-0 flex-1"
          @open-guide="guideOpen = true"
          @start-tour="startAppTour($event)"
          @edit-edge="handleEditEdge"
          @create-scenario="handleCreateScenario"
          @edit-scenario="handleEditScenario"
          @finish-scenario-recording="handleFinishScenarioRecording"
        />

        <Transition name="vbot-drawer">
          <DetailDrawer
            v-if="explorer.selectedNode.value"
            @open-miniapp-bridge="openMiniAppBridge"
            @open-settings="openSettings()"
            @open-impact="openImpact($event)"
            @open-source-peek="openSourcePeek($event)"
            @apply-draft-patch="handleApplyDraftPatch"
            @open-add-flow="openAddFlow"
          />
        </Transition>

        <Transition name="vbot-toast">
          <button
            v-if="explorer.zenMode.value"
            type="button"
            class="absolute top-3 right-4 z-30 inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-lg backdrop-blur-md transition hover:bg-white dark:border-slate-700/80 dark:bg-slate-900/90 dark:text-slate-200 dark:hover:bg-slate-800"
            @click="exitZenMode"
          >
            <Minimize2 class="h-3.5 w-3.5 text-indigo-600 dark:text-cyan-400" />
            <span>Thoát trình chiếu</span>
            <kbd class="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.2 font-mono text-[10px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Z / Esc
            </kbd>
          </button>
        </Transition>
      </div>

      <component
        :is="MiniAppBridgeModal"
        v-if="MiniAppBridgeModal && miniAppModalOpen"
        v-model:open="miniAppModalOpen"
        :initial-context="miniAppLaunchContext"
        :registry="miniAppActiveRegistry"
        class="min-h-0 min-w-0 flex-1"
        @update:registry="miniAppActiveRegistry = $event"
        @context-change="handleMiniAppContextChange"
      />
      <component
        :is="ParityMatrixModal"
        v-if="ParityMatrixModal && parityOpen"
        v-model:open="parityOpen"
        :base-branch-dataset="dataset"
        :base-branch-id="defaultBranchId"
        class="min-h-0 min-w-0 flex-1"
        @open-source-peek="openSourcePeek($event)"
      />
      <component
        :is="GovernanceHubModal"
        v-if="GovernanceHubModal && governanceOpen"
        v-model:open="governanceOpen"
        :initial-tab="governanceTab"
        :available-branches="availableBranches"
        :active-branch-id="explorer.activeBranchId.value"
        :local-dev-writable="localDevWritable"
        :suspended="impactTaskOpen"
        :codebase-registry="codebaseActiveRegistry"
        :host-api-registry="hostApiActiveRegistry"
        :host-api-has-draft="hostApiHasDraft"
        :host-api-has-unsaved-scan="hostApiHasUnsavedScan"
        :host-api-can-undo="hostApiUndoStack.length > 0"
        :host-api-saving="hostApiSaving"
        :host-api-scanning="hostApiIsScanning"
        :host-api-capabilities="hostApiCapabilities"
        :host-api-reappeared-ids="hostApiReappearedIds"
        :host-api-mass-vanish-warning="hostApiMassVanishWarning"
        :host-api-cleanup-diff="hostApiCleanupDiff"
        :host-api-diffing="hostApiIsDiffing"
        :vbot-work-fallback-url="impactVbotWorkFallbackUrl"
        class="min-h-0 min-w-0 flex-1"
        @update:tab="
          governanceTab = $event;
          if ($event === 'atlas' && hostApiLoadedBranch !== explorer.activeBranchId.value) {
            void loadHostApiRegistryForCurrentBranch(explorer.activeBranchId.value);
          }
        "
        @update:host-api-registry="handleUpdateHostApiRegistry($event)"
        @undo-host-api-draft="handleUndoHostApiDraft"
        @discard-host-api-draft="handleDiscardHostApiDraft"
        @save-host-api-local="handleSaveLocalHostApiRegistry"
        @scan-host-apis="handleScanHostApis($event)"
        @diff-working-tree="handleDiffWorkingTree()"
        @clear-cleanup-diff="handleClearCleanupDiff"
        @create-task-draft="handleHostApiCreateTaskDraft($event)"
        @open-source-peek="openSourcePeek($event)"
        @apply-draft-patches="handleApplyDraftPatches($event)"
        @open-parity="openParity()"
        @open-media-settings="
          governanceOpen = false;
          openSettings('media');
        "
        @open-codebase-navigator="
          openCodebaseNavigator({ cbView: 'registry', cbTab: 'unclassified' })
        "
      />
      <component
        :is="SdkManagerModal"
        v-if="SdkManagerModal && sdkManagerOpen && sdkActiveRegistry"
        v-model:open="sdkManagerOpen"
        :registry="sdkActiveRegistry"
        :active-branch-id="explorer.activeBranchId.value"
        :has-draft="sdkHasDraft"
        :can-undo="sdkUndoStack.length > 0"
        :local-dev-writable="localDevWritable"
        :saving="sdkSaving"
        :initial-context="sdkLaunchContext"
        class="min-h-0 min-w-0 flex-1"
        @update:tab="sdkManagerTab = $event"
        @update:detail-tab="sdkDetailTab = $event"
        @update:selected-sdk-id="sdkSelectedId = $event"
        @update:registry="handleUpdateSdkRegistry($event)"
        @undo-draft="handleUndoSdkDraft"
        @discard-draft="handleDiscardSdkDraft"
        @save-local="handleSaveLocalSdkRegistry"
        @import-json="handleImportSdkJson($event)"
        @jump-node="
          sdkManagerOpen = false;
          explorer.jumpToNode($event);
        "
        @open-mini-app-studio="(tab) => openMiniAppBridge({ tab: tab ?? 'sandbox' })"
        @open-source-peek="openSourcePeek($event)"
      />
      <div
        v-else-if="SdkManagerModal && sdkManagerOpen && !sdkActiveRegistry"
        class="flex min-h-0 min-w-0 flex-1 items-center justify-center bg-slate-50 text-xs font-medium text-slate-500 dark:bg-[#090d16] dark:text-slate-400"
      >
        Đang tải dữ liệu Quản lý SDK...
      </div>
      <component
        :is="CodebaseNavigatorModal"
        v-if="CodebaseNavigatorModal && codebaseNavigatorOpen && codebaseActiveRegistry"
        v-model:open="codebaseNavigatorOpen"
        :registry="codebaseActiveRegistry"
        :dataset="explorer.dataset"
        :active-branch-id="explorer.activeBranchId.value"
        :has-draft="codebaseHasDraft"
        :can-undo="codebaseUndoStack.length > 0"
        :local-dev-writable="localDevWritable"
        :saving="codebaseSaving"
        :initial-context="codebaseLaunchContext"
        class="min-h-0 min-w-0 flex-1"
        @update:registry="handleUpdateCodebaseRegistry($event)"
        @context-change="handleCodebaseContextChange"
        @undo-draft="handleUndoCodebaseDraft"
        @discard-draft="handleDiscardCodebaseDraft"
        @save-local="handleSaveLocalCodebaseRegistry"
        @import-json="handleImportCodebaseJson($event)"
        @open-source-peek="openSourcePeek($event)"
        @jump-to-node="
          codebaseNavigatorOpen = false;
          explorer.setAudienceMode('tech');
          explorer.jumpToNode($event);
        "
      />
      <div
        v-else-if="CodebaseNavigatorModal && codebaseNavigatorOpen && !codebaseActiveRegistry"
        class="flex min-h-0 min-w-0 flex-1 items-center justify-center bg-slate-50 text-xs font-medium text-slate-500 dark:bg-[#090d16] dark:text-slate-400"
      >
        Đang tải dữ liệu Source Map...
      </div>
    </div>

    <SearchModal
      v-model:open="searchOpen"
      :mini-apps="isMiniAppOnlyMode ? undefined : miniAppActiveRegistry?.apps"
      :ui-components="isMiniAppOnlyMode ? undefined : miniAppUiCatalogRef?.components"
      :sdk-registry="isMiniAppOnlyMode ? null : sdkActiveRegistry"
      :codebase-registry="isMiniAppOnlyMode ? null : codebaseActiveRegistry"
      :is-mini-app-only-mode="isMiniAppOnlyMode"
      @open-parity="openParity()"
      @open-guide="guideOpen = true"
      @start-tour="startAppTour($event)"
      @open-settings="openSettings()"
      @open-impact="openImpact()"
      @open-miniapp-bridge="openMiniAppBridge()"
      @open-mini-app-item="openMiniAppBridge({ tab: 'sandbox', miniAppId: $event.appId })"
      @open-ui-component="openMiniAppBridge({ tab: 'ui-kit', componentId: $event.componentId })"
      @open-sdk-manager="openSdkManager($event ? { tab: $event } : undefined)"
      @open-sdk-item="openSdkManager({ tab: 'catalog', sdkId: $event.sdkId })"
      @open-codebase-item="
        openCodebaseNavigator({
          cbView: 'registry',
          cbTab: $event.tab,
          cbFile: $event.fileId,
          cbPlaybook: $event.playbookId,
        })
      "
      @open-governance="openGovernance($event)"
      @import-patch="triggerImportPatchFromPalette"
      @export-png="handlePaletteExportPng"
      @export-svg="handlePaletteExportSvg"
      @export-md="handlePaletteExportMd"
      @export-mermaid="handlePaletteExportMermaid"
    />
    <GuideGlossaryModal
      v-model:open="guideOpen"
      :tour-completed="tourCompleted"
      @open-mini-app-studio="openMiniAppBridge({ tab: 'sandbox' })"
      @run-action="handleGuideQuickAction"
    />
    <AppWalkthroughOverlay
      v-model:step-index="tourStepIndex"
      :open="tourOpen"
      :steps="tourSteps"
      :track-label="tourTrack === 'tech' ? 'Tour Dev Toàn tập' : 'Tour Tổng quan'"
      @close="handleTourClose"
    />
    <ScenarioFlowDialog />
    <component
      :is="DevSettingsModal"
      v-if="DevSettingsModal"
      v-model:open="settingsOpen"
      :initial-tab="settingsInitialTab"
    />
    <component
      :is="ImpactAnalysisModal"
      v-if="ImpactAnalysisModal"
      v-model:open="impactOpen"
      :initial-context="impactLaunchContext"
      :sdk-registry="sdkActiveRegistry"
      :codebase-registry="codebaseActiveRegistry"
      :mini-app-registry="miniAppActiveRegistry"
      :host-api-registry="hostApiActiveRegistry"
      :suspended="impactTaskOpen"
      @open-miniapp-bridge="openMiniAppBridge"
      @open-settings="openSettings()"
      @create-task-draft="handleImpactCreateTaskDraft"
    />
    <component
      :is="CreateVbotWorkTaskModal"
      v-if="CreateVbotWorkTaskModal"
      v-model:open="impactTaskOpen"
      :draft="impactTaskDraft"
      :fallback-url="impactVbotWorkFallbackUrl"
      @created="handleWorkTaskCreated($event)"
    />
    <component
      :is="AddFlowElementModal"
      v-if="AddFlowElementModal"
      v-model:open="addFlowOpen"
      :anchor-node="addFlowAnchor"
      @submit-patch="handleApplyDraftPatch"
    />
    <component
      :is="EdgeEditorPopover"
      v-if="EdgeEditorPopover"
      v-model:open="edgeEditorOpen"
      :edge="editingEdge"
      :parent-id="editingEdgeParentId"
      @save="handleSaveEdge"
      @delete-edge="handleDeleteEdge"
    />
    <component
      :is="ScenarioEditorModal"
      v-if="ScenarioEditorModal"
      v-model:open="scenarioEditorOpen"
      :initial-parent-id="editingScenarioParentId"
      :initial-scenario="editingScenario"
      :recorded-node-ids="scenarioRecordedIds"
      @submit-patch="handleApplyDraftPatch"
      @pick-on-canvas="handlePickScenarioOnCanvas"
    />
    <component
      :is="SourcePeekModal"
      v-if="SourcePeekModal"
      v-model:open="sourcePeekOpen"
      :context="sourcePeekContext"
      @open-settings="openSettings()"
    />
    </template>
    <template v-else>
      <div class="relative flex min-h-0 flex-1 overflow-hidden">
        <component
          :is="MiniAppBridgeModal"
          v-if="MiniAppBridgeModal"
          :open="true"
          :standalone-mode="true"
          :initial-context="miniAppLaunchContext"
          :registry="miniAppActiveRegistry"
          class="min-h-0 min-w-0 flex-1"
          @request-unlock="unlockModalOpen = true"
          @context-change="handleMiniAppContextChange"
        />
      </div>
    </template>
    <component
      :is="AdminUnlockModal"
      v-if="AdminUnlockModal && unlockModalOpen"
      v-model:open="unlockModalOpen"
      :expected-hash="adminPasscodeHash"
      @unlocked="handleAdminUnlocked"
    />
    <ToastHost />
  </div>
</template>

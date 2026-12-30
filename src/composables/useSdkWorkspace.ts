// src/composables/useSdkWorkspace.ts
import { computed, ref, type Ref } from 'vue';
import type {
  SdkDetailSubTab,
  SdkManagerLaunchContext,
  SdkManagerTab,
} from '../components/SdkManagerModal.vue';
import type { SdkRegistryFile } from '../data/sdkSchema';
import type { ToastVariant } from './useToast';

export interface UseSdkWorkspaceOptions {
  activeBranchId: Readonly<Ref<string>>;
  isMiniAppOnlyMode: Readonly<Ref<boolean>>;
  localDevWritable: Readonly<Ref<boolean>>;
  pushToast: (message: string, variant?: ToastVariant) => unknown;
  onBeforeOpen?: () => void;
}

export function useSdkWorkspace(options: UseSdkWorkspaceOptions) {
  const sdkManagerOpen = ref(false);
  const sdkManagerTab = ref<SdkManagerTab>('catalog');
  const sdkDetailTab = ref<SdkDetailSubTab>('overview');
  const sdkSelectedId = ref<string>('');
  const sdkLaunchContext = ref<SdkManagerLaunchContext | null>(null);
  const sdkBaseRegistry = ref<SdkRegistryFile | null>(null);
  const sdkActiveRegistry = ref<SdkRegistryFile | null>(null);
  const sdkUndoStack = ref<SdkRegistryFile[]>([]);
  const sdkHasDraft = ref(false);
  const sdkSaving = ref(false);
  let sdkLoadSeq = 0;
  let sdkSaveSeq = 0;

  const sdkWarningCount = computed(() => {
    const reg = sdkActiveRegistry.value;
    if (!reg) return 0;
    let count = 0;
    for (const sdk of reg.sdks) {
      if (sdk.lifecycleStatus === 'deprecated') count += 1;
      if (sdk.publishedVersion && sdk.publishedVersion !== sdk.currentVersion) count += 1;
    }
    for (const row of reg.compatibilityMatrix) {
      if (row.status === 'warning' || row.status === 'incompatible') count += 1;
    }
    return count;
  });

  const openSdkManager = (context?: SdkManagerLaunchContext) => {
    if (!__ENABLE_TECH_MODE__ || options.isMiniAppOnlyMode.value) return;
    options.onBeforeOpen?.();
    if (context?.tab) {
      sdkManagerTab.value = context.tab;
    }
    if (context?.detailTab) {
      sdkDetailTab.value = context.detailTab;
    }
    if (context?.sdkId) {
      sdkSelectedId.value = context.sdkId;
    }
    sdkLaunchContext.value = context ?? {
      tab: sdkManagerTab.value,
      detailTab: sdkDetailTab.value,
      ...(sdkSelectedId.value ? { sdkId: sdkSelectedId.value } : {}),
    };
    sdkManagerOpen.value = true;
  };

  const loadSdkRegistryForCurrentBranch = async (branchId: string) => {
    if (!__ENABLE_TECH_MODE__) return;
    const seq = ++sdkLoadSeq;
    try {
      const [{ loadBranchSdkRegistry }, { loadSdkDraft }] = await Promise.all([
        import('virtual:sdk-registry'),
        import('../core/sdkDraftStore'),
      ]);
      if (
        seq !== sdkLoadSeq ||
        branchId !== options.activeBranchId.value ||
        options.isMiniAppOnlyMode.value
      ) {
        return;
      }
      const loaded = await loadBranchSdkRegistry(branchId);
      if (
        seq !== sdkLoadSeq ||
        branchId !== options.activeBranchId.value ||
        options.isMiniAppOnlyMode.value
      ) {
        return;
      }
      if (!loaded) return;
      sdkBaseRegistry.value = loaded;
      const savedDraft = loadSdkDraft(branchId);
      if (savedDraft) {
        sdkActiveRegistry.value = savedDraft;
        sdkHasDraft.value = true;
      } else {
        sdkActiveRegistry.value = loaded;
        sdkHasDraft.value = false;
      }
      sdkUndoStack.value = [];
    } catch (err) {
      if (
        seq !== sdkLoadSeq ||
        branchId !== options.activeBranchId.value ||
        options.isMiniAppOnlyMode.value
      ) {
        return;
      }
      options.pushToast(
        err instanceof Error ? err.message : 'Không thể tải dữ liệu Quản lý SDK',
        'error',
      );
    }
  };

  const handleUpdateSdkRegistry = async (next: SdkRegistryFile) => {
    if (!__ENABLE_TECH_MODE__ || options.isMiniAppOnlyMode.value || !sdkActiveRegistry.value) return;
    const targetBranchId = options.activeBranchId.value;
    const expectedSeq = sdkLoadSeq;
    const current = sdkActiveRegistry.value;
    const { saveSdkDraft } = await import('../core/sdkDraftStore');
    if (
      expectedSeq !== sdkLoadSeq ||
      options.activeBranchId.value !== targetBranchId ||
      options.isMiniAppOnlyMode.value
    ) {
      return;
    }
    sdkUndoStack.value = [...sdkUndoStack.value.slice(-19), current];
    sdkActiveRegistry.value = next;
    sdkHasDraft.value = true;
    saveSdkDraft(next, targetBranchId);
  };

  const handleUndoSdkDraft = async () => {
    if (!__ENABLE_TECH_MODE__ || options.isMiniAppOnlyMode.value || sdkUndoStack.value.length === 0) {
      return;
    }
    const targetBranchId = options.activeBranchId.value;
    const expectedSeq = sdkLoadSeq;
    const prev = sdkUndoStack.value[sdkUndoStack.value.length - 1];
    if (!prev) return;
    const remaining = sdkUndoStack.value.slice(0, -1);
    const { saveSdkDraft } = await import('../core/sdkDraftStore');
    if (
      expectedSeq !== sdkLoadSeq ||
      options.activeBranchId.value !== targetBranchId ||
      options.isMiniAppOnlyMode.value
    ) {
      return;
    }
    sdkUndoStack.value = remaining;
    sdkActiveRegistry.value = prev;
    sdkHasDraft.value = true;
    saveSdkDraft(prev, targetBranchId);
    options.pushToast('Đã hoàn tác chỉnh sửa SDK gần nhất', 'info');
  };

  const handleDiscardSdkDraft = async () => {
    if (!__ENABLE_TECH_MODE__ || options.isMiniAppOnlyMode.value || !sdkBaseRegistry.value) return;
    const targetBranchId = options.activeBranchId.value;
    const expectedSeq = sdkLoadSeq;
    const base = sdkBaseRegistry.value;
    const { clearSdkDraft } = await import('../core/sdkDraftStore');
    if (
      expectedSeq !== sdkLoadSeq ||
      options.activeBranchId.value !== targetBranchId ||
      options.isMiniAppOnlyMode.value
    ) {
      return;
    }
    clearSdkDraft(targetBranchId);
    sdkActiveRegistry.value = base;
    sdkUndoStack.value = [];
    sdkHasDraft.value = false;
    options.pushToast('Đã hủy toàn bộ thay đổi SDK nháp', 'info');
  };

  const handleSaveLocalSdkRegistry = async () => {
    if (
      !__ENABLE_TECH_MODE__ ||
      options.isMiniAppOnlyMode.value ||
      !options.localDevWritable.value ||
      !sdkActiveRegistry.value
    ) {
      return;
    }
    const targetBranchId = options.activeBranchId.value;
    const expectedSeq = sdkLoadSeq;
    const savedRegistry = sdkActiveRegistry.value;
    const isSameContext = () =>
      expectedSeq === sdkLoadSeq &&
      options.activeBranchId.value === targetBranchId &&
      !options.isMiniAppOnlyMode.value;
    const saveSeq = ++sdkSaveSeq;
    sdkSaving.value = true;
    try {
      const resp = await fetch('/__vbot-dev/save-sdks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registry: savedRegistry,
          branchId: targetBranchId,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        file?: string;
        error?: string;
        errors?: string[];
      };
      if (!isSameContext()) return;
      if (!resp.ok || !data.ok) {
        options.pushToast(data.errors?.[0] ?? data.error ?? 'Lưu dữ liệu SDK thất bại', 'error');
        return;
      }
      if (sdkActiveRegistry.value !== savedRegistry) {
        sdkBaseRegistry.value = savedRegistry;
        sdkHasDraft.value = true;
        options.pushToast(
          `Đã lưu bản trước vào ${data.file ?? 'data/sdks.json'} (giữ lại chỉnh sửa mới hơn trong nháp)`,
          'success',
        );
        return;
      }
      const { clearSdkDraft } = await import('../core/sdkDraftStore');
      if (!isSameContext()) return;
      if (sdkActiveRegistry.value !== savedRegistry) {
        sdkBaseRegistry.value = savedRegistry;
        sdkHasDraft.value = true;
        return;
      }
      clearSdkDraft(targetBranchId);
      sdkBaseRegistry.value = savedRegistry;
      sdkUndoStack.value = [];
      sdkHasDraft.value = false;
      options.pushToast(`Đã lưu dữ liệu SDK vào ${data.file ?? 'data/sdks.json'}`, 'success');
    } catch (err) {
      if (!isSameContext()) return;
      options.pushToast(
        err instanceof Error ? err.message : 'Không thể kết nối server local để lưu SDK',
        'error',
      );
    } finally {
      if (saveSeq === sdkSaveSeq) {
        sdkSaving.value = false;
      }
    }
  };

  const handleImportSdkJson = async (rawJson: string) => {
    if (!__ENABLE_TECH_MODE__ || options.isMiniAppOnlyMode.value) return;
    const targetBranchId = options.activeBranchId.value;
    const expectedSeq = sdkLoadSeq;
    const { parseImportedSdkRegistryJson } = await import('../core/sdkDraftStore');
    if (
      expectedSeq !== sdkLoadSeq ||
      options.activeBranchId.value !== targetBranchId ||
      options.isMiniAppOnlyMode.value
    ) {
      return;
    }
    const parsed = parseImportedSdkRegistryJson(rawJson);
    if (!parsed.ok) {
      options.pushToast(parsed.error, 'error');
      return;
    }
    await handleUpdateSdkRegistry(parsed.data);
    if (
      expectedSeq !== sdkLoadSeq ||
      options.activeBranchId.value !== targetBranchId ||
      options.isMiniAppOnlyMode.value
    ) {
      return;
    }
    options.pushToast(`Đã nhập ${parsed.data.sdks.length} gói SDK vào nháp`, 'success');
  };

  const resetOnLock = () => {
    sdkManagerOpen.value = false;
    sdkLaunchContext.value = null;
    sdkSaving.value = false;
    sdkLoadSeq += 1;
  };

  return {
    sdkManagerOpen,
    sdkManagerTab,
    sdkDetailTab,
    sdkSelectedId,
    sdkLaunchContext,
    sdkBaseRegistry,
    sdkActiveRegistry,
    sdkUndoStack,
    sdkHasDraft,
    sdkSaving,
    sdkWarningCount,
    openSdkManager,
    loadSdkRegistryForCurrentBranch,
    handleUpdateSdkRegistry,
    handleUndoSdkDraft,
    handleDiscardSdkDraft,
    handleSaveLocalSdkRegistry,
    handleImportSdkJson,
    resetOnLock,
  };
}

// src/composables/useHostApiWorkspace.ts
import { getCurrentInstance, onBeforeUnmount, ref, watch, type Ref } from 'vue';
import type { HostApiCleanupDiffReport } from '../core/hostApiEngine';
import type { HostApiRegistryFile, HostApiTriage } from '../data/hostApiSchema';
import type { ToastVariant } from './useToast';

export interface UseHostApiWorkspaceOptions {
  activeBranchId: Readonly<Ref<string>>;
  isMiniAppOnlyMode: Readonly<Ref<boolean>>;
  pushToast: (message: string, variant?: ToastVariant) => unknown;
}

export function useHostApiWorkspace(options: UseHostApiWorkspaceOptions) {
  const hostApiBaseRegistry = ref<HostApiRegistryFile | null>(null);
  const hostApiActiveRegistry = ref<HostApiRegistryFile | null>(null);
  const hostApiUndoStack = ref<HostApiRegistryFile[]>([]);
  const hostApiHasDraft = ref(false);
  const hostApiHasUnsavedScan = ref(false);
  const hostApiSaving = ref(false);
  const hostApiIsScanning = ref(false);
  const hostApiLoadedBranch = ref<string | null>(null);
  const hostApiCapabilities = ref<{ scan: boolean; save: boolean }>({
    scan: false,
    save: false,
  });
  const hostApiReappearedIds = ref<string[]>([]);
  const hostApiMassVanishWarning = ref<string | null>(null);
  const hostApiCleanupDiff = ref<HostApiCleanupDiffReport | null>(null);
  const hostApiIsDiffing = ref(false);

  let hostApiLoadSeq = 0;
  let hostApiSaveSeq = 0;
  let hostApiScanSeq = 0;
  let hostApiDiffSeq = 0;
  let activeScanAbort: AbortController | null = null;
  let activeDiffAbort: AbortController | null = null;
  let orphanTriageCache: Record<string, HostApiTriage> = {};

  const onBeforeUnload = (event: BeforeUnloadEvent) => {
    if (!hostApiHasUnsavedScan.value) return;
    event.preventDefault();
    event.returnValue = '';
  };

  if (typeof window !== 'undefined') {
    watch(hostApiHasUnsavedScan, (dirty) => {
      if (dirty) {
        window.addEventListener('beforeunload', onBeforeUnload);
      } else {
        window.removeEventListener('beforeunload', onBeforeUnload);
      }
    });
    if (getCurrentInstance()) {
      onBeforeUnmount(() => {
        window.removeEventListener('beforeunload', onBeforeUnload);
        activeScanAbort?.abort();
        activeDiffAbort?.abort();
      });
    }
  }

  const probeCapabilities = async () => {
    if (!__ENABLE_TECH_MODE__ || !import.meta.env.DEV) return;
    const { probeHostApiDevCapabilities } = await import('../core/hostApiClient');
    if (options.isMiniAppOnlyMode.value) return;
    hostApiCapabilities.value = await probeHostApiDevCapabilities();
  };

  const clearTransientScanState = () => {
    activeScanAbort?.abort();
    activeScanAbort = null;
    activeDiffAbort?.abort();
    activeDiffAbort = null;
    hostApiScanSeq += 1;
    hostApiDiffSeq += 1;
    hostApiIsScanning.value = false;
    hostApiIsDiffing.value = false;
    hostApiHasUnsavedScan.value = false;
    hostApiReappearedIds.value = [];
    hostApiMassVanishWarning.value = null;
    hostApiCleanupDiff.value = null;
  };

  const loadHostApiRegistryForCurrentBranch = async (branchId: string) => {
    if (!__ENABLE_TECH_MODE__) return;
    const seq = ++hostApiLoadSeq;
    clearTransientScanState();
    try {
      const [{ loadBranchHostApiRegistry }, draftStore] = await Promise.all([
        import('virtual:host-api-registry'),
        import('../core/hostApiDraftStore'),
      ]);
      if (
        seq !== hostApiLoadSeq ||
        branchId !== options.activeBranchId.value ||
        options.isMiniAppOnlyMode.value
      ) {
        return;
      }
      const loaded = await loadBranchHostApiRegistry(branchId);
      if (
        seq !== hostApiLoadSeq ||
        branchId !== options.activeBranchId.value ||
        options.isMiniAppOnlyMode.value
      ) {
        return;
      }
      hostApiBaseRegistry.value = loaded;
      hostApiLoadedBranch.value = branchId;
      const savedDraft = draftStore.loadHostApiDraft(branchId);
      if (savedDraft) {
        orphanTriageCache = { ...savedDraft.triageById };
        hostApiActiveRegistry.value = draftStore.applyHostApiDraftDelta(loaded, savedDraft);
        hostApiHasDraft.value = Object.keys(savedDraft.triageById).length > 0;
      } else {
        orphanTriageCache = {};
        hostApiActiveRegistry.value = loaded;
        hostApiHasDraft.value = false;
      }
      hostApiUndoStack.value = [];
      void probeCapabilities();
    } catch (err) {
      if (
        seq !== hostApiLoadSeq ||
        branchId !== options.activeBranchId.value ||
        options.isMiniAppOnlyMode.value
      ) {
        return;
      }
      options.pushToast(
        err instanceof Error ? err.message : 'Không thể tải dữ liệu Host API',
        'error',
      );
    }
  };

  const handleUpdateHostApiRegistry = async (next: HostApiRegistryFile) => {
    if (!__ENABLE_TECH_MODE__ || options.isMiniAppOnlyMode.value) return;
    const targetBranchId = options.activeBranchId.value;
    const expectedSeq = hostApiLoadSeq;
    const prev = hostApiActiveRegistry.value;
    const { extractTriageDelta, saveHostApiDraft } = await import('../core/hostApiDraftStore');
    if (
      expectedSeq !== hostApiLoadSeq ||
      options.activeBranchId.value !== targetBranchId ||
      options.isMiniAppOnlyMode.value
    ) {
      return;
    }
    if (prev) {
      hostApiUndoStack.value = [...hostApiUndoStack.value.slice(-19), prev];
    }
    hostApiActiveRegistry.value = next;
    const delta = extractTriageDelta(hostApiBaseRegistry.value, next, orphanTriageCache);
    orphanTriageCache = { ...delta };
    const saved = saveHostApiDraft(targetBranchId, delta);
    if (!saved.ok) {
      options.pushToast(saved.error, 'error');
    }
    hostApiHasDraft.value = Object.keys(delta).length > 0 || hostApiHasUnsavedScan.value;
  };

  const handleUndoHostApiDraft = async () => {
    if (!__ENABLE_TECH_MODE__ || hostApiUndoStack.value.length === 0) return;
    const prev = hostApiUndoStack.value[hostApiUndoStack.value.length - 1];
    hostApiUndoStack.value = hostApiUndoStack.value.slice(0, -1);
    hostApiActiveRegistry.value = prev;
    const { extractTriageDelta, saveHostApiDraft, clearHostApiDraft } = await import(
      '../core/hostApiDraftStore'
    );
    const delta = extractTriageDelta(hostApiBaseRegistry.value, prev, orphanTriageCache);
    if (Object.keys(delta).length > 0) {
      saveHostApiDraft(options.activeBranchId.value, delta);
      hostApiHasDraft.value = true;
    } else {
      clearHostApiDraft(options.activeBranchId.value);
      hostApiHasDraft.value = hostApiHasUnsavedScan.value;
    }
  };

  const handleDiscardHostApiDraft = () => {
    if (!__ENABLE_TECH_MODE__) return;
    clearTransientScanState();
    orphanTriageCache = {};
    hostApiUndoStack.value = [];
    hostApiActiveRegistry.value = hostApiBaseRegistry.value;
    hostApiHasDraft.value = false;
    void import('../core/hostApiDraftStore').then(({ clearHostApiDraft }) => {
      clearHostApiDraft(options.activeBranchId.value);
    });
    options.pushToast('Đã hủy toàn bộ nháp thay đổi Host API', 'info');
  };

  const handleScanHostApis = async (
    params: { mode: 'git_ref' | 'working_tree'; iosRef?: string; androidRef?: string },
    repoSettings?: { localIosRepoPath: string; localAndroidRepoPath: string },
  ) => {
    if (!__ENABLE_TECH_MODE__ || options.isMiniAppOnlyMode.value) return;
    const targetBranchId = options.activeBranchId.value;
    const expectedLoadSeq = hostApiLoadSeq;
    const scanSeq = ++hostApiScanSeq;
    activeScanAbort?.abort();
    const controller = new AbortController();
    activeScanAbort = controller;
    hostApiIsScanning.value = true;

    try {
      const settings =
        repoSettings ?? (await import('../core/workspaceSettings')).loadDevWorkspaceSettings();
      if (!settings.localIosRepoPath.trim() && !settings.localAndroidRepoPath.trim()) {
        options.pushToast(
          'Chưa cấu hình đường dẫn repo VBot-iOS hoặc VBot-Android trong Cài đặt Dev.',
          'error',
        );
        return;
      }

      const [{ scanHostApisViaDevServer }, { diffHostApiRegistries, mergeHostApiRegistries }, draftStore] =
        await Promise.all([
          import('../core/hostApiClient'),
          import('../core/hostApiEngine'),
          import('../core/hostApiDraftStore'),
        ]);

      const res = await scanHostApisViaDevServer({
        mode: params.mode,
        branchId: targetBranchId,
        iosRepoPath: settings.localIosRepoPath,
        androidRepoPath: settings.localAndroidRepoPath,
        iosRef: params.iosRef,
        androidRef: params.androidRef,
        signal: controller.signal,
      });

      if (
        scanSeq !== hostApiScanSeq ||
        expectedLoadSeq !== hostApiLoadSeq ||
        options.activeBranchId.value !== targetBranchId ||
        options.isMiniAppOnlyMode.value
      ) {
        return;
      }

      if (!res.ok) {
        options.pushToast(res.error, 'error');
        return;
      }

      if (hostApiActiveRegistry.value) {
        hostApiUndoStack.value = [
          ...hostApiUndoStack.value.slice(-19),
          hostApiActiveRegistry.value,
        ];
      }

      const merged = mergeHostApiRegistries(
        hostApiActiveRegistry.value,
        res.data.scanned,
        res.data.scannedPlatforms,
      );

      // Re-attach any orphan triage keys saved earlier
      const reattached = draftStore.applyHostApiDraftDelta(merged.registry, {
        schemaVersion: '1.0',
        branchId: targetBranchId,
        triageById: orphanTriageCache,
      });

      hostApiActiveRegistry.value = reattached;
      hostApiHasUnsavedScan.value = true;
      hostApiHasDraft.value = true;
      hostApiReappearedIds.value = merged.reappearedIds;

      if (params.mode === 'working_tree' && hostApiBaseRegistry.value) {
        hostApiCleanupDiff.value = diffHostApiRegistries(
          hostApiBaseRegistry.value,
          res.data.scanned,
          res.data.scannedPlatforms,
        );
      }

      if (merged.existingActiveCount >= 10 && merged.massVanishRatio > 0.3) {
        hostApiMassVanishWarning.value = `Phát hiện ${merged.vanishedIds.length}/${merged.existingActiveCount} (${Math.round(merged.massVanishRatio * 100)}%) endpoint biến mất. Kiểm tra kỹ nhánh/ref trước khi lưu vào data/!`;
      } else {
        hostApiMassVanishWarning.value = null;
      }

      options.pushToast(
        `Quét xong (${res.data.durationMs}ms): +${merged.addedIds.length} mới, ${merged.vanishedIds.length} biến mất, ${merged.reappearedIds.length} xuất hiện lại.`,
        'success',
      );
    } finally {
      if (scanSeq === hostApiScanSeq) {
        hostApiIsScanning.value = false;
        activeScanAbort = null;
      }
    }
  };

  const handleSaveLocalHostApiRegistry = async () => {
    if (!__ENABLE_TECH_MODE__ || options.isMiniAppOnlyMode.value || !hostApiActiveRegistry.value) {
      return;
    }
    const targetBranchId = options.activeBranchId.value;
    const expectedLoadSeq = hostApiLoadSeq;
    const saveSeq = ++hostApiSaveSeq;
    const snapshot = hostApiActiveRegistry.value;
    hostApiSaving.value = true;

    try {
      const [{ saveHostApiRegistryViaDevServer }, draftStore] = await Promise.all([
        import('../core/hostApiClient'),
        import('../core/hostApiDraftStore'),
      ]);
      const res = await saveHostApiRegistryViaDevServer(targetBranchId, snapshot);
      if (
        saveSeq !== hostApiSaveSeq ||
        expectedLoadSeq !== hostApiLoadSeq ||
        options.activeBranchId.value !== targetBranchId ||
        options.isMiniAppOnlyMode.value
      ) {
        return;
      }
      if (!res.ok) {
        options.pushToast(res.error, 'error');
        return;
      }

      hostApiBaseRegistry.value = snapshot;
      hostApiHasUnsavedScan.value = false;
      hostApiMassVanishWarning.value = null;
      hostApiReappearedIds.value = [];

      // Keep newer draft if user edited while save was in flight
      if (hostApiActiveRegistry.value === snapshot) {
        orphanTriageCache = {};
        hostApiUndoStack.value = [];
        hostApiHasDraft.value = false;
        draftStore.clearHostApiDraft(targetBranchId);
      } else if (hostApiActiveRegistry.value) {
        const delta = draftStore.extractTriageDelta(
          snapshot,
          hostApiActiveRegistry.value,
          orphanTriageCache,
        );
        orphanTriageCache = { ...delta };
        if (Object.keys(delta).length > 0) {
          draftStore.saveHostApiDraft(targetBranchId, delta);
          hostApiHasDraft.value = true;
        } else {
          draftStore.clearHostApiDraft(targetBranchId);
          hostApiHasDraft.value = false;
        }
      }

      options.pushToast(`Đã lưu ${res.file} (${res.entryCount} endpoint)`, 'success');
    } finally {
      if (saveSeq === hostApiSaveSeq) {
        hostApiSaving.value = false;
      }
    }
  };

  const handleClearCleanupDiff = () => {
    hostApiCleanupDiff.value = null;
  };

  const handleDiffWorkingTree = async (repoSettings?: {
    localIosRepoPath: string;
    localAndroidRepoPath: string;
  }) => {
    if (!__ENABLE_TECH_MODE__ || options.isMiniAppOnlyMode.value) return;
    const baseSnapshot = hostApiBaseRegistry.value;
    if (!baseSnapshot) {
      options.pushToast(
        'Chưa có snapshot gốc của nhánh hiện tại để so sánh working tree.',
        'error',
      );
      return;
    }

    const targetBranchId = options.activeBranchId.value;
    const expectedLoadSeq = hostApiLoadSeq;
    const diffSeq = ++hostApiDiffSeq;
    activeDiffAbort?.abort();
    const controller = new AbortController();
    activeDiffAbort = controller;
    hostApiIsDiffing.value = true;

    try {
      const settings =
        repoSettings ?? (await import('../core/workspaceSettings')).loadDevWorkspaceSettings();
      if (!settings.localIosRepoPath.trim() && !settings.localAndroidRepoPath.trim()) {
        options.pushToast(
          'Chưa cấu hình đường dẫn repo VBot-iOS hoặc VBot-Android trong Cài đặt Dev.',
          'error',
        );
        return;
      }

      const [{ scanHostApisViaDevServer }, { diffHostApiRegistries }] = await Promise.all([
        import('../core/hostApiClient'),
        import('../core/hostApiEngine'),
      ]);

      const res = await scanHostApisViaDevServer({
        mode: 'working_tree',
        branchId: targetBranchId,
        iosRepoPath: settings.localIosRepoPath,
        androidRepoPath: settings.localAndroidRepoPath,
        signal: controller.signal,
      });

      if (
        diffSeq !== hostApiDiffSeq ||
        expectedLoadSeq !== hostApiLoadSeq ||
        options.activeBranchId.value !== targetBranchId ||
        options.isMiniAppOnlyMode.value
      ) {
        return;
      }

      if (!res.ok) {
        options.pushToast(res.error, 'error');
        return;
      }

      const diff = diffHostApiRegistries(
        baseSnapshot,
        res.data.scanned,
        res.data.scannedPlatforms,
      );
      hostApiCleanupDiff.value = diff;

      if (diff.removedActive.length > 0) {
        options.pushToast(
          `Cảnh báo: ${diff.removedActive.length} API đang dùng (Active) bị xóa hoặc mất caller trong working tree!`,
          'error',
        );
      } else {
        options.pushToast(
          `So sánh xong: đã dọn ${diff.cleanedDead.length}/${diff.baseDeadCount} (${diff.cleanupProgressPercent}%) API thừa.`,
          'success',
        );
      }
    } finally {
      if (diffSeq === hostApiDiffSeq) {
        hostApiIsDiffing.value = false;
        activeDiffAbort = null;
      }
    }
  };

  const resetOnLock = () => {
    clearTransientScanState();
    hostApiLoadSeq += 1;
    hostApiSaveSeq += 1;
    hostApiSaving.value = false;
    hostApiUndoStack.value = [];
    hostApiHasDraft.value = false;
    hostApiBaseRegistry.value = null;
    hostApiActiveRegistry.value = null;
    hostApiLoadedBranch.value = null;
    hostApiCapabilities.value = { scan: false, save: false };
    orphanTriageCache = {};
  };

  return {
    hostApiBaseRegistry,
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
    resetOnLock,
  };
}

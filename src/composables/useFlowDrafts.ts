// src/composables/useFlowDrafts.ts
import { ref, type Ref } from 'vue';
import type { DraftPatch } from '../core/datasetDraftStore';
import { copyTextToClipboard, downloadTextFile } from '../core/downloadHelper';
import type { LocalGitStatusResult } from '../core/sourcePeekClient';
import type { FlowExplorerState } from './useFlowExplorer';
import type { ToastVariant } from './useToast';

export interface UseFlowDraftsOptions {
  explorer: FlowExplorerState;
  isMiniAppOnlyMode: Readonly<Ref<boolean>>;
  pushToast: (message: string, variant?: ToastVariant) => unknown;
  importPatchInputRef?: Ref<HTMLInputElement | null>;
}

export function useFlowDrafts(options: UseFlowDraftsOptions) {
  const { explorer, isMiniAppOnlyMode, pushToast } = options;

  const draftPatches = ref<DraftPatch[]>([]);
  const localDevWritable = ref(false);
  const savingDraft = ref(false);
  const localGitStatus = ref<LocalGitStatusResult | null>(null);
  const importPatchInputRef = options.importPatchInputRef ?? ref<HTMLInputElement | null>(null);
  let draftSyncSeq = 0;
  let draftLockEpoch = 0;
  let draftSaveSeq = 0;

  const invalidatePendingDraftOps = () => {
    draftSyncSeq += 1;
  };

  const resetOnLock = () => {
    draftSyncSeq += 1;
    draftLockEpoch += 1;
    savingDraft.value = false;
  };

  const syncDraftOverlay = async (patches: DraftPatch[], persist = true) => {
    if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
    const targetBranchId = explorer.activeBranchId.value;
    const base = explorer.baseDataset;
    const seq = ++draftSyncSeq;
    const lockEpoch = draftLockEpoch;
    const { applyDraftPatchesToDataset, clearDraftPatches, saveDraftPatches } = await import(
      '../core/datasetDraftStore'
    );
    if (
      seq !== draftSyncSeq ||
      lockEpoch !== draftLockEpoch ||
      explorer.activeBranchId.value !== targetBranchId ||
      isMiniAppOnlyMode.value
    ) {
      return;
    }
    if (patches.length === 0) {
      if (persist) clearDraftPatches(targetBranchId);
      draftPatches.value = [];
      explorer.setDatasetOverride(null);
      return;
    }
    const result = applyDraftPatchesToDataset(base, patches);
    if (result.errors.length > 0) {
      pushToast(result.errors[0], 'error');
      return;
    }
    draftPatches.value = patches;
    if (persist) saveDraftPatches(patches, targetBranchId);
    explorer.setDatasetOverride(result.dataset);
  };

  const loadSavedDraftsForBranch = async (branchId: string, onlyIfPresent = false) => {
    if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
    const seq = ++draftSyncSeq;
    const lockEpoch = draftLockEpoch;
    const { loadDraftPatches } = await import('../core/datasetDraftStore');
    if (
      seq !== draftSyncSeq ||
      lockEpoch !== draftLockEpoch ||
      branchId !== explorer.activeBranchId.value ||
      isMiniAppOnlyMode.value
    ) {
      return;
    }
    const saved = loadDraftPatches(branchId);
    if (!onlyIfPresent || saved.length > 0) {
      await syncDraftOverlay(saved, false);
    }
  };

  const handleImportPatchFile = async (rawJson: string) => {
    if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
    const targetBranchId = explorer.activeBranchId.value;
    const lockEpoch = draftLockEpoch;
    const { parseImportedPatchesJson } = await import('../core/datasetDraftStore');
    if (
      lockEpoch !== draftLockEpoch ||
      explorer.activeBranchId.value !== targetBranchId ||
      isMiniAppOnlyMode.value
    ) {
      return;
    }
    const parsed = parseImportedPatchesJson(rawJson);
    if (!parsed.ok) {
      pushToast(parsed.error, 'error');
      return;
    }
    const importedIds = new Set(parsed.patches.map((p) => p.id));
    const merged = [...draftPatches.value, ...parsed.patches];
    await syncDraftOverlay(merged, true);
    if (
      lockEpoch !== draftLockEpoch ||
      explorer.activeBranchId.value !== targetBranchId ||
      isMiniAppOnlyMode.value
    ) {
      return;
    }
    if (parsed.patches.length > 0 && draftPatches.value.some((p) => importedIds.has(p.id))) {
      pushToast(`Đã nhập ${parsed.patches.length} thao tác từ Patch JSON`, 'success');
    }
  };

  const triggerImportPatchFromPalette = () => {
    if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
    importPatchInputRef.value?.click();
  };

  const onPalettePatchFileSelected = async (event: Event) => {
    if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const targetBranchId = explorer.activeBranchId.value;
    const lockEpoch = draftLockEpoch;
    const text = await file.text();
    if (
      lockEpoch !== draftLockEpoch ||
      explorer.activeBranchId.value !== targetBranchId ||
      isMiniAppOnlyMode.value
    ) {
      return;
    }
    await handleImportPatchFile(text);
  };

  const handleApplyDraftPatch = async (patch: DraftPatch) => {
    if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
    const targetBranchId = explorer.activeBranchId.value;
    const lockEpoch = draftLockEpoch;
    const next = [...draftPatches.value, patch];
    await syncDraftOverlay(next, true);
    if (
      lockEpoch !== draftLockEpoch ||
      explorer.activeBranchId.value !== targetBranchId ||
      isMiniAppOnlyMode.value
    ) {
      return;
    }
    if (draftPatches.value.some((p) => p.id === patch.id)) {
      const { summarizeDraftPatch } = await import('../core/datasetDraftStore');
      if (
        lockEpoch !== draftLockEpoch ||
        explorer.activeBranchId.value !== targetBranchId ||
        isMiniAppOnlyMode.value
      ) {
        return;
      }
      pushToast(`Đã ghi nháp: ${summarizeDraftPatch(patch)}`, 'success');
    }
  };

  const handleApplyDraftPatches = async (patches: DraftPatch[]) => {
    if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value || patches.length === 0) return;
    const targetBranchId = explorer.activeBranchId.value;
    const lockEpoch = draftLockEpoch;
    const addedIds = new Set(patches.map((p) => p.id));
    const next = [...draftPatches.value, ...patches];
    await syncDraftOverlay(next, true);
    if (
      lockEpoch !== draftLockEpoch ||
      explorer.activeBranchId.value !== targetBranchId ||
      isMiniAppOnlyMode.value
    ) {
      return;
    }
    if (draftPatches.value.some((p) => addedIds.has(p.id))) {
      pushToast(`Đã ghi nháp ${patches.length} cập nhật node`, 'success');
    }
  };

  const handleUndoDraftPatch = async () => {
    if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value || draftPatches.value.length === 0) return;
    const targetBranchId = explorer.activeBranchId.value;
    const lockEpoch = draftLockEpoch;
    await syncDraftOverlay(draftPatches.value.slice(0, -1), true);
    if (
      lockEpoch !== draftLockEpoch ||
      explorer.activeBranchId.value !== targetBranchId ||
      isMiniAppOnlyMode.value
    ) {
      return;
    }
    pushToast('Đã hoàn tác thao tác nháp gần nhất', 'info');
  };

  const handleDiscardDraftPatches = async () => {
    if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
    const targetBranchId = explorer.activeBranchId.value;
    const lockEpoch = draftLockEpoch;
    await syncDraftOverlay([], true);
    if (
      lockEpoch !== draftLockEpoch ||
      explorer.activeBranchId.value !== targetBranchId ||
      isMiniAppOnlyMode.value
    ) {
      return;
    }
    pushToast('Đã hủy toàn bộ thay đổi nháp', 'info');
  };

  const handleCopyDraftPatch = async () => {
    if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value || draftPatches.value.length === 0) return;
    const ok = await copyTextToClipboard(JSON.stringify({ patches: draftPatches.value }, null, 2));
    pushToast(
      ok ? 'Đã sao chép Patch JSON' : 'Không thể sao chép Patch JSON',
      ok ? 'success' : 'error',
    );
  };

  const handleDownloadDraftPatch = () => {
    if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value || draftPatches.value.length === 0) return;
    downloadTextFile(
      `vbot-flow-patches-${Date.now()}.json`,
      JSON.stringify({ patches: draftPatches.value }, null, 2),
    );
    pushToast('Đã tải file Patch JSON', 'success');
  };

  const handleSaveLocalDraft = async () => {
    if (
      !__ENABLE_TECH_MODE__ ||
      isMiniAppOnlyMode.value ||
      !localDevWritable.value ||
      draftPatches.value.length === 0
    ) {
      return;
    }
    const targetBranchId = explorer.activeBranchId.value;
    const lockEpoch = draftLockEpoch;
    const submittedPatches = [...draftPatches.value];
    const submittedIds = new Set(submittedPatches.map((p) => p.id));
    const isSameContext = () =>
      lockEpoch === draftLockEpoch &&
      explorer.activeBranchId.value === targetBranchId &&
      !isMiniAppOnlyMode.value;
    const saveSeq = ++draftSaveSeq;
    savingDraft.value = true;
    try {
      const resp = await fetch('/__vbot-dev/apply-patches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patches: submittedPatches,
          branchId: targetBranchId,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        changedFiles?: string[];
        error?: string;
        errors?: string[];
      };
      if (!isSameContext()) return;
      if (!resp.ok || !data.ok) {
        pushToast(data.errors?.[0] ?? data.error ?? 'Lưu vào data/*.json thất bại', 'error');
        return;
      }
      const remaining = draftPatches.value.filter((p) => !submittedIds.has(p.id));
      await syncDraftOverlay(remaining, true);
      if (!isSameContext()) return;
      const filesText = (data.changedFiles ?? []).join(', ') || 'data/*.json';
      pushToast(
        remaining.length > 0
          ? `Đã lưu vào ${filesText} (giữ lại ${remaining.length} thao tác nháp mới hơn)`
          : `Đã lưu vào ${filesText}`,
        'success',
      );
    } catch (err) {
      if (!isSameContext()) return;
      pushToast(
        err instanceof Error ? err.message : 'Không thể kết nối server local để lưu',
        'error',
      );
    } finally {
      if (saveSeq === draftSaveSeq) {
        savingDraft.value = false;
      }
    }
  };

  const refreshLocalGitStatus = async () => {
    if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value || !import.meta.env.DEV) return;
    const { fetchLocalGitStatus } = await import('../core/sourcePeekClient');
    const res = await fetchLocalGitStatus();
    localGitStatus.value = res.ok ? res.data : null;
  };

  const probeLocalDevWritable = async () => {
    if (!__ENABLE_TECH_MODE__ || !import.meta.env.DEV) return;
    try {
      const resp = await fetch('/__vbot-dev/status');
      if (resp.ok) {
        const data = (await resp.json()) as { writable?: boolean };
        localDevWritable.value = Boolean(data.writable);
      }
    } catch {
      localDevWritable.value = false;
    }
    void refreshLocalGitStatus();
  };

  const handleHighlightGitDirty = async () => {
    if (!__ENABLE_TECH_MODE__ || isMiniAppOnlyMode.value) return;
    await refreshLocalGitStatus();
    const dirtyFiles = [
      ...(localGitStatus.value?.ios?.changedFiles ?? []),
      ...(localGitStatus.value?.android?.changedFiles ?? []),
    ];
    if (dirtyFiles.length === 0) {
      pushToast('Repo local hiện sạch (không có file đang sửa)', 'info');
      return;
    }
    const [
      { buildImpactIndex },
      { analyzePrImpact },
      { MINI_APP_CATALOG, CORE_BRIDGE_SPECS, BRIDGE_PARITY_ALERTS },
      { MINI_APP_PERMISSION_PROFILES },
    ] = await Promise.all([
      import('../core/impactAnalyzer'),
      import('../core/prImpactEngine'),
      import('../data/miniAppBridgeCatalog'),
      import('../data/miniAppPermissionMatrix'),
    ]);
    const index = buildImpactIndex(
      explorer.dataset,
      MINI_APP_CATALOG,
      CORE_BRIDGE_SPECS,
      MINI_APP_PERMISSION_PROFILES,
      BRIDGE_PARITY_ALERTS,
    );
    const prReport = analyzePrImpact(index, dirtyFiles, explorer.dataset);
    if (prReport.affectedNodes.length === 0) {
      pushToast(`${dirtyFiles.length} file đang sửa nhưng chưa khớp node nào trên sơ đồ`, 'info');
      return;
    }
    explorer.setAudienceMode('tech');
    explorer.setImpactHighlight(
      prReport.affectedNodes.map((a) => a.node.id),
      `Git Local (${dirtyFiles.length} file sửa)`,
    );
    pushToast(
      `Đã tô sáng ${prReport.affectedNodes.length} node bị ảnh hưởng bởi Git Local`,
      'success',
    );
  };

  return {
    draftPatches,
    localDevWritable,
    savingDraft,
    localGitStatus,
    importPatchInputRef,
    syncDraftOverlay,
    loadSavedDraftsForBranch,
    handleImportPatchFile,
    triggerImportPatchFromPalette,
    onPalettePatchFileSelected,
    handleApplyDraftPatch,
    handleApplyDraftPatches,
    handleUndoDraftPatch,
    handleDiscardDraftPatches,
    handleCopyDraftPatch,
    handleDownloadDraftPatch,
    handleSaveLocalDraft,
    refreshLocalGitStatus,
    probeLocalDevWritable,
    handleHighlightGitDirty,
    invalidatePendingDraftOps,
    resetOnLock,
  };
}

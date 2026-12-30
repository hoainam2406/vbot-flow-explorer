// src/composables/useCodebaseWorkspace.ts
import { ref, type Ref } from 'vue';
import type { CodebaseLaunchContext } from '../components/CodebaseNavigatorModal.vue';
import type { CodebaseRegistryFile } from '../data/codebaseSchema';
import type { ToastVariant } from './useToast';

export interface UseCodebaseWorkspaceOptions {
  activeBranchId: Readonly<Ref<string>>;
  isMiniAppOnlyMode: Readonly<Ref<boolean>>;
  localDevWritable: Readonly<Ref<boolean>>;
  hydrated: Readonly<Ref<boolean>>;
  pushToast: (message: string, variant?: ToastVariant) => unknown;
  onBeforeOpen?: () => void;
  onSyncUrl?: () => void;
}

export function useCodebaseWorkspace(options: UseCodebaseWorkspaceOptions) {
  const codebaseNavigatorOpen = ref(false);
  const codebaseLaunchContext = ref<CodebaseLaunchContext | null>(null);
  const codebaseBaseRegistry = ref<CodebaseRegistryFile | null>(null);
  const codebaseActiveRegistry = ref<CodebaseRegistryFile | null>(null);
  const codebaseUndoStack = ref<CodebaseRegistryFile[]>([]);
  const codebaseHasDraft = ref(false);
  const codebaseSaving = ref(false);
  let codebaseLoadSeq = 0;
  let codebaseSaveSeq = 0;

  const openCodebaseNavigator = (context?: CodebaseLaunchContext) => {
    if (!__ENABLE_TECH_MODE__ || options.isMiniAppOnlyMode.value) return;
    options.onBeforeOpen?.();
    codebaseLaunchContext.value = context ?? { cbView: 'navigator' };
    codebaseNavigatorOpen.value = true;
  };

  const handleCodebaseContextChange = (ctx: CodebaseLaunchContext) => {
    if (!codebaseNavigatorOpen.value) return;
    const prev = codebaseLaunchContext.value;
    if (
      prev &&
      prev.cbView === ctx.cbView &&
      prev.cbTab === ctx.cbTab &&
      prev.cbFile === ctx.cbFile &&
      prev.cbPlaybook === ctx.cbPlaybook
    ) {
      return;
    }
    codebaseLaunchContext.value = ctx;
    if (options.hydrated.value) {
      options.onSyncUrl?.();
    }
  };

  const loadCodebaseRegistryForCurrentBranch = async (branchId: string) => {
    if (!__ENABLE_TECH_MODE__) return;
    const seq = ++codebaseLoadSeq;
    try {
      const [{ loadBranchCodebaseRegistry }, { loadCodebaseDraft }] = await Promise.all([
        import('virtual:codebase-registry'),
        import('../core/codebaseDraftStore'),
      ]);
      if (
        seq !== codebaseLoadSeq ||
        branchId !== options.activeBranchId.value ||
        options.isMiniAppOnlyMode.value
      ) {
        return;
      }
      const loaded = await loadBranchCodebaseRegistry(branchId);
      if (
        seq !== codebaseLoadSeq ||
        branchId !== options.activeBranchId.value ||
        options.isMiniAppOnlyMode.value
      ) {
        return;
      }
      if (!loaded) return;
      codebaseBaseRegistry.value = loaded;
      const savedDraft = loadCodebaseDraft(branchId);
      if (savedDraft) {
        codebaseActiveRegistry.value = savedDraft;
        codebaseHasDraft.value = true;
      } else {
        codebaseActiveRegistry.value = loaded;
        codebaseHasDraft.value = false;
      }
      codebaseUndoStack.value = [];
    } catch (err) {
      if (
        seq !== codebaseLoadSeq ||
        branchId !== options.activeBranchId.value ||
        options.isMiniAppOnlyMode.value
      ) {
        return;
      }
      options.pushToast(
        err instanceof Error ? err.message : 'Không thể tải dữ liệu Source Map',
        'error',
      );
    }
  };

  const handleUpdateCodebaseRegistry = async (next: CodebaseRegistryFile) => {
    if (
      !__ENABLE_TECH_MODE__ ||
      options.isMiniAppOnlyMode.value ||
      !codebaseActiveRegistry.value
    ) {
      return;
    }
    const targetBranchId = options.activeBranchId.value;
    const expectedSeq = codebaseLoadSeq;
    const current = codebaseActiveRegistry.value;
    const { saveCodebaseDraft } = await import('../core/codebaseDraftStore');
    if (
      expectedSeq !== codebaseLoadSeq ||
      options.activeBranchId.value !== targetBranchId ||
      options.isMiniAppOnlyMode.value
    ) {
      return;
    }
    codebaseUndoStack.value = [...codebaseUndoStack.value.slice(-19), current];
    codebaseActiveRegistry.value = next;
    codebaseHasDraft.value = true;
    saveCodebaseDraft(next, targetBranchId);
  };

  const handleUndoCodebaseDraft = async () => {
    if (
      !__ENABLE_TECH_MODE__ ||
      options.isMiniAppOnlyMode.value ||
      codebaseUndoStack.value.length === 0
    ) {
      return;
    }
    const targetBranchId = options.activeBranchId.value;
    const expectedSeq = codebaseLoadSeq;
    const prev = codebaseUndoStack.value[codebaseUndoStack.value.length - 1];
    if (!prev) return;
    const remaining = codebaseUndoStack.value.slice(0, -1);
    const { saveCodebaseDraft } = await import('../core/codebaseDraftStore');
    if (
      expectedSeq !== codebaseLoadSeq ||
      options.activeBranchId.value !== targetBranchId ||
      options.isMiniAppOnlyMode.value
    ) {
      return;
    }
    codebaseUndoStack.value = remaining;
    codebaseActiveRegistry.value = prev;
    codebaseHasDraft.value = true;
    saveCodebaseDraft(prev, targetBranchId);
    options.pushToast('Đã hoàn tác chỉnh sửa Source Map gần nhất', 'info');
  };

  const handleDiscardCodebaseDraft = async () => {
    if (
      !__ENABLE_TECH_MODE__ ||
      options.isMiniAppOnlyMode.value ||
      !codebaseBaseRegistry.value
    ) {
      return;
    }
    const targetBranchId = options.activeBranchId.value;
    const expectedSeq = codebaseLoadSeq;
    const base = codebaseBaseRegistry.value;
    const { clearCodebaseDraft } = await import('../core/codebaseDraftStore');
    if (
      expectedSeq !== codebaseLoadSeq ||
      options.activeBranchId.value !== targetBranchId ||
      options.isMiniAppOnlyMode.value
    ) {
      return;
    }
    clearCodebaseDraft(targetBranchId);
    codebaseActiveRegistry.value = base;
    codebaseUndoStack.value = [];
    codebaseHasDraft.value = false;
    options.pushToast('Đã hủy toàn bộ thay đổi Source Map nháp', 'info');
  };

  const handleSaveLocalCodebaseRegistry = async () => {
    if (
      !__ENABLE_TECH_MODE__ ||
      options.isMiniAppOnlyMode.value ||
      !options.localDevWritable.value ||
      !codebaseActiveRegistry.value
    ) {
      return;
    }
    const targetBranchId = options.activeBranchId.value;
    const expectedSeq = codebaseLoadSeq;
    const savedRegistry = codebaseActiveRegistry.value;
    const isSameContext = () =>
      expectedSeq === codebaseLoadSeq &&
      options.activeBranchId.value === targetBranchId &&
      !options.isMiniAppOnlyMode.value;
    const saveSeq = ++codebaseSaveSeq;
    codebaseSaving.value = true;
    try {
      const resp = await fetch('/__vbot-dev/save-codebase', {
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
        options.pushToast(data.errors?.[0] ?? data.error ?? 'Lưu dữ liệu Source Map thất bại', 'error');
        return;
      }
      if (codebaseActiveRegistry.value !== savedRegistry) {
        codebaseBaseRegistry.value = savedRegistry;
        codebaseHasDraft.value = true;
        options.pushToast(
          `Đã lưu bản trước vào ${data.file ?? 'data/codebase.json'} (giữ lại chỉnh sửa mới hơn trong nháp)`,
          'success',
        );
        return;
      }
      const { clearCodebaseDraft } = await import('../core/codebaseDraftStore');
      if (!isSameContext()) return;
      if (codebaseActiveRegistry.value !== savedRegistry) {
        codebaseBaseRegistry.value = savedRegistry;
        codebaseHasDraft.value = true;
        return;
      }
      clearCodebaseDraft(targetBranchId);
      codebaseBaseRegistry.value = savedRegistry;
      codebaseUndoStack.value = [];
      codebaseHasDraft.value = false;
      options.pushToast(`Đã lưu Source Map vào ${data.file ?? 'data/codebase.json'}`, 'success');
    } catch (err) {
      if (!isSameContext()) return;
      options.pushToast(
        err instanceof Error ? err.message : 'Không thể kết nối server local để lưu Source Map',
        'error',
      );
    } finally {
      if (saveSeq === codebaseSaveSeq) {
        codebaseSaving.value = false;
      }
    }
  };

  const handleImportCodebaseJson = async (rawJson: string) => {
    if (!__ENABLE_TECH_MODE__ || options.isMiniAppOnlyMode.value) return;
    const targetBranchId = options.activeBranchId.value;
    const expectedSeq = codebaseLoadSeq;
    const { parseImportedCodebaseRegistryJson } = await import('../core/codebaseDraftStore');
    if (
      expectedSeq !== codebaseLoadSeq ||
      options.activeBranchId.value !== targetBranchId ||
      options.isMiniAppOnlyMode.value
    ) {
      return;
    }
    const parsed = parseImportedCodebaseRegistryJson(rawJson);
    if (!parsed.ok) {
      options.pushToast(parsed.error, 'error');
      return;
    }
    await handleUpdateCodebaseRegistry(parsed.data);
    if (
      expectedSeq !== codebaseLoadSeq ||
      options.activeBranchId.value !== targetBranchId ||
      options.isMiniAppOnlyMode.value
    ) {
      return;
    }
    options.pushToast(`Đã nhập ${parsed.data.files.length} file vào Source Map nháp`, 'success');
  };

  const resetOnLock = () => {
    codebaseNavigatorOpen.value = false;
    codebaseLaunchContext.value = null;
    codebaseSaving.value = false;
    codebaseLoadSeq += 1;
  };

  return {
    codebaseNavigatorOpen,
    codebaseLaunchContext,
    codebaseBaseRegistry,
    codebaseActiveRegistry,
    codebaseUndoStack,
    codebaseHasDraft,
    codebaseSaving,
    openCodebaseNavigator,
    handleCodebaseContextChange,
    loadCodebaseRegistryForCurrentBranch,
    handleUpdateCodebaseRegistry,
    handleUndoCodebaseDraft,
    handleDiscardCodebaseDraft,
    handleSaveLocalCodebaseRegistry,
    handleImportCodebaseJson,
    resetOnLock,
  };
}

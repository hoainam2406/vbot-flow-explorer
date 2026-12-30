<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Compass,
  Copy,
  Download,
  FileCode2,
  FolderGit2,
  Link2,
  Loader2,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  Undo2,
  Upload,
  X,
} from 'lucide-vue-next';
import { useToast } from '../composables/useToast';
import {
  createQuickFileEntryFromCodeRef,
  deleteCodebaseFile,
  deleteTaskPlaybook,
  upsertCodebaseFile,
  upsertTaskPlaybook,
} from '../core/codebaseDraftStore';
import {
  buildTaskNavigationPlan,
  CODEBASE_CRITICALITY_LABELS,
  computeCodebaseCoverage,
  exportTaskPlanMarkdown,
  PLAYBOOK_CATEGORY_LABELS,
  SYMBOL_KIND_LABELS,
  type NavTargetFile,
  type TargetMatchReason,
} from '../core/codebaseNavigatorEngine';
import { scanLocalCodebase, type CodebaseScanReport } from '../core/codebaseScanClient';
import { copyTextToClipboard, downloadTextFile } from '../core/downloadHelper';
import { PARITY_VERDICT_LABELS } from '../core/parityAnalyzer';
import type { SourcePeekLaunchContext } from '../core/sourcePeekClient';
import { loadDevWorkspaceSettings } from '../core/workspaceSettings';
import {
  isSafeCodebaseRelativePath,
  type CodebaseFileEntry,
  type CodebasePlatform,
  type CodebaseRegistryFile,
  type CodebaseSymbol,
  type TaskPlaybook,
} from '../data/codebaseSchema';
import type { MergedFlowDataset } from '../data/schema';
import CodebaseEditorDrawer from './CodebaseEditorDrawer.vue';
import CodebaseRegistryPanel from './CodebaseRegistryPanel.vue';

export type CodebaseStudioTab = 'navigator' | 'registry';

export interface CodebaseLaunchContext {
  cbView?: CodebaseStudioTab;
  cbTab?: 'files' | 'unclassified' | 'playbooks';
  cbFile?: string;
  cbPlaybook?: string;
}

const props = defineProps<{
  open: boolean;
  registry: CodebaseRegistryFile;
  dataset: MergedFlowDataset;
  activeBranchId?: string;
  hasDraft: boolean;
  canUndo: boolean;
  localDevWritable: boolean;
  saving?: boolean;
  initialContext?: CodebaseLaunchContext | null;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  'update:registry': [registry: CodebaseRegistryFile];
  undoDraft: [];
  discardDraft: [];
  saveLocal: [];
  importJson: [rawJson: string];
  openSourcePeek: [context: SourcePeekLaunchContext];
  jumpToNode: [nodeId: string];
  contextChange: [context: CodebaseLaunchContext];
}>();

const { pushToast } = useToast();

const activeTab = ref<CodebaseStudioTab>('navigator');
const registryViewMode = ref<'files' | 'unclassified' | 'playbooks'>('files');
const registryFileId = ref<string | undefined>(undefined);
const registryPlaybookId = ref<string | undefined>(undefined);
const taskQuery = ref('');
const selectedPlaybookId = ref<string>('');
const platformFilter = ref<'all' | 'ios' | 'android' | 'both'>('all');
const completedSteps = ref<Record<string, boolean>>({});
const importInputRef = ref<HTMLInputElement | null>(null);

const emitContextChange = () => {
  if (!props.open) return;
  if (activeTab.value === 'registry') {
    emit('contextChange', {
      cbView: 'registry',
      cbTab: registryViewMode.value,
      ...(registryViewMode.value === 'files' && registryFileId.value
        ? { cbFile: registryFileId.value }
        : {}),
      ...(registryViewMode.value === 'playbooks' && registryPlaybookId.value
        ? { cbPlaybook: registryPlaybookId.value }
        : {}),
    });
    return;
  }
  emit('contextChange', { cbView: 'navigator' });
};

const switchStudioTab = (tab: CodebaseStudioTab) => {
  activeTab.value = tab;
  emitContextChange();
};

const handleRegistryViewModeChange = (mode: 'files' | 'unclassified' | 'playbooks') => {
  registryViewMode.value = mode;
  emitContextChange();
};

const handleRegistrySelectFile = (fileId: string) => {
  registryFileId.value = fileId;
  emitContextChange();
};

const handleRegistrySelectPlaybook = (playbookId: string) => {
  registryPlaybookId.value = playbookId;
  emitContextChange();
};

const copyShareLink = async () => {
  const ok = await copyTextToClipboard(window.location.href);
  pushToast(
    ok ? 'Đã sao chép liên kết chia sẻ' : 'Không thể sao chép liên kết',
    ok ? 'success' : 'error',
  );
};

// Local scan state
const scanReport = ref<CodebaseScanReport | null>(null);
const scanning = ref(false);
const scanError = ref('');

// Editor drawer state
const editorOpen = ref(false);
const editorMode = ref<'file' | 'playbook'>('file');
const editingFile = ref<CodebaseFileEntry | null>(null);
const editingPlaybook = ref<TaskPlaybook | null>(null);
const editorIsExisting = ref(false);

const coverage = computed(() =>
  computeCodebaseCoverage(props.registry, props.dataset),
);

const plan = computed(() =>
  buildTaskNavigationPlan(props.registry, props.dataset, {
    query: taskQuery.value,
    playbookId: selectedPlaybookId.value || undefined,
    platform: platformFilter.value,
  }),
);

const hasAnyTarget = computed(
  () =>
    plan.value.targets.ios.length > 0 ||
    plan.value.targets.android.length > 0 ||
    plan.value.targets.sdk.length > 0,
);

const MATCH_REASON_LABELS: Record<TargetMatchReason, string> = {
  playbook: 'Playbook',
  direct_match: 'Khớp trực tiếp',
  counterpart: 'Đối ứng iOS↔Android',
  dependency: 'Phụ thuộc',
  flow_unclassified: 'Từ Flow (Chưa chuẩn hóa)',
};

const close = () => emit('update:open', false);

const togglePlaybookChip = (playbookId: string) => {
  selectedPlaybookId.value = selectedPlaybookId.value === playbookId ? '' : playbookId;
  completedSteps.value = {};
};

const clearQuery = () => {
  taskQuery.value = '';
  selectedPlaybookId.value = '';
  completedSteps.value = {};
};

const stepCheckKey = (order: number) =>
  `${plan.value.primaryPlaybook?.id ?? plan.value.query}::${order}`;

const toggleStepDone = (order: number) => {
  const k = stepCheckKey(order);
  completedSteps.value = {
    ...completedSteps.value,
    [k]: !completedSteps.value[k],
  };
};

const copyActionPlanMarkdown = async () => {
  const settings = loadDevWorkspaceSettings();
  const md = exportTaskPlanMarkdown(plan.value, settings);
  const ok = await copyTextToClipboard(md);
  if (ok) {
    pushToast('Đã copy Kế hoạch Thực thi (.md) vào clipboard', 'success');
  } else {
    pushToast('Không thể copy vào clipboard trên trình duyệt này', 'error');
  }
};

const copyFilePath = async (filePath: string) => {
  const ok = await copyTextToClipboard(filePath);
  if (ok) {
    pushToast(`Đã copy: ${filePath}`, 'success');
  }
};

const openSourceForTarget = (
  target: Pick<NavTargetFile, 'path' | 'platform'>,
  symbolQuery?: string,
) => {
  const isAndroid = target.platform === 'android' || target.platform === 'sdk_android';
  emit('openSourcePeek', {
    title: symbolQuery ? `${target.path} · ${symbolQuery}` : target.path,
    iosRef: isAndroid ? undefined : target.path,
    androidRef: isAndroid ? target.path : undefined,
    symbolQuery,
  });
};

const handleJumpToNode = (nodeId: string) => {
  close();
  emit('jumpToNode', nodeId);
};

const handleDownloadJson = () => {
  downloadTextFile(
    'codebase.json',
    JSON.stringify(props.registry, null, 2) + '\n',
    'application/json',
  );
  pushToast('Đã tải xuống codebase.json', 'success');
};

const triggerImportJson = () => {
  importInputRef.value?.click();
};

const onImportFileSelected = async (event: Event) => {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    emit('importJson', text);
  } finally {
    if (input) input.value = '';
  }
};

const handleScanLocal = async () => {
  scanning.value = true;
  scanError.value = '';
  try {
    const flowRefs = [
      ...coverage.value.unclassifiedRefs.map((r) => r.ref),
    ];
    const res = await scanLocalCodebase(props.registry, flowRefs);
    if (!res.ok) {
      scanError.value = res.error;
      return;
    }
    scanReport.value = res.data;
    pushToast('Đã quét đối chiếu repo local hoàn tất', 'success');
  } finally {
    scanning.value = false;
  }
};

// Drawer actions
const openCreateFile = () => {
  editorMode.value = 'file';
  editingFile.value = null;
  editorIsExisting.value = false;
  editorOpen.value = true;
};

const openEditFile = (file: CodebaseFileEntry) => {
  editorMode.value = 'file';
  editingFile.value = file;
  editorIsExisting.value = true;
  editorOpen.value = true;
};

const openQuickClassify = (
  codeRef: string,
  options?: {
    platform?: CodebasePlatform;
    relatedNodeIds?: string[];
    symbols?: CodebaseSymbol[];
  },
) => {
  if (!isSafeCodebaseRelativePath(codeRef)) {
    pushToast(`Đường dẫn không hợp lệ hoặc không an toàn: "${codeRef}"`, 'error');
    return;
  }
  const existingIds = new Set(props.registry.files.map((f) => f.id));
  const layerIds = new Set(props.registry.layers.map((l) => l.id));
  editorMode.value = 'file';
  editingFile.value = createQuickFileEntryFromCodeRef(codeRef, {
    existingIds,
    availableLayerIds: layerIds,
    platform: options?.platform,
    relatedNodeIds: options?.relatedNodeIds,
    symbols: options?.symbols,
  });
  editorIsExisting.value = false;
  editorOpen.value = true;
};

const openCreatePlaybook = () => {
  editorMode.value = 'playbook';
  editingPlaybook.value = null;
  editorIsExisting.value = false;
  editorOpen.value = true;
};

const openEditPlaybook = (pb: TaskPlaybook) => {
  editorMode.value = 'playbook';
  editingPlaybook.value = pb;
  editorIsExisting.value = true;
  editorOpen.value = true;
};

const handleSaveFile = (entry: CodebaseFileEntry, originalId?: string) => {
  const res = upsertCodebaseFile(props.registry, entry, originalId);
  if (!res.ok) {
    pushToast(res.error, 'error');
    return;
  }
  emit('update:registry', res.data);
  editorOpen.value = false;
  pushToast(`Đã cập nhật "${entry.path}" vào nháp`, 'success');
};

const handleDeleteFile = (fileId: string) => {
  const res = deleteCodebaseFile(props.registry, fileId);
  if (!res.ok) {
    pushToast(res.error, 'error');
    return;
  }
  emit('update:registry', res.data);
  editorOpen.value = false;
  pushToast('Đã xóa file khỏi danh mục nháp', 'info');
};

const handleApplyMovedPath = (fileId: string, newPath: string) => {
  if (!isSafeCodebaseRelativePath(newPath)) {
    pushToast(`Đường dẫn mới không hợp lệ hoặc không an toàn: "${newPath}"`, 'error');
    return;
  }
  const existing = props.registry.files.find((f) => f.id === fileId);
  if (!existing) return;
  handleSaveFile({ ...existing, path: newPath }, existing.id);
};

const handleBatchAddFiles = (entries: CodebaseFileEntry[]) => {
  if (entries.length === 0) return;
  let nextRegistry = props.registry;
  let addedCount = 0;
  let rejectedCount = 0;
  let firstError = '';
  for (const entry of entries) {
    if (!isSafeCodebaseRelativePath(entry.path)) {
      rejectedCount += 1;
      if (!firstError) {
        firstError = `Đường dẫn không an toàn: "${entry.path}"`;
      }
      continue;
    }
    const res = upsertCodebaseFile(nextRegistry, entry);
    if (res.ok) {
      nextRegistry = res.data;
      addedCount += 1;
    } else {
      rejectedCount += 1;
      if (!firstError) {
        firstError = res.error;
      }
    }
  }
  if (addedCount > 0) {
    emit('update:registry', nextRegistry);
    pushToast(
      rejectedCount > 0
        ? `Đã thêm ${addedCount}/${entries.length} file vào nháp Codebase (bỏ qua ${rejectedCount}: ${firstError})`
        : `Đã thêm ${addedCount} file vào bản nháp Codebase`,
      'success',
    );
  } else if (firstError) {
    pushToast(firstError, 'error');
  }
};

const handleSavePlaybook = (playbook: TaskPlaybook, originalId?: string) => {
  const res = upsertTaskPlaybook(props.registry, playbook, originalId);
  if (!res.ok) {
    pushToast(res.error, 'error');
    return;
  }
  emit('update:registry', res.data);
  editorOpen.value = false;
  pushToast(`Đã cập nhật Playbook "${playbook.title}" vào nháp`, 'success');
};

const handleDeletePlaybook = (playbookId: string) => {
  const res = deleteTaskPlaybook(props.registry, playbookId);
  if (!res.ok) {
    pushToast(res.error, 'error');
    return;
  }
  emit('update:registry', res.data);
  editorOpen.value = false;
  pushToast('Đã xóa Playbook khỏi danh mục nháp', 'info');
};

const onKeyDown = (event: KeyboardEvent) => {
  if (!props.open || event.key !== 'Escape') return;
  event.preventDefault();
  event.stopPropagation();
  if (editorOpen.value) {
    editorOpen.value = false;
    return;
  }
  close();
};

watch(
  () => [props.open, props.initialContext] as const,
  ([isOpen, ctx]) => {
    if (isOpen) {
      const hasRegistryItems = Boolean(ctx?.cbTab || ctx?.cbFile || ctx?.cbPlaybook);
      if (ctx?.cbView === 'registry' || hasRegistryItems) {
        activeTab.value = 'registry';
      } else if (ctx?.cbView === 'navigator') {
        activeTab.value = 'navigator';
      }
      if (ctx?.cbTab) {
        registryViewMode.value = ctx.cbTab;
      } else if (ctx?.cbPlaybook) {
        registryViewMode.value = 'playbooks';
      } else if (ctx?.cbFile) {
        registryViewMode.value = 'files';
      }
      registryFileId.value = ctx?.cbFile;
      registryPlaybookId.value = ctx?.cbPlaybook;
      window.addEventListener('keydown', onKeyDown, true);
    } else {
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
    aria-label="Source Blueprint & Task Navigator"
    class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-slate-50 dark:bg-[#090d16]"
  >
    <input
      ref="importInputRef"
      type="file"
      accept="application/json,.json"
      class="hidden"
      @change="onImportFileSelected"
    />

    <!-- Top Studio Header -->
    <header class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-[#0d1424]">
      <div class="flex flex-wrap items-center gap-3">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          @click="close"
        >
          <ArrowLeft class="h-3.5 w-3.5" />
          Quay lại Sơ đồ
        </button>

        <div class="flex items-center gap-2">
          <span class="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-cyan-500/15 dark:text-cyan-300">
            <Compass class="h-4 w-4" />
          </span>
          <div>
            <div class="flex items-center gap-2">
              <h2 class="text-sm font-bold text-slate-900 dark:text-white">
                Source Map &amp; Dẫn đường Tác vụ
              </h2>
              <span
                v-if="props.activeBranchId"
                class="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
              >
                {{ props.activeBranchId }}
              </span>
              <span
                v-if="props.hasDraft"
                class="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
              >
                Có thay đổi nháp
              </span>
            </div>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">
              Quản lý chặt cấu trúc Layer → File → Class/Hàm và chỉ rõ làm gì, sửa ở đâu trên iOS &amp; Android
            </p>
          </div>
        </div>

        <div class="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold dark:border-slate-800 dark:bg-slate-950">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-md px-3 py-1 transition"
            :class="
              activeTab === 'navigator'
                ? 'bg-white text-indigo-700 shadow-2xs dark:bg-slate-800 dark:text-cyan-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            "
            @click="switchStudioTab('navigator')"
          >
            <Compass class="h-3.5 w-3.5" />
            Tôi muốn làm gì?
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-md px-3 py-1 transition"
            :class="
              activeTab === 'registry'
                ? 'bg-white text-indigo-700 shadow-2xs dark:bg-slate-800 dark:text-cyan-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            "
            @click="switchStudioTab('registry')"
          >
            <FolderGit2 class="h-3.5 w-3.5" />
            Danh mục Mã nguồn &amp; Đồng bộ
            <span class="rounded-full bg-slate-200 px-1.5 py-0 font-mono text-[10px] text-slate-700 dark:bg-slate-700 dark:text-slate-200">
              {{ props.registry.files.length }}
            </span>
          </button>
        </div>
      </div>

      <!-- Persistence & Import/Export Controls -->
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          v-if="props.canUndo"
          type="button"
          class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          @click="emit('undoDraft')"
        >
          <Undo2 class="h-3.5 w-3.5" />
          Hoàn tác
        </button>
        <button
          v-if="props.hasDraft"
          type="button"
          class="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
          @click="emit('discardDraft')"
        >
          <RotateCcw class="h-3.5 w-3.5" />
          Hủy nháp
        </button>
        <button
          v-if="props.localDevWritable && props.hasDraft"
          type="button"
          :disabled="props.saving"
          class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          @click="emit('saveLocal')"
        >
          <Loader2 v-if="props.saving" class="h-3.5 w-3.5 animate-spin" />
          <Save v-else class="h-3.5 w-3.5" />
          Lưu vào codebase.json
        </button>
        <button
          type="button"
          title="Xuất codebase.json"
          class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          @click="handleDownloadJson"
        >
          <Download class="h-3.5 w-3.5" />
          JSON
        </button>
        <button
          type="button"
          title="Sao chép liên kết chia sẻ"
          class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          @click="copyShareLink"
        >
          <Link2 class="h-3.5 w-3.5" />
          Copy link
        </button>
        <button
          type="button"
          title="Nhập codebase.json vào nháp"
          class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          @click="triggerImportJson"
        >
          <Upload class="h-3.5 w-3.5" />
          Nhập
        </button>
      </div>
    </header>

    <!-- Tab 1: Task Navigator ("Tôi muốn làm gì?") -->
    <div
      v-if="activeTab === 'navigator'"
      class="flex min-h-0 flex-1 flex-col overflow-y-auto p-5"
    >
      <!-- Search Hero + Quick Playbooks -->
      <div class="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900/80">
        <div class="flex flex-wrap items-center gap-2.5">
          <div class="relative min-w-[260px] flex-1">
            <Search class="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-indigo-500 dark:text-cyan-400" />
            <input
              v-model="taskQuery"
              type="text"
              aria-label="Mô tả công việc muốn làm"
              placeholder="Bạn muốn làm gì? VD: thêm API mới, thêm action bridge, sửa đổ chuông Android 14, chuyển tiếp..."
              class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-9 pl-9 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-cyan-400 dark:focus:bg-slate-900"
            />
            <button
              v-if="taskQuery || selectedPlaybookId"
              type="button"
              title="Xóa tìm kiếm"
              class="absolute top-2 right-2.5 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              @click="clearQuery"
            >
              <X class="h-3.5 w-3.5" />
            </button>
          </div>

          <div class="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold dark:border-slate-800 dark:bg-slate-950">
            <button
              v-for="opt in [
                { id: 'all', label: 'Tất cả' },
                { id: 'ios', label: 'iOS' },
                { id: 'android', label: 'Android' },
                { id: 'both', label: 'Cả 2' },
              ] as const"
              :key="opt.id"
              type="button"
              class="rounded-lg px-2.5 py-1.5 transition"
              :class="
                platformFilter === opt.id
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              "
              @click="platformFilter = opt.id"
            >
              {{ opt.label }}
            </button>
          </div>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 dark:bg-cyan-600 dark:hover:bg-cyan-500"
            @click="copyActionPlanMarkdown"
          >
            <ClipboardCopy class="h-3.5 w-3.5" />
            Copy Action Plan (.md)
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <span class="mr-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Playbook nhanh:
          </span>
          <button
            v-for="pb in props.registry.playbooks"
            :key="pb.id"
            type="button"
            class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition"
            :class="
              plan.primaryPlaybook?.id === pb.id
                ? 'border-indigo-500 bg-indigo-600 text-white shadow-2xs dark:border-cyan-400 dark:bg-cyan-500/25 dark:text-cyan-200'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:border-cyan-500/50 dark:hover:bg-slate-800'
            "
            @click="togglePlaybookChip(pb.id)"
          >
            <BookOpen class="h-3 w-3" />
            {{ pb.title }}
          </button>
        </div>
      </div>

      <!-- 2-Column Navigator Body -->
      <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <!-- Left Column: Làm gì (Action Steps + Guardrails + Checklist) -->
        <div class="space-y-4 lg:col-span-7">
          <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900/75">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="rounded bg-indigo-50 px-2 py-0.5 text-[10.5px] font-bold text-indigo-700 dark:bg-cyan-500/15 dark:text-cyan-300">
                    {{
                      plan.primaryPlaybook
                        ? PLAYBOOK_CATEGORY_LABELS[plan.primaryPlaybook.category]
                        : plan.mode === 'synthesized'
                          ? 'Tổng hợp tự động'
                          : 'Tổng quan Kiến trúc'
                    }}
                  </span>
                  <span
                    class="rounded px-2 py-0.5 text-[10.5px] font-bold"
                    :class="
                      plan.riskLevel === 'core'
                        ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                        : plan.riskLevel === 'high'
                          ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    "
                  >
                    Rủi ro: {{ CODEBASE_CRITICALITY_LABELS[plan.riskLevel] }}
                  </span>
                </div>
                <h3 class="text-base font-bold text-slate-900 dark:text-white">
                  {{ plan.title }}
                </h3>
                <p class="text-xs text-slate-600 dark:text-slate-300">
                  {{ plan.summary }}
                </p>
              </div>
            </div>

            <div v-if="plan.touchedLayers.length > 0" class="mt-3 flex flex-wrap items-center gap-1.5">
              <span class="text-[11px] font-semibold text-slate-500">Tầng chạm tới:</span>
              <span
                v-for="layer in plan.touchedLayers"
                :key="layer.id"
                class="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {{ layer.order }}. {{ layer.name }}
              </span>
            </div>

            <div
              v-if="plan.alternativePlaybooks.length > 0 && !plan.primaryPlaybook"
              class="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800"
            >
              <span class="text-[11px] font-semibold text-slate-500">Gợi ý Playbook:</span>
              <button
                v-for="alt in plan.alternativePlaybooks"
                :key="alt.id"
                type="button"
                class="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25"
                @click="togglePlaybookChip(alt.id)"
              >
                {{ alt.title }}
              </button>
            </div>
          </div>

          <!-- Parity Alerts -->
          <div
            v-if="plan.parityAlerts.length > 0"
            class="space-y-2 rounded-2xl border border-amber-300 bg-amber-50/90 p-4 dark:border-amber-500/40 dark:bg-amber-500/10"
          >
            <div class="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
              <AlertTriangle class="h-4 w-4 text-amber-600 dark:text-amber-400" />
              Cảnh báo điểm lệch iOS ↔ Android đang mở tại khu vực này ({{ plan.parityAlerts.length }})
            </div>
            <div
              v-for="pa in plan.parityAlerts"
              :key="pa.nodeId"
              class="rounded-xl border border-amber-200 bg-white/85 p-3 text-xs dark:border-amber-500/30 dark:bg-slate-950/70"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                  <span v-if="pa.code" class="font-mono text-amber-700 dark:text-amber-300">
                    [{{ pa.code }}]
                  </span>
                  <span>{{ pa.nodeLabel }}</span>
                  <span class="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                    {{ PARITY_VERDICT_LABELS[pa.verdict] }}
                  </span>
                </div>
                <button
                  type="button"
                  class="text-[11px] font-semibold text-indigo-600 hover:underline dark:text-cyan-400"
                  @click="handleJumpToNode(pa.nodeId)"
                >
                  Xem trên Sơ đồ →
                </button>
              </div>
              <p class="mt-1 text-slate-700 dark:text-slate-300">{{ pa.explanation }}</p>
              <p class="mt-1 text-[11px] text-amber-800 dark:text-amber-300">
                <strong>Khuyến nghị:</strong> {{ pa.recommendation }}
              </p>
            </div>
          </div>

          <!-- Ordered Action Steps -->
          <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900/75">
            <h4 class="mb-3 flex items-center gap-2 text-xs font-bold tracking-wide text-slate-800 uppercase dark:text-slate-200">
              <CheckCircle2 class="h-4 w-4 text-emerald-500" />
              Làm gì — Thứ tự các bước thực thi ({{ plan.steps.length }})
            </h4>

            <div v-if="plan.steps.length === 0" class="py-4 text-center text-xs text-slate-500">
              Nhập từ khóa công việc hoặc chọn một Playbook ở trên để nhận hướng dẫn từng bước.
            </div>

            <div v-else class="space-y-3">
              <div
                v-for="step in plan.steps"
                :key="step.order"
                class="rounded-xl border p-3 transition"
                :class="
                  completedSteps[stepCheckKey(step.order)]
                    ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-500/30 dark:bg-emerald-500/5'
                    : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60'
                "
              >
                <div class="flex items-start gap-2.5">
                  <button
                    type="button"
                    :aria-label="`Đánh dấu xong bước ${step.order}`"
                    class="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition"
                    :class="
                      completedSteps[stepCheckKey(step.order)]
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-300 bg-white text-transparent hover:border-indigo-400 dark:border-slate-600 dark:bg-slate-900'
                    "
                    @click="toggleStepDone(step.order)"
                  >
                    <Check class="h-3.5 w-3.5" />
                  </button>

                  <div class="min-w-0 flex-1 space-y-1.5">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="rounded bg-indigo-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-700 dark:bg-cyan-500/20 dark:text-cyan-300">
                        Bước {{ step.order }}
                      </span>
                      <span class="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {{ step.platform === 'both' ? 'iOS & Android' : step.platform }}
                      </span>
                      <span class="text-xs font-bold text-slate-900 dark:text-white">
                        {{ step.title }}
                      </span>
                    </div>

                    <p class="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      {{ step.action }}
                    </p>

                    <div v-if="step.targetFiles.length > 0" class="flex flex-wrap gap-1.5">
                      <button
                        v-for="tf in step.targetFiles"
                        :key="tf.path"
                        type="button"
                        class="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700 hover:border-indigo-400 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                        @click="openSourceForTarget({ path: tf.path, platform: tf.platform }, tf.symbols[0])"
                      >
                        <FileCode2 class="h-3 w-3 text-indigo-500 dark:text-cyan-400" />
                        <span>{{ tf.path.split('/').pop() }}</span>
                        <span v-if="tf.symbols.length > 0" class="text-emerald-600 dark:text-emerald-400">
                          · {{ tf.symbols[0] }}
                        </span>
                      </button>
                    </div>

                    <pre
                      v-if="step.patternExample"
                      class="overflow-x-auto rounded-lg bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] text-cyan-200"
                    >{{ step.patternExample }}</pre>

                    <p
                      v-if="step.verifyHint"
                      class="text-[11px] text-emerald-700 dark:text-emerald-300"
                    >
                      <strong>Verify:</strong> {{ step.verifyHint }}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Guardrails & Checklist -->
          <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div class="rounded-2xl border border-rose-200 bg-rose-50/75 p-4 dark:border-rose-500/30 dark:bg-rose-500/10">
              <h4 class="mb-2 flex items-center gap-1.5 text-xs font-bold text-rose-900 dark:text-rose-200">
                <ShieldAlert class="h-4 w-4 text-rose-600 dark:text-rose-400" />
                Quy ước &amp; Cạm bẫy (Guardrails)
              </h4>
              <ul class="list-disc space-y-1.5 pl-4 text-xs text-rose-900/90 dark:text-rose-200/90">
                <li v-for="(g, i) in plan.guardrails" :key="i">{{ g }}</li>
              </ul>
            </div>

            <div class="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
              <h4 class="mb-2 flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 class="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Checklist kiểm tra trước khi xong
              </h4>
              <ul class="list-disc space-y-1.5 pl-4 text-xs text-emerald-900/90 dark:text-emerald-200/90">
                <li v-for="(c, i) in plan.checklist" :key="i">{{ c }}</li>
              </ul>
            </div>
          </div>
        </div>

        <!-- Right Column: Ở đâu (iOS <-> Android & SDK Target Map) -->
        <div class="space-y-4 lg:col-span-5">
          <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900/75">
            <h4 class="mb-3 flex items-center gap-2 text-xs font-bold tracking-wide text-slate-800 uppercase dark:text-slate-200">
              <FileCode2 class="h-4 w-4 text-indigo-500 dark:text-cyan-400" />
              Ở đâu — File &amp; Class/Hàm cần chạm
            </h4>

            <div v-if="!hasAnyTarget" class="py-6 text-center text-xs text-slate-500">
              Chưa có file mục tiêu cho bộ lọc hiện tại.
            </div>

            <div v-else class="space-y-4">
              <div
                v-for="group in [
                  { key: 'ios', label: 'VBot iOS (Swift)', items: plan.targets.ios },
                  { key: 'android', label: 'VBot Android (Kotlin)', items: plan.targets.android },
                  { key: 'sdk', label: 'SDK Lõi (VoIP & MiniApp)', items: plan.targets.sdk },
                ]"
                :key="group.key"
              >
                <template v-if="group.items.length > 0">
                  <div class="mb-2 flex items-center justify-between border-b border-slate-100 pb-1 dark:border-slate-800">
                    <span class="text-xs font-bold text-slate-900 dark:text-white">
                      {{ group.label }}
                    </span>
                    <span class="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {{ group.items.length }}
                    </span>
                  </div>

                  <div class="space-y-2.5">
                    <div
                      v-for="target in group.items"
                      :key="target.key"
                      class="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                    >
                      <div class="flex items-start justify-between gap-2">
                        <div class="min-w-0 flex-1">
                          <div class="flex flex-wrap items-center gap-1">
                            <span class="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-cyan-500/15 dark:text-cyan-300">
                              {{ target.layerName }}
                            </span>
                            <span
                              class="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                              :class="
                                target.matchReason === 'counterpart'
                                  ? 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300'
                                  : target.matchReason === 'flow_unclassified'
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                                    : 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              "
                            >
                              {{ MATCH_REASON_LABELS[target.matchReason] }}
                            </span>
                          </div>
                          <div class="mt-1 font-mono text-[11.5px] font-semibold break-all text-slate-900 dark:text-slate-100">
                            {{ target.path }}
                          </div>
                        </div>

                        <div class="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            title="Copy đường dẫn"
                            class="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
                            @click="copyFilePath(target.path)"
                          >
                            <Copy class="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            class="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                            @click="openSourceForTarget(target, target.symbols[0]?.name)"
                          >
                            Source Peek
                          </button>
                        </div>
                      </div>

                      <p class="text-[11.5px] text-slate-700 dark:text-slate-300">
                        {{ target.responsibility }}
                      </p>
                      <p class="text-[11px] text-slate-500 dark:text-slate-400">
                        <strong>Khi nào sửa:</strong> {{ target.whenToEdit }}
                      </p>

                      <!-- Clickable Symbols -->
                      <div v-if="target.symbols.length > 0" class="flex flex-wrap gap-1.5">
                        <button
                          v-for="sym in target.symbols"
                          :key="sym.name"
                          type="button"
                          :title="sym.role"
                          class="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                          @click="openSourceForTarget(target, sym.name)"
                        >
                          <span class="opacity-65">{{ SYMBOL_KIND_LABELS[sym.kind] }}</span>
                          <span>{{ sym.name }}</span>
                        </button>
                      </div>

                      <div class="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                        <div class="flex flex-wrap gap-1">
                          <button
                            v-for="rn in target.relatedNodeIds.slice(0, 3)"
                            :key="rn.id"
                            type="button"
                            class="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 ring-1 ring-slate-200 hover:bg-indigo-50 dark:bg-slate-900 dark:text-cyan-300 dark:ring-slate-700 dark:hover:bg-slate-800"
                            @click="handleJumpToNode(rn.id)"
                          >
                            ↗ {{ rn.label }}
                          </button>
                        </div>

                        <button
                          v-if="!target.managed"
                          type="button"
                          class="inline-flex items-center gap-1 rounded bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-indigo-700 dark:bg-cyan-600"
                          @click="
                            openQuickClassify(target.path, {
                              platform: target.platform,
                              relatedNodeIds: target.relatedNodeIds.map((r) => r.id),
                            })
                          "
                        >
                          <Sparkles class="h-2.5 w-2.5" />
                          Chuẩn hóa
                        </button>
                      </div>
                    </div>
                  </div>
                </template>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Tab 2: Codebase Registry & Local Sync -->
    <CodebaseRegistryPanel
      v-else
      :registry="props.registry"
      :coverage="coverage"
      :local-dev-writable="props.localDevWritable"
      :scan-report="scanReport"
      :scanning="scanning"
      :scan-error="scanError"
      :initial-view-mode="registryViewMode"
      :initial-file-id="registryFileId"
      :initial-playbook-id="registryPlaybookId"
      @scan-local="handleScanLocal"
      @add-file="openCreateFile"
      @edit-file="openEditFile"
      @quick-classify-ref="openQuickClassify"
      @apply-moved-path="handleApplyMovedPath"
      @batch-add-files="handleBatchAddFiles"
      @add-playbook="openCreatePlaybook"
      @edit-playbook="openEditPlaybook"
      @open-source-peek="emit('openSourcePeek', $event)"
      @jump-to-node="handleJumpToNode"
      @view-mode-change="handleRegistryViewModeChange"
      @select-file="handleRegistrySelectFile"
      @select-playbook="handleRegistrySelectPlaybook"
    />

    <!-- Editor Drawer -->
    <CodebaseEditorDrawer
      :open="editorOpen"
      :mode="editorMode"
      :layers="props.registry.layers"
      :all-files="props.registry.files"
      :initial-file="editingFile"
      :initial-playbook="editingPlaybook"
      :is-editing-existing="editorIsExisting"
      @close="editorOpen = false"
      @save-file="handleSaveFile"
      @delete-file="handleDeleteFile"
      @save-playbook="handleSavePlaybook"
      @delete-playbook="handleDeletePlaybook"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Code2,
  FileCode2,
  FolderSearch,
  GitBranch,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-vue-next';
import { draftMissingCodebaseEntries, type SkippedCodebaseDraft } from '../core/codebaseAutoDraft';
import {
  CODEBASE_DOMAIN_LABELS,
  CODEBASE_PLATFORM_LABELS,
  PLAYBOOK_CATEGORY_LABELS,
  SYMBOL_KIND_LABELS,
  type CodebaseCoverageSummary,
  type FlowCodeRefRecord,
} from '../core/codebaseNavigatorEngine';
import type {
  CodebaseScanReport,
  ScannedSourceSymbol,
} from '../core/codebaseScanClient';
import type { SourcePeekLaunchContext } from '../core/sourcePeekClient';
import type {
  CodebaseDomain,
  CodebaseFileEntry,
  CodebasePlatform,
  CodebaseRegistryFile,
  CodebaseSymbol,
  TaskPlaybook,
} from '../data/codebaseSchema';

const props = defineProps<{
  registry: CodebaseRegistryFile;
  coverage: CodebaseCoverageSummary;
  localDevWritable: boolean;
  scanReport: CodebaseScanReport | null;
  scanning: boolean;
  scanError: string;
  initialViewMode?: 'files' | 'unclassified' | 'playbooks';
  initialFileId?: string;
  initialPlaybookId?: string;
}>();

const emit = defineEmits<{
  scanLocal: [];
  addFile: [];
  editFile: [file: CodebaseFileEntry];
  quickClassifyRef: [
    codeRef: string,
    options?: {
      platform?: CodebasePlatform;
      relatedNodeIds?: string[];
      symbols?: CodebaseSymbol[];
    },
  ];
  applyMovedPath: [fileId: string, newPath: string];
  batchAddFiles: [entries: CodebaseFileEntry[]];
  addPlaybook: [];
  editPlaybook: [playbook: TaskPlaybook];
  openSourcePeek: [context: SourcePeekLaunchContext];
  jumpToNode: [nodeId: string];
  viewModeChange: [mode: 'files' | 'unclassified' | 'playbooks'];
  selectFile: [fileId: string];
  selectPlaybook: [playbookId: string];
}>();

const viewMode = ref<'files' | 'unclassified' | 'playbooks'>(
  props.initialViewMode ?? (props.initialPlaybookId ? 'playbooks' : 'files'),
);
const selectedFileId = ref<string>(props.initialFileId ?? '');
const selectedPlaybookId = ref<string>(props.initialPlaybookId ?? '');

const setViewMode = (mode: 'files' | 'unclassified' | 'playbooks') => {
  viewMode.value = mode;
  emit('viewModeChange', mode);
};

const handleSelectFile = (fileId: string) => {
  selectedFileId.value = fileId;
  emit('selectFile', fileId);
};

const handleSelectPlaybook = (playbookId: string) => {
  selectedPlaybookId.value = playbookId;
  emit('selectPlaybook', playbookId);
};

watch(
  () => [props.initialViewMode, props.initialFileId, props.initialPlaybookId] as const,
  ([nextMode, nextFileId, nextPlaybookId]) => {
    if (nextMode) {
      viewMode.value = nextMode;
    } else if (nextPlaybookId) {
      viewMode.value = 'playbooks';
    } else if (nextFileId) {
      viewMode.value = 'files';
    }
    if (nextFileId !== undefined) {
      selectedFileId.value = nextFileId;
    }
    if (nextPlaybookId !== undefined) {
      selectedPlaybookId.value = nextPlaybookId;
    }
  },
);
const searchQuery = ref('');
const filterLayerId = ref<string>('all');
const filterPlatform = ref<string>('all');
const filterDomain = ref<string>('all');

const layerById = computed(
  () => new Map(props.registry.layers.map((l) => [l.id, l])),
);
const fileById = computed(
  () => new Map(props.registry.files.map((f) => [f.id, f])),
);

const scanByFileId = computed(() => {
  const map = new Map<string, CodebaseScanReport['managedResults'][number]>();
  for (const r of props.scanReport?.managedResults ?? []) {
    map.set(r.fileId, r);
  }
  return map;
});

const scanIssuesSummary = computed(() => {
  if (!props.scanReport) return null;
  const missingFiles = props.scanReport.managedResults.filter((r) => !r.exists);
  const symbolMismatches = props.scanReport.managedResults.filter(
    (r) => r.exists && r.missingSymbols.length > 0,
  );
  return {
    missingFiles,
    symbolMismatches,
    issueCount: missingFiles.length + symbolMismatches.length,
  };
});

const filteredFiles = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return [...props.registry.files]
    .filter((f) => {
      if (filterLayerId.value !== 'all' && f.layerId !== filterLayerId.value) return false;
      if (filterPlatform.value !== 'all' && f.platform !== filterPlatform.value) return false;
      if (filterDomain.value !== 'all' && f.domain !== filterDomain.value) return false;
      if (!q) return true;
      return (
        f.path.toLowerCase().includes(q) ||
        f.id.toLowerCase().includes(q) ||
        f.responsibility.toLowerCase().includes(q) ||
        f.symbols.some((s) => s.name.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => {
      const la = layerById.value.get(a.layerId)?.order ?? 99;
      const lb = layerById.value.get(b.layerId)?.order ?? 99;
      return la - lb || a.platform.localeCompare(b.platform) || a.path.localeCompare(b.path);
    });
});

const filteredUnclassified = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return props.coverage.unclassifiedRefs.filter((rec) => {
    if (filterPlatform.value === 'ios' && rec.platform !== 'ios') return false;
    if (filterPlatform.value === 'android' && rec.platform !== 'android') return false;
    if (!q) return true;
    return (
      rec.ref.toLowerCase().includes(q) ||
      rec.nodeLabels.some((lbl) => lbl.toLowerCase().includes(q))
    );
  });
});

const filteredPlaybooks = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return props.registry.playbooks.filter((pb) => {
    if (!q) return true;
    return (
      pb.title.toLowerCase().includes(q) ||
      pb.summary.toLowerCase().includes(q) ||
      pb.keywords.some((k) => k.toLowerCase().includes(q))
    );
  });
});

function toCodebaseSymbols(discovered: ScannedSourceSymbol[]): CodebaseSymbol[] {
  return discovered.slice(0, 6).map((s) => ({
    name: s.name,
    kind: s.kind,
    role: `Khai báo ${s.kind} tại dòng ${s.line}`,
    lineHint: s.line,
  }));
}

function classifyFromFlowRecord(rec: FlowCodeRefRecord) {
  const scanHit = props.scanReport?.untrackedFlowRefs.find((u) => u.ref === rec.ref);
  emit('quickClassifyRef', rec.ref, {
    platform: rec.platform,
    relatedNodeIds: rec.nodeIds,
    symbols: scanHit ? toCodebaseSymbols(scanHit.discoveredSymbols) : [],
  });
}

// Auto-draft missing codeRefs preview state
const autoDraftPreviewOpen = ref(false);
const autoDraftCandidates = ref<CodebaseFileEntry[]>([]);
const autoDraftSkipped = ref<SkippedCodebaseDraft[]>([]);
const autoDraftSelectedIds = ref<Record<string, boolean>>({});

const selectedAutoDraftEntries = computed(() =>
  autoDraftCandidates.value.filter((entry) => autoDraftSelectedIds.value[entry.id]),
);

const openAutoDraftPreview = () => {
  const res = draftMissingCodebaseEntries({
    uncoveredRefs: filteredUnclassified.value,
    registry: props.registry,
    scanReport: props.scanReport,
  });
  autoDraftCandidates.value = res.entries;
  autoDraftSkipped.value = res.skipped;
  const selected: Record<string, boolean> = {};
  for (const entry of res.entries) {
    selected[entry.id] = true;
  }
  autoDraftSelectedIds.value = selected;
  autoDraftPreviewOpen.value = true;
};

const closeAutoDraftPreview = () => {
  autoDraftPreviewOpen.value = false;
  autoDraftCandidates.value = [];
  autoDraftSkipped.value = [];
  autoDraftSelectedIds.value = {};
};

const confirmAutoDraftBatch = () => {
  const chosen = selectedAutoDraftEntries.value;
  if (chosen.length === 0) return;
  emit('batchAddFiles', chosen);
  closeAutoDraftPreview();
};

watch(
  () => [props.registry, viewMode.value, filterPlatform.value] as const,
  () => {
    if (autoDraftPreviewOpen.value) {
      closeAutoDraftPreview();
    }
  },
);

function resolveSourcePlatform(platform: CodebasePlatform): 'ios' | 'android' | undefined {
  if (platform === 'ios' || platform === 'sdk_ios') return 'ios';
  if (platform === 'android' || platform === 'sdk_android') return 'android';
  return undefined;
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
    <!-- KPI Strip -->
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900/70">
        <div class="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          <span>File đã chuẩn hóa</span>
          <FileCode2 class="h-4 w-4 text-indigo-500 dark:text-cyan-400" />
        </div>
        <div class="mt-1 flex items-baseline gap-2">
          <span class="font-mono text-2xl font-bold text-slate-900 dark:text-white">
            {{ props.coverage.managedFileCount }}
          </span>
          <span class="text-[11px] text-slate-500 dark:text-slate-400">
            / {{ props.registry.layers.length }} tầng
          </span>
        </div>
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900/70">
        <div class="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          <span>Class / Hàm quản lý</span>
          <Code2 class="h-4 w-4 text-emerald-500" />
        </div>
        <div class="mt-1 flex items-baseline gap-2">
          <span class="font-mono text-2xl font-bold text-slate-900 dark:text-white">
            {{ props.coverage.managedSymbolCount }}
          </span>
          <span class="text-[11px] text-slate-500 dark:text-slate-400">
            {{ props.coverage.playbookCount }} Playbook
          </span>
        </div>
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900/70">
        <div class="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          <span>Độ phủ Flow codeRefs</span>
          <Layers class="h-4 w-4 text-sky-500" />
        </div>
        <div class="mt-1 flex items-baseline gap-2">
          <span class="font-mono text-2xl font-bold text-slate-900 dark:text-white">
            {{ props.coverage.coveragePercent }}%
          </span>
          <span class="text-[11px] text-slate-500 dark:text-slate-400">
            {{ props.coverage.flowClassifiedCount }}/{{ props.coverage.flowCodeRefTotal }}
          </span>
        </div>
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900/70">
        <div class="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          <span>Đồng bộ Repo Local</span>
          <FolderSearch class="h-4 w-4 text-amber-500" />
        </div>
        <div class="mt-1 flex items-baseline gap-2">
          <template v-if="scanIssuesSummary">
            <span
              class="font-mono text-2xl font-bold"
              :class="
                scanIssuesSummary.issueCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              "
            >
              {{ scanIssuesSummary.issueCount }}
            </span>
            <span class="text-[11px] text-slate-500 dark:text-slate-400">
              lệch ({{ props.scanReport?.totalUntrackedRepoCount ?? 0 }} file repo mới)
            </span>
          </template>
          <template v-else>
            <span class="text-xs font-medium text-slate-500 dark:text-slate-400">
              Chưa quét phiên này
            </span>
          </template>
        </div>
      </div>
    </div>

    <!-- Toolbar -->
    <div class="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/70">
      <div class="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold dark:border-slate-800 dark:bg-slate-950">
        <button
          type="button"
          class="rounded-md px-2.5 py-1 transition"
          :class="
            viewMode === 'files'
              ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
          "
          @click="setViewMode('files')"
        >
          Files đã chuẩn hóa ({{ props.registry.files.length }})
        </button>
        <button
          type="button"
          class="rounded-md px-2.5 py-1 transition"
          :class="
            viewMode === 'unclassified'
              ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
          "
          @click="setViewMode('unclassified')"
        >
          Chưa chuẩn hóa từ Flow ({{ props.coverage.flowUnclassifiedCount }})
        </button>
        <button
          type="button"
          class="rounded-md px-2.5 py-1 transition"
          :class="
            viewMode === 'playbooks'
              ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
          "
          @click="setViewMode('playbooks')"
        >
          Task Playbooks ({{ props.registry.playbooks.length }})
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25"
          @click="emit('addFile')"
        >
          <Plus class="h-3.5 w-3.5" />
          Thêm File
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
          @click="emit('addPlaybook')"
        >
          <Plus class="h-3.5 w-3.5" />
          Thêm Playbook
        </button>
        <button
          type="button"
          :disabled="props.scanning || !props.localDevWritable"
          :title="
            props.localDevWritable
              ? 'Quét repo local VBot-iOS & VBot-Android để kiểm tra file thiếu/đổi chỗ và symbol'
              : 'Chỉ khả dụng khi chạy pnpm dev trên máy local'
          "
          class="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
          @click="emit('scanLocal')"
        >
          <Loader2 v-if="props.scanning" class="h-3.5 w-3.5 animate-spin" />
          <RefreshCw v-else class="h-3.5 w-3.5" />
          {{ props.scanning ? 'Đang quét repo...' : 'Quét Repo Local' }}
        </button>
      </div>
    </div>

    <!-- Filter bar -->
    <div class="flex flex-wrap items-center gap-2">
      <div class="relative min-w-[220px] flex-1">
        <Search class="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          v-model="searchQuery"
          type="text"
          placeholder="Lọc theo tên file, đường dẫn, class/hàm hoặc từ khóa..."
          class="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-cyan-400"
        />
      </div>
      <select
        v-if="viewMode === 'files'"
        v-model="filterLayerId"
        class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
      >
        <option value="all">Mọi Layer</option>
        <option v-for="l in props.registry.layers" :key="l.id" :value="l.id">
          {{ l.order }}. {{ l.name }}
        </option>
      </select>
      <select
        v-if="viewMode !== 'playbooks'"
        v-model="filterPlatform"
        class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
      >
        <option value="all">Mọi Nền tảng</option>
        <option v-for="(label, key) in CODEBASE_PLATFORM_LABELS" :key="key" :value="key">
          {{ label }}
        </option>
      </select>
      <select
        v-if="viewMode === 'files'"
        v-model="filterDomain"
        class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
      >
        <option value="all">Mọi Domain</option>
        <option
          v-for="(label, key) in CODEBASE_DOMAIN_LABELS"
          :key="key"
          :value="key as CodebaseDomain"
        >
          {{ label }}
        </option>
      </select>
    </div>

    <!-- Scan notice / results -->
    <div
      v-if="props.scanError"
      class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
    >
      {{ props.scanError }}
    </div>

    <div
      v-if="props.scanReport && scanIssuesSummary"
      class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
          <GitBranch class="h-4 w-4 text-indigo-500 dark:text-cyan-400" />
          <span>Kết quả Quét Repo Local</span>
          <span
            v-if="props.scanReport.iosBranch"
            class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
          >
            iOS: {{ props.scanReport.iosBranch }}
          </span>
          <span
            v-if="props.scanReport.androidBranch"
            class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
          >
            Android: {{ props.scanReport.androidBranch }}
          </span>
        </div>
        <span
          v-if="scanIssuesSummary.issueCount === 0"
          class="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
        >
          <CheckCircle2 class="h-3.5 w-3.5" />
          Toàn bộ file & symbol khớp với code thật
        </span>
      </div>

      <div
        v-if="scanIssuesSummary.missingFiles.length > 0"
        class="space-y-1.5 rounded-lg border border-rose-200 bg-rose-50/70 p-3 text-xs dark:border-rose-500/30 dark:bg-rose-500/10"
      >
        <div class="font-bold text-rose-800 dark:text-rose-200">
          File không tìm thấy ở đường dẫn cũ ({{ scanIssuesSummary.missingFiles.length }})
        </div>
        <div
          v-for="item in scanIssuesSummary.missingFiles"
          :key="item.fileId"
          class="flex flex-wrap items-center justify-between gap-2 rounded bg-white/80 px-2.5 py-1.5 dark:bg-slate-950/60"
        >
          <span class="font-mono text-[11px] text-rose-700 dark:text-rose-300">
            {{ item.path }}
          </span>
          <button
            v-if="item.suggestedMovedPath"
            type="button"
            class="rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-indigo-700"
            @click="emit('applyMovedPath', item.fileId, item.suggestedMovedPath)"
          >
            Cập nhật sang {{ item.suggestedMovedPath }}
          </button>
        </div>
      </div>

      <div
        v-if="scanIssuesSummary.symbolMismatches.length > 0"
        class="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs dark:border-amber-500/30 dark:bg-amber-500/10"
      >
        <div class="font-bold text-amber-800 dark:text-amber-200">
          File có Symbol không còn khớp ({{ scanIssuesSummary.symbolMismatches.length }})
        </div>
        <div
          v-for="item in scanIssuesSummary.symbolMismatches"
          :key="item.fileId"
          class="flex flex-wrap items-center justify-between gap-2 rounded bg-white/80 px-2.5 py-1.5 dark:bg-slate-950/60"
        >
          <span class="font-mono text-[11px] text-slate-700 dark:text-slate-200">
            {{ item.path }}
          </span>
          <span class="font-mono text-[11px] text-amber-700 dark:text-amber-300">
            Thiếu: {{ item.missingSymbols.join(', ') }}
          </span>
        </div>
      </div>

      <div
        v-if="props.scanReport.untrackedRepoFiles.length > 0"
        class="rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60"
      >
        <div class="mb-2 flex items-center justify-between">
          <span class="font-bold text-slate-800 dark:text-slate-200">
            File mới trong Repo chưa đưa vào quản lý (hiển thị {{ props.scanReport.untrackedRepoFiles.length }} / {{ props.scanReport.totalUntrackedRepoCount }})
          </span>
        </div>
        <div class="grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto md:grid-cols-2">
          <div
            v-for="uf in props.scanReport.untrackedRepoFiles.slice(0, 30)"
            :key="`${uf.platform}::${uf.path}`"
            class="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-1 dark:border-slate-800 dark:bg-slate-900"
          >
            <span class="min-w-0 truncate font-mono text-[11px] text-slate-700 dark:text-slate-300">
              [{{ uf.platform.toUpperCase() }}] {{ uf.path }}
            </span>
            <button
              type="button"
              class="shrink-0 rounded bg-indigo-50 px-2 py-0.5 text-[10.5px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25"
              @click="emit('quickClassifyRef', uf.path, { platform: uf.platform })"
            >
              Chuẩn hóa
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Files View -->
    <div v-if="viewMode === 'files'" class="grid grid-cols-1 gap-3 xl:grid-cols-2">
      <article
        v-for="file in filteredFiles"
        :key="file.id"
        class="flex cursor-pointer flex-col justify-between gap-3 rounded-xl border bg-white p-4 shadow-2xs transition dark:bg-slate-900/75"
        :class="
          selectedFileId === file.id
            ? 'border-indigo-500 ring-2 ring-indigo-500/20 dark:border-cyan-400 dark:ring-cyan-400/20'
            : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
        "
        @click="handleSelectFile(file.id)"
      >
        <div class="space-y-2">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-slate-700">
                  {{ CODEBASE_PLATFORM_LABELS[file.platform] }}
                </span>
                <span class="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-cyan-500/15 dark:text-cyan-300">
                  {{ layerById.get(file.layerId)?.name ?? file.layerId }}
                </span>
                <span
                  v-if="file.criticality === 'core'"
                  class="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                >
                  Cốt lõi
                </span>
                <span
                  v-if="scanByFileId.get(file.id) && !scanByFileId.get(file.id)!.exists"
                  class="inline-flex items-center gap-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800"
                >
                  <AlertTriangle class="h-3 w-3" />
                  Không thấy trên đĩa
                </span>
              </div>
              <div class="mt-1.5 font-mono text-xs font-semibold break-all text-slate-900 dark:text-slate-100">
                {{ file.path }}
              </div>
            </div>

            <div class="flex shrink-0 items-center gap-1">
              <button
                v-if="resolveSourcePlatform(file.platform)"
                type="button"
                class="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                @click="
                  emit('openSourcePeek', {
                    title: file.path,
                    iosRef: resolveSourcePlatform(file.platform) === 'ios' ? file.path : undefined,
                    androidRef:
                      resolveSourcePlatform(file.platform) === 'android' ? file.path : undefined,
                    symbolQuery: file.symbols[0]?.name,
                  })
                "
              >
                Source Peek
              </button>
              <button
                type="button"
                class="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                title="Chỉnh sửa file"
                @click="handleSelectFile(file.id); emit('editFile', file)"
              >
                <Pencil class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <p class="text-xs text-slate-700 dark:text-slate-300">
            {{ file.responsibility }}
          </p>
          <p class="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-slate-950/70 dark:text-slate-400">
            <strong class="text-slate-800 dark:text-slate-200">Khi nào sửa:</strong>
            {{ file.whenToEdit }}
          </p>

          <div v-if="file.symbols.length > 0" class="flex flex-wrap gap-1.5">
            <button
              v-for="sym in file.symbols"
              :key="sym.name"
              type="button"
              :title="sym.role"
              class="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50/70 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
              @click="
                emit('openSourcePeek', {
                  title: `${file.path} · ${sym.name}`,
                  iosRef: resolveSourcePlatform(file.platform) === 'ios' ? file.path : undefined,
                  androidRef:
                    resolveSourcePlatform(file.platform) === 'android' ? file.path : undefined,
                  symbolQuery: sym.name,
                })
              "
            >
              <span class="opacity-65">{{ SYMBOL_KIND_LABELS[sym.kind] }}</span>
              <span>{{ sym.name }}</span>
            </button>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] dark:border-slate-800">
          <div class="flex flex-wrap items-center gap-1.5">
            <span
              v-for="cid in file.counterpartFileIds"
              :key="cid"
              class="rounded bg-violet-50 px-1.5 py-0.5 font-mono text-[10px] text-violet-700 dark:bg-violet-500/15 dark:text-violet-300"
            >
              ↔ {{ fileById.get(cid)?.path.split('/').pop() ?? cid }}
            </span>
          </div>
          <div class="flex flex-wrap items-center gap-1">
            <button
              v-for="nid in file.relatedNodeIds.slice(0, 3)"
              :key="nid"
              type="button"
              class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 hover:bg-indigo-100 hover:text-indigo-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-cyan-300"
              @click="emit('jumpToNode', nid)"
            >
              #{{ nid }}
            </button>
          </div>
        </div>
      </article>
    </div>

    <!-- Unclassified Flow Refs View -->
    <div v-else-if="viewMode === 'unclassified'" class="space-y-2.5">
      <div
        v-if="filteredUnclassified.length > 0"
        class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 dark:border-cyan-500/35 dark:bg-cyan-500/10"
      >
        <div class="text-xs text-indigo-900 dark:text-cyan-100">
          Có <strong>{{ filteredUnclassified.length }}</strong> codeRefs chưa chuẩn hóa theo bộ lọc hiện tại.
        </div>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 dark:bg-cyan-600 dark:hover:bg-cyan-500"
          @click="openAutoDraftPreview"
        >
          <Sparkles class="h-3.5 w-3.5" />
          Auto-draft codeRefs chưa chuẩn hóa
        </button>
      </div>

      <div
        v-if="autoDraftPreviewOpen"
        class="space-y-3 rounded-xl border border-indigo-300 bg-white p-4 shadow-sm dark:border-cyan-500/40 dark:bg-slate-900"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 class="text-xs font-bold text-slate-900 dark:text-white">
              Xem trước Auto-draft ({{ selectedAutoDraftEntries.length }} / {{ autoDraftCandidates.length }} được chọn)
            </h4>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">
              Các file hợp lệ được tạo sẵn metadata theo chuẩn schema; bỏ chọn file chưa muốn thêm vào nháp.
            </p>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              @click="closeAutoDraftPreview"
            >
              Đóng
            </button>
            <button
              type="button"
              :disabled="selectedAutoDraftEntries.length === 0"
              class="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              @click="confirmAutoDraftBatch"
            >
              Thêm {{ selectedAutoDraftEntries.length }} file vào bản nháp Codebase
            </button>
          </div>
        </div>

        <div
          v-if="autoDraftSkipped.length > 0"
          class="rounded-lg border border-amber-200 bg-amber-50/80 p-2.5 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <div class="font-bold">Đã bỏ qua {{ autoDraftSkipped.length }} đường dẫn:</div>
          <ul class="mt-1 list-disc space-y-0.5 pl-4">
            <li v-for="(skip, idx) in autoDraftSkipped.slice(0, 10)" :key="`${skip.ref}-${idx}`">
              <code class="font-mono">{{ skip.ref }}</code> — {{ skip.reason }}
            </li>
          </ul>
        </div>

        <div
          v-if="autoDraftCandidates.length === 0"
          class="py-3 text-center text-xs text-slate-500"
        >
          Không có mục mới hợp lệ để auto-draft.
        </div>

        <ul v-else class="max-h-60 space-y-1.5 overflow-y-auto pr-1">
          <li
            v-for="entry in autoDraftCandidates"
            :key="entry.id"
            class="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60"
          >
            <input
              v-model="autoDraftSelectedIds[entry.id]"
              type="checkbox"
              class="mt-0.5 rounded"
            />
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white dark:bg-slate-700">
                  {{ entry.platform }}
                </span>
                <span class="truncate font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {{ entry.path }}
                </span>
                <span class="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-cyan-500/15 dark:text-cyan-300">
                  {{ entry.layerId }}
                </span>
                <span
                  v-if="entry.symbols.length > 0"
                  class="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                >
                  {{ entry.symbols.length }} symbol
                </span>
              </div>
              <div class="mt-0.5 font-mono text-[10px] text-slate-500">
                id: {{ entry.id }} · nodes: {{ entry.relatedNodeIds.length }}
              </div>
            </div>
          </li>
        </ul>
      </div>

      <div
        v-if="filteredUnclassified.length === 0"
        class="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
      >
        Tất cả codeRefs trong sơ đồ luồng (theo bộ lọc hiện tại) đều đã được chuẩn hóa!
      </div>
      <div
        v-for="rec in filteredUnclassified"
        :key="`${rec.platform}::${rec.ref}`"
        class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900/75"
      >
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center gap-2">
            <span class="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white dark:bg-slate-700">
              {{ rec.platform }}
            </span>
            <span class="truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
              {{ rec.ref }}
            </span>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-[11px] text-slate-500">Node liên quan:</span>
            <button
              v-for="(nid, idx) in rec.nodeIds.slice(0, 4)"
              :key="nid"
              type="button"
              class="rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] text-slate-700 hover:bg-indigo-100 hover:text-indigo-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-cyan-300"
              @click="emit('jumpToNode', nid)"
            >
              {{ rec.nodeLabels[idx] ?? nid }}
            </button>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <button
            type="button"
            class="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            @click="
              emit('openSourcePeek', {
                title: rec.ref,
                iosRef: rec.platform === 'ios' ? rec.ref : undefined,
                androidRef: rec.platform === 'android' ? rec.ref : undefined,
              })
            "
          >
            Source Peek
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 dark:bg-cyan-600 dark:hover:bg-cyan-500"
            @click="classifyFromFlowRecord(rec)"
          >
            <Sparkles class="h-3 w-3" />
            Chuẩn hóa
          </button>
        </div>
      </div>
    </div>

    <!-- Playbooks View -->
    <div v-else class="grid grid-cols-1 gap-3 lg:grid-cols-2">
      <article
        v-for="pb in filteredPlaybooks"
        :key="pb.id"
        class="flex cursor-pointer flex-col justify-between gap-3 rounded-xl border bg-white p-4 shadow-2xs transition dark:bg-slate-900/75"
        :class="
          selectedPlaybookId === pb.id
            ? 'border-indigo-500 ring-2 ring-indigo-500/20 dark:border-cyan-400 dark:ring-cyan-400/20'
            : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
        "
        @click="handleSelectPlaybook(pb.id)"
      >
        <div class="space-y-2">
          <div class="flex items-start justify-between gap-2">
            <div>
              <div class="flex items-center gap-1.5">
                <BookOpen class="h-3.5 w-3.5 text-indigo-600 dark:text-cyan-400" />
                <span class="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-cyan-500/15 dark:text-cyan-300">
                  {{ PLAYBOOK_CATEGORY_LABELS[pb.category] }}
                </span>
                <span class="font-mono text-[10px] text-slate-500">
                  {{ pb.steps.length }} bước
                </span>
              </div>
              <h4 class="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                {{ pb.title }}
              </h4>
            </div>
            <button
              type="button"
              class="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              title="Chỉnh sửa Playbook"
              @click="handleSelectPlaybook(pb.id); emit('editPlaybook', pb)"
            >
              <Pencil class="h-3.5 w-3.5" />
            </button>
          </div>
          <p class="text-xs text-slate-600 dark:text-slate-300">
            {{ pb.summary }}
          </p>
          <div class="flex flex-wrap gap-1">
            <span
              v-for="kw in pb.keywords.slice(0, 6)"
              :key="kw"
              class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-400"
            >
              #{{ kw }}
            </span>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>

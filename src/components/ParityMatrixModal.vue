<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Code2,
  Copy,
  Download,
  ExternalLink,
  GitBranch,
  Info,
  Scale,
  Send,
  Sparkles,
} from 'lucide-vue-next';
import CreateVbotWorkTaskModal from './CreateVbotWorkTaskModal.vue';
import ParityFilterBar from './parity/ParityFilterBar.vue';
import ParityTableRow from './parity/ParityTableRow.vue';
import {
  CATEGORY_META,
  FIX_TARGET_STYLES,
  KIND_LABELS,
  NEEDS_FIX_CLS,
  VERDICT_STYLES,
  type BranchDeltaFilter,
  type VerdictFilter,
} from './parity/parityStyles';
import { FLOW_EXPLORER_KEY } from '../composables/useFlowExplorer';
import { useToast } from '../composables/useToast';
import {
  copyTextToClipboard,
  downloadTextFile,
  slugifyFilename,
} from '../core/downloadHelper';
import { findNodeById } from '../core/graphEngine';
import {
  compareParityAgainstBase,
  exportParityReportToMarkdown,
  extractParityReport,
  PARITY_FIX_TARGET_LABELS,
  PARITY_NEEDS_FIX_LABELS,
  PARITY_VERDICT_LABELS,
  type ParityBranchDeltaSummary,
  type ParityBranchOrigin,
  type ParityCategory,
  type ParityItem,
} from '../core/parityAnalyzer';
import {
  loadCreatedVbotWorkTasks,
  type CreatedVbotWorkTask,
} from '../core/vbotWorkClient';
import {
  buildParityTaskDraft,
  buildParityTaskMarkdown,
  loadParityTriageMap,
  PARITY_TRIAGE_LABELS,
  resolveVbotWorkUrl,
  saveParityTriageStatus,
  type ParityTriageStatus,
  type VbotWorkTaskDraft,
} from '../core/vbotWorkTemplates';
import {
  buildParityItemAiContextPrompt,
  buildParityPortPrompt,
  type LiveSourceContextSnippet,
} from '../core/aiContextExport';
import {
  extractCodeRefsByPlatform,
  fetchLocalSourceFile,
  type SourcePeekLaunchContext,
} from '../core/sourcePeekClient';
import { loadDevWorkspaceSettings } from '../core/workspaceSettings';
import type {
  MergedFlowDataset,
  ParityFixTarget,
  Platform,
} from '../data/schema';

const props = defineProps<{
  open: boolean;
  baseBranchDataset?: MergedFlowDataset;
  baseBranchId?: string;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  openSourcePeek: [context: SourcePeekLaunchContext];
}>();

const explorer = inject(FLOW_EXPLORER_KEY);
if (!explorer) {
  throw new Error('FLOW_EXPLORER_KEY must be provided');
}

const { pushToast } = useToast();
const selectedVerdict = ref<VerdictFilter>('all');
const branchDeltaFilter = ref<BranchDeltaFilter>('all');
const selectedFixTarget = ref<'all' | ParityFixTarget>('all');
const selectedCategory = ref<'all' | ParityCategory>('all');
const selectedBranchId = ref<string>('all');
const selectedTriage = ref<'all' | ParityTriageStatus>('all');
const triageMap = ref<Record<string, ParityTriageStatus>>(loadParityTriageMap());
const createdTasksMap = ref<Record<string, CreatedVbotWorkTask>>(loadCreatedVbotWorkTasks());
const createTaskOpen = ref(false);
const activeTaskDraft = ref<VbotWorkTaskDraft | null>(null);
const query = ref('');
const selectedNodeId = ref<string | null>(null);
const copiedMd = ref(false);
const filterBarRef = ref<InstanceType<typeof ParityFilterBar> | null>(null);
let copyResetTimer: ReturnType<typeof setTimeout> | null = null;
const devSettings = ref(loadDevWorkspaceSettings());
const copiedPromptPlatform = ref<Platform | null>(null);
let promptCopyTimer: ReturnType<typeof setTimeout> | null = null;
const promptPreviewOpen = ref(false);
const activePromptTab = ref<Platform>('ios');
const copiedCode = ref<string | null>(null);
let codeCopyTimer: ReturnType<typeof setTimeout> | null = null;
const includeLocalCodeInPortPrompt = ref(true);
const copyingPortPrompt = ref(false);

const handleOpenSourcePeekForItem = (item: ParityItem) => {
  const node = findNodeById(explorer.dataset, item.nodeId);
  if (!node) return;
  const grouped = extractCodeRefsByPlatform(node);
  if (grouped.ios.length === 0 && grouped.android.length === 0) {
    pushToast('Mục này chưa gắn codeRefs', 'info');
    return;
  }
  emit('openSourcePeek', {
    title: `${item.code} · ${item.nodeLabel}`,
    nodeId: item.nodeId,
    iosRef: grouped.ios[0],
    androidRef: grouped.android[0],
    iosRefs: grouped.ios,
    androidRefs: grouped.android,
  });
};

const handleCopyPortPrompt = async (
  item: ParityItem,
  direction: 'ios_to_android' | 'android_to_ios',
) => {
  copyingPortPrompt.value = true;
  try {
    const freshSettings = loadDevWorkspaceSettings();
    devSettings.value = freshSettings;
    const liveSources: LiveSourceContextSnippet[] = [];

    if (includeLocalCodeInPortPrompt.value) {
      const node = findNodeById(explorer.dataset, item.nodeId);
      if (node) {
        const grouped = extractCodeRefsByPlatform(node);
        const jobs: Array<Promise<void>> = [];
        for (const refPath of grouped.ios.slice(0, 2)) {
          jobs.push(
            fetchLocalSourceFile({ codeRef: refPath, platform: 'ios', includeGitDiff: true }).then(
              (res) => {
                if (!res.ok) return;
                const lines = res.data.content.split('\n');
                liveSources.push({
                  platform: 'ios',
                  ref: res.data.resolvedRelPath,
                  excerpt: lines.slice(0, 120).join('\n'),
                  gitDiff: res.data.gitDiff,
                });
              },
            ),
          );
        }
        for (const refPath of grouped.android.slice(0, 2)) {
          jobs.push(
            fetchLocalSourceFile({
              codeRef: refPath,
              platform: 'android',
              includeGitDiff: true,
            }).then((res) => {
              if (!res.ok) return;
              const lines = res.data.content.split('\n');
              liveSources.push({
                platform: 'android',
                ref: res.data.resolvedRelPath,
                excerpt: lines.slice(0, 120).join('\n'),
                gitDiff: res.data.gitDiff,
              });
            }),
          );
        }
        await Promise.all(jobs);
      }
    }

    const prompt = buildParityPortPrompt(item, explorer.dataset, {
      direction,
      settings: freshSettings,
      liveSources,
    });
    const ok = await copyTextToClipboard(prompt);
    pushToast(
      ok
        ? `Đã copy Port Prompt (${direction === 'ios_to_android' ? 'iOS → Android' : 'Android → iOS'}${liveSources.length > 0 ? ` · kèm ${liveSources.length} file local` : ''})`
        : 'Không thể sao chép Port Prompt',
      ok ? 'success' : 'error',
    );
  } finally {
    copyingPortPrompt.value = false;
  }
};

const vbotWorkUrl = computed(() =>
  resolveVbotWorkUrl(devSettings.value, explorer.dataset.app.repoConfig, 'general'),
);

const getItemTriage = (nodeId: string): ParityTriageStatus =>
  triageMap.value[nodeId] ?? 'open';

const onChangeTriage = (nodeId: string, status: ParityTriageStatus) => {
  triageMap.value = saveParityTriageStatus(nodeId, status);
  pushToast(`Đã cập nhật trạng thái: ${PARITY_TRIAGE_LABELS[status]}`, 'info');
};

const report = computed(() => extractParityReport(explorer.dataset));

const activeBranchLabel = computed(
  () => explorer.activeBranchId.value || explorer.dataset.app.techBranch || '',
);
const baseBranchLabel = computed(
  () => props.baseBranchId || props.baseBranchDataset?.app.techBranch || 'Nam-dev',
);

const branchDelta = computed<ParityBranchDeltaSummary | null>(() => {
  if (!props.baseBranchDataset) return null;
  if (!activeBranchLabel.value || activeBranchLabel.value === baseBranchLabel.value) {
    return null;
  }
  const baseReport = extractParityReport(props.baseBranchDataset);
  return compareParityAgainstBase(report.value, baseReport, {
    baseBranchLabel: baseBranchLabel.value,
    currentBranchLabel: activeBranchLabel.value,
  });
});

watch(activeBranchLabel, () => {
  branchDeltaFilter.value = 'all';
});

const getItemBranchDelta = (nodeId: string) => branchDelta.value?.byNodeId[nodeId] ?? null;

const BRANCH_ORIGIN_RANK: Record<ParityBranchOrigin, number> = {
  added: 0,
  updated: 1,
  inherited: 2,
};

const filteredItems = computed(() => {
  const q = query.value.trim().toLowerCase();
  const deltaMap = branchDelta.value?.byNodeId ?? null;
  const list = report.value.items.filter((item) => {
    if (deltaMap && branchDeltaFilter.value !== 'all') {
      const origin = deltaMap[item.nodeId]?.status ?? 'inherited';
      if (branchDeltaFilter.value === 'branch_only' && origin === 'inherited') {
        return false;
      }
      if (branchDeltaFilter.value === 'added' && origin !== 'added') {
        return false;
      }
      if (branchDeltaFilter.value === 'updated' && origin !== 'updated') {
        return false;
      }
    }

    if (selectedVerdict.value === 'needs_attention') {
      if (
        item.assessment.verdict !== 'action_needed' &&
        item.assessment.verdict !== 'logic_diff'
      ) {
        return false;
      }
    } else if (
      selectedVerdict.value !== 'all' &&
      item.assessment.verdict !== selectedVerdict.value
    ) {
      return false;
    }

    if (
      selectedFixTarget.value !== 'all' &&
      item.assessment.fixTarget !== selectedFixTarget.value
    ) {
      return false;
    }

    if (
      selectedCategory.value !== 'all' &&
      !item.categories.includes(selectedCategory.value)
    ) {
      return false;
    }
    if (selectedBranchId.value !== 'all' && item.branchId !== selectedBranchId.value) {
      return false;
    }
    if (selectedTriage.value !== 'all' && getItemTriage(item.nodeId) !== selectedTriage.value) {
      return false;
    }
    if (!q) return true;

    const haystacks = [
      item.code,
      item.nodeLabel,
      item.nodeId,
      item.branchLabel,
      item.platformDiffNote ?? '',
      item.iosSummary ?? '',
      item.androidSummary ?? '',
      item.assessment.explanation,
      item.assessment.recommendation,
      ...item.bridgeParityNotes.map((n) => `${n.messageName} ${n.parityNote}`),
    ];
    return haystacks.some((text) => text.toLowerCase().includes(q));
  });

  if (!deltaMap) return list;
  return [...list].sort((a, b) => {
    const rankA = BRANCH_ORIGIN_RANK[deltaMap[a.nodeId]?.status ?? 'inherited'];
    const rankB = BRANCH_ORIGIN_RANK[deltaMap[b.nodeId]?.status ?? 'inherited'];
    return rankA - rankB;
  });
});

watch(
  filteredItems,
  (list) => {
    if (list.length === 0) {
      selectedNodeId.value = null;
      return;
    }
    if (!selectedNodeId.value || !list.some((i) => i.nodeId === selectedNodeId.value)) {
      selectedNodeId.value = list[0].nodeId;
    }
  },
  { immediate: true },
);

const selectedItem = computed<ParityItem | null>(() => {
  if (filteredItems.value.length === 0) return null;
  return (
    filteredItems.value.find((i) => i.nodeId === selectedNodeId.value) ??
    filteredItems.value[0]
  );
});

const resolveDefaultPromptPlatform = (item: ParityItem): Platform => {
  if (item.assessment.fixTarget === 'android') return 'android';
  if (item.assessment.fixTarget !== 'ios' && item.categories.includes('ios_only')) {
    return 'android';
  }
  return 'ios';
};

watch(
  selectedItem,
  (item) => {
    copiedPromptPlatform.value = null;
    if (item) {
      activePromptTab.value = resolveDefaultPromptPlatform(item);
    }
  },
  { immediate: true },
);

const isPromptRecommended = (platform: Platform, item: ParityItem): boolean =>
  item.assessment.fixTarget === platform || item.assessment.fixTarget === 'both';

const iosPromptText = computed(() => {
  if (!selectedItem.value) return '';
  return buildParityItemAiContextPrompt(
    selectedItem.value,
    explorer.dataset,
    'ios',
    devSettings.value,
  );
});

const androidPromptText = computed(() => {
  if (!selectedItem.value) return '';
  return buildParityItemAiContextPrompt(
    selectedItem.value,
    explorer.dataset,
    'android',
    devSettings.value,
  );
});

const activePromptText = computed(() =>
  activePromptTab.value === 'ios' ? iosPromptText.value : androidPromptText.value,
);

const handleCopyPlatformPrompt = async (item: ParityItem, platform: Platform) => {
  const freshSettings = loadDevWorkspaceSettings();
  devSettings.value = freshSettings;
  const prompt = buildParityItemAiContextPrompt(item, explorer.dataset, platform, freshSettings);
  const ok = await copyTextToClipboard(prompt);
  if (!ok) {
    pushToast('Không thể sao chép AI Prompt vào clipboard', 'error');
    return;
  }
  copiedPromptPlatform.value = platform;
  activePromptTab.value = platform;
  pushToast(
    platform === 'ios'
      ? 'Đã copy AI Prompt sửa lỗi cho iOS (Swift)'
      : 'Đã copy AI Prompt sửa lỗi cho Android (Kotlin/Java)',
    'success',
  );
  if (promptCopyTimer) clearTimeout(promptCopyTimer);
  promptCopyTimer = setTimeout(() => {
    copiedPromptPlatform.value = null;
  }, 1800);
};

const selectPromptTab = (platform: Platform) => {
  activePromptTab.value = platform;
  promptPreviewOpen.value = true;
};

const handleCopyParityCode = async (code: string) => {
  const ok = await copyTextToClipboard(code);
  if (!ok) {
    pushToast('Không thể sao chép mã chênh lệch', 'error');
    return;
  }
  copiedCode.value = code;
  pushToast(`Đã copy mã chênh lệch ${code}`, 'success');
  if (codeCopyTimer) clearTimeout(codeCopyTimer);
  codeCopyTimer = setTimeout(() => {
    copiedCode.value = null;
  }, 1800);
};

const close = () => {
  emit('update:open', false);
};

const onWindowKeyDown = (event: KeyboardEvent) => {
  if (!props.open || event.key !== 'Escape') return;
  const activeTag = document.activeElement?.tagName;
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
    (document.activeElement as HTMLElement).blur();
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  close();
};

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      devSettings.value = loadDevWorkspaceSettings();
      window.removeEventListener('keydown', onWindowKeyDown);
      window.addEventListener('keydown', onWindowKeyDown);
      await nextTick();
      filterBarRef.value?.focusSearch();
    } else {
      window.removeEventListener('keydown', onWindowKeyDown);
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onWindowKeyDown);
  if (copyResetTimer) {
    clearTimeout(copyResetTimer);
  }
  if (promptCopyTimer) {
    clearTimeout(promptCopyTimer);
  }
  if (codeCopyTimer) {
    clearTimeout(codeCopyTimer);
  }
});

const handleJump = (item: ParityItem) => {
  explorer.setAudienceMode('tech');
  explorer.setPlatformMode('compare');
  explorer.jumpToNode(item.nodeId);
  close();
};

const buildFullParityMarkdown = (): string => {
  const base = exportParityReportToMarkdown(report.value, explorer.dataset.app);
  const tracked = report.value.items.filter((i) => getItemTriage(i.nodeId) !== 'open');
  if (tracked.length === 0) return base;
  const extra = [
    '',
    '## Trạng thái theo dõi xử lý (Local Triage)',
    '',
    ...tracked.map(
      (i) =>
        `- **[${i.code}] ${i.nodeLabel}** (\`${i.nodeId}\`): ${PARITY_TRIAGE_LABELS[getItemTriage(i.nodeId)]}`,
    ),
    '',
  ];
  return `${base.trimEnd()}\n${extra.join('\n')}`;
};

const handleCopyParityTask = async (item: ParityItem) => {
  const origin =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}#/?mode=tech&platform=compare&node=${encodeURIComponent(item.nodeId)}`
      : undefined;
  const md = buildParityTaskMarkdown(item, {
    pageUrl: origin,
    appName: explorer.dataset.app.name,
    techBranch: explorer.dataset.app.techBranch,
    triageStatus: getItemTriage(item.nodeId),
  });
  const ok = await copyTextToClipboard(md);
  pushToast(
    ok ? 'Đã sao chép mẫu Task VBot Work cho điểm lệch này' : 'Không thể sao chép vào clipboard',
    ok ? 'success' : 'error',
  );
};

const handleCopyMarkdown = async () => {
  const md = buildFullParityMarkdown();
  const ok = await copyTextToClipboard(md);
  if (ok) {
    copiedMd.value = true;
    pushToast('Đã sao chép báo cáo chênh lệch Markdown', 'success');
    if (copyResetTimer) clearTimeout(copyResetTimer);
    copyResetTimer = setTimeout(() => {
      copiedMd.value = false;
    }, 2000);
  }
};

const handleDownloadMarkdown = () => {
  const md = buildFullParityMarkdown();
  const base = slugifyFilename(`${explorer.dataset.app.name}-parity-ios-android`);
  downloadTextFile(`${base}.md`, md);
  pushToast('Đã tải báo cáo chênh lệch (.md)', 'success');
};

const existingTaskForSelected = computed<CreatedVbotWorkTask | null>(() => {
  if (!selectedItem.value) return null;
  return createdTasksMap.value[`parity:${selectedItem.value.nodeId}`] ?? null;
});

const handleOpenCreateParityTask = (item: ParityItem) => {
  const origin =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}#/?mode=tech&platform=compare&node=${encodeURIComponent(item.nodeId)}`
      : undefined;
  activeTaskDraft.value = buildParityTaskDraft(item, {
    pageUrl: origin,
    appName: explorer.dataset.app.name,
    techBranch: explorer.dataset.app.techBranch,
    triageStatus: getItemTriage(item.nodeId),
    fallbackUrl: vbotWorkUrl.value,
  });
  createTaskOpen.value = true;
};

const handleParityTaskCreated = (payload: { itemKey: string; task: CreatedVbotWorkTask }) => {
  createdTasksMap.value = loadCreatedVbotWorkTasks();
  if (payload.itemKey.startsWith('parity:')) {
    const nodeId = payload.itemKey.slice('parity:'.length);
    if (getItemTriage(nodeId) === 'open') {
      triageMap.value = saveParityTriageStatus(nodeId, 'in_progress');
      pushToast(`Đã chuyển trạng thái "${nodeId}" sang Đang đồng bộ`, 'info');
    }
  }
};
</script>

<template>
  <div
    v-if="props.open"
    role="region"
    aria-label="Phân tích chênh lệch iOS và Android"
    class="flex h-full w-full min-h-0 flex-col overflow-hidden bg-slate-50 dark:bg-[#090d16]"
  >
    <!-- Top Workspace Header -->
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-[#0b1120]">
      <div class="flex items-center gap-3">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          @click="close"
        >
          <ArrowLeft class="h-3.5 w-3.5" />
          Quay lại sơ đồ
        </button>

        <span class="hidden h-8 w-8 items-center justify-center rounded-xl bg-amber-100 text-amber-800 sm:flex dark:bg-amber-500/15 dark:text-amber-300">
          <Scale class="h-4 w-4" />
        </span>

        <div>
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="text-sm font-bold text-slate-900 sm:text-base dark:text-slate-100">
              Phân tích chênh lệch iOS ↔ Android
            </h1>
            <span class="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-xs font-bold text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
              {{ report.total }} mục
            </span>
            <span
              v-if="branchDelta && branchDelta.changedTotal > 0"
              class="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300"
            >
              <GitBranch class="h-3 w-3" />
              {{ activeBranchLabel }} · +{{ branchDelta.addedCount }} mới · {{ branchDelta.updatedCount }} cập nhật so với {{ branchDelta.baseBranchLabel }}
            </span>
          </div>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            Phân biệt rõ điểm lệch cần sửa / khác kết quả với điểm chỉ khác đặc thù hệ điều hành (Swift vs Kotlin — không cần sửa).
          </p>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          @click="handleCopyMarkdown"
        >
          <Check v-if="copiedMd" class="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <Copy v-else class="h-3.5 w-3.5" />
          {{ copiedMd ? 'Đã copy MD' : 'Copy Markdown' }}
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25"
          @click="handleDownloadMarkdown"
        >
          <Download class="h-3.5 w-3.5" />
          Tải .md
        </button>
      </div>
    </div>

    <!-- Verdict Cards + Filters -->
    <ParityFilterBar
      ref="filterBarRef"
      :report="report"
      :branch-delta="branchDelta"
      :active-branch-label="activeBranchLabel"
      v-model:selected-verdict="selectedVerdict"
      v-model:branch-delta-filter="branchDeltaFilter"
      v-model:selected-fix-target="selectedFixTarget"
      v-model:selected-category="selectedCategory"
      v-model:selected-branch-id="selectedBranchId"
      v-model:selected-triage="selectedTriage"
      v-model:query="query"
    />

    <!-- Master-Detail 2-Column Body -->
    <div class="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
      <!-- Left Master List -->
      <aside class="flex max-h-[38vh] shrink-0 flex-col border-b border-slate-200 bg-white lg:max-h-none lg:w-[400px] lg:border-r lg:border-b-0 xl:w-[440px] dark:border-slate-800 dark:bg-[#0b1120]">
        <div class="flex items-center justify-between border-b border-slate-100 px-4 py-2 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span>Danh sách mục chênh lệch</span>
          <span class="font-mono">Hiển thị {{ filteredItems.length }} / {{ report.total }}</span>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto p-2.5">
          <p
            v-if="filteredItems.length === 0"
            class="py-12 text-center text-xs text-slate-500 dark:text-slate-400"
          >
            Không có mục chênh lệch nào khớp bộ lọc hiện tại.
          </p>

          <ul v-else class="space-y-1.5">
            <ParityTableRow
              v-for="item in filteredItems"
              :key="item.nodeId"
              :item="item"
              :selected="selectedItem?.nodeId === item.nodeId"
              :branch-delta-status="getItemBranchDelta(item.nodeId)?.status"
              :active-branch-label="activeBranchLabel"
              :base-branch-label="branchDelta?.baseBranchLabel"
              :triage-status="getItemTriage(item.nodeId)"
              @select="selectedNodeId = $event"
            />
          </ul>
        </div>
      </aside>

      <!-- Right Detail Pane -->
      <main class="min-w-0 flex-1 overflow-y-auto p-5 lg:p-6">
        <div
          v-if="!selectedItem"
          class="flex h-full items-center justify-center text-xs text-slate-500 dark:text-slate-400"
        >
          Chọn một mục ở danh sách bên trái hoặc điều chỉnh bộ lọc để xem phân tích chi tiết.
        </div>

        <div v-else class="w-full space-y-4">
          <!-- Detail Header + Actions -->
          <div class="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#0d1424]">
            <div class="min-w-0 flex-1 space-y-1.5">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {{ KIND_LABELS[selectedItem.nodeKind] }}
                </span>
                <span
                  v-for="cat in selectedItem.categories"
                  :key="cat"
                  class="rounded border px-2 py-0.5 text-[11px] font-bold"
                  :class="CATEGORY_META[cat].cls"
                >
                  {{ CATEGORY_META[cat].label }}
                </span>
                <span
                  v-if="getItemBranchDelta(selectedItem.nodeId)?.status === 'added'"
                  class="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-200"
                >
                  <GitBranch class="h-3 w-3" />
                  Mới trên {{ activeBranchLabel }}
                </span>
                <span
                  v-else-if="getItemBranchDelta(selectedItem.nodeId)?.status === 'updated'"
                  class="inline-flex items-center gap-1 rounded border border-violet-300 bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-800 dark:border-violet-500/40 dark:bg-violet-500/20 dark:text-violet-200"
                >
                  <GitBranch class="h-3 w-3" />
                  Cập nhật so với {{ branchDelta?.baseBranchLabel }}
                </span>
                <button
                  type="button"
                  class="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-extrabold text-slate-900 transition hover:border-indigo-400 hover:bg-indigo-50 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-200 dark:hover:bg-cyan-500/25"
                  :title="`Click để copy mã ${selectedItem.code}`"
                  @click="handleCopyParityCode(selectedItem.code)"
                >
                  <span>{{ selectedItem.code }}</span>
                  <Check v-if="copiedCode === selectedItem.code" class="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                  <Copy v-else class="h-3 w-3 opacity-70" />
                </button>
                <span class="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                  #{{ selectedItem.nodeId }}
                </span>
              </div>

              <h2 class="text-lg font-bold text-slate-900 dark:text-slate-100">
                {{ selectedItem.nodeLabel }}
              </h2>

              <p class="text-xs text-slate-500 dark:text-slate-400">
                {{ selectedItem.breadcrumb.join(' › ') }}
              </p>

              <div
                v-if="
                  getItemBranchDelta(selectedItem.nodeId)?.status === 'updated' &&
                  ((getItemBranchDelta(selectedItem.nodeId)?.previousVerdict &&
                    getItemBranchDelta(selectedItem.nodeId)?.previousVerdict !==
                      selectedItem.assessment.verdict) ||
                    (getItemBranchDelta(selectedItem.nodeId)?.previousFixTarget &&
                      getItemBranchDelta(selectedItem.nodeId)?.previousFixTarget !==
                        selectedItem.assessment.fixTarget))
                "
                class="inline-flex flex-wrap items-center gap-2 rounded-lg border border-violet-200 bg-violet-50/80 px-2.5 py-1 text-[11px] font-medium text-violet-900 dark:border-violet-500/35 dark:bg-violet-500/12 dark:text-violet-200"
              >
                <span class="font-bold">Thay đổi từ {{ branchDelta?.baseBranchLabel }}:</span>
                <span
                  v-if="
                    getItemBranchDelta(selectedItem.nodeId)?.previousVerdict &&
                    getItemBranchDelta(selectedItem.nodeId)?.previousVerdict !==
                      selectedItem.assessment.verdict
                  "
                >
                  Đánh giá:
                  {{ VERDICT_STYLES[getItemBranchDelta(selectedItem.nodeId)!.previousVerdict!].shortLabel }}
                  →
                  <strong>{{ VERDICT_STYLES[selectedItem.assessment.verdict].shortLabel }}</strong>
                </span>
                <span
                  v-if="
                    getItemBranchDelta(selectedItem.nodeId)?.previousFixTarget &&
                    getItemBranchDelta(selectedItem.nodeId)?.previousFixTarget !==
                      selectedItem.assessment.fixTarget
                  "
                >
                  Bên sửa:
                  {{ FIX_TARGET_STYLES[getItemBranchDelta(selectedItem.nodeId)!.previousFixTarget!].shortLabel }}
                  →
                  <strong>{{ FIX_TARGET_STYLES[selectedItem.assessment.fixTarget].shortLabel }}</strong>
                </span>
              </div>
            </div>

            <div class="flex shrink-0 flex-wrap items-center gap-2">
              <select
                :value="getItemTriage(selectedItem.nodeId)"
                aria-label="Trạng thái xử lý chênh lệch"
                class="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:border-indigo-400 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                @change="
                  onChangeTriage(
                    selectedItem.nodeId,
                    ($event.target as HTMLSelectElement).value as ParityTriageStatus,
                  )
                "
              >
                <option
                  v-for="(label, key) in PARITY_TRIAGE_LABELS"
                  :key="key"
                  :value="key"
                >
                  {{ label }}
                </option>
              </select>

              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition"
                :class="
                  isPromptRecommended('ios', selectedItem)
                    ? 'border-indigo-400 bg-indigo-600 text-white shadow-2xs hover:bg-indigo-500 dark:border-indigo-400/60 dark:bg-indigo-500 dark:text-white dark:hover:bg-indigo-400'
                    : 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25'
                "
                title="Sao chép AI Prompt sửa/đối soát riêng cho iOS (VBot-iOS · Swift)"
                @click="handleCopyPlatformPrompt(selectedItem, 'ios')"
              >
                <Check v-if="copiedPromptPlatform === 'ios'" class="h-3.5 w-3.5" />
                <Sparkles v-else class="h-3.5 w-3.5" />
                {{ copiedPromptPlatform === 'ios' ? 'Đã copy iOS' : 'Prompt iOS' }}
              </button>

              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition"
                :class="
                  isPromptRecommended('android', selectedItem)
                    ? 'border-emerald-500 bg-emerald-600 text-white shadow-2xs hover:bg-emerald-500 dark:border-emerald-400/60 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25'
                "
                title="Sao chép AI Prompt sửa/đối soát riêng cho Android (VBot-Android · Kotlin/Java)"
                @click="handleCopyPlatformPrompt(selectedItem, 'android')"
              >
                <Check v-if="copiedPromptPlatform === 'android'" class="h-3.5 w-3.5" />
                <Sparkles v-else class="h-3.5 w-3.5" />
                {{ copiedPromptPlatform === 'android' ? 'Đã copy Android' : 'Prompt Android' }}
              </button>

              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                title="Copy mẫu Task VBot Work (đã kèm phân tích & khuyến nghị)"
                @click="handleCopyParityTask(selectedItem)"
              >
                <ClipboardList class="h-3.5 w-3.5" />
                Copy Task
              </button>

              <a
                v-if="existingTaskForSelected"
                :href="existingTaskForSelected.url"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 font-mono text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300"
                :title="`Mở Task đã tạo: ${existingTaskForSelected.key}`"
              >
                {{ existingTaskForSelected.key }}
                <ExternalLink class="h-3 w-3" />
              </a>

              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg border border-cyan-300 bg-cyan-50 px-2.5 py-1.5 text-xs font-semibold text-cyan-800 transition hover:bg-cyan-100 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-200 dark:hover:bg-cyan-500/25"
                title="Tạo Task trực tiếp lên VBot Work (mặc định dự án vbot-mobile, Hoài Nam)"
                @click="handleOpenCreateParityTask(selectedItem)"
              >
                <Send class="h-3.5 w-3.5" />
                Tạo Task VBot Work
              </button>

              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                title="Đối chiếu trực tiếp mã nguồn Swift ↔ Kotlin từ repo local"
                @click="handleOpenSourcePeekForItem(selectedItem)"
              >
                <Code2 class="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
                Soi Code
              </button>

              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-500 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
                @click="handleJump(selectedItem)"
              >
                Xem trên sơ đồ
                <ExternalLink class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <!-- Assessment Verdict & Explanation Card -->
          <section
            class="space-y-3.5 rounded-2xl border p-4 shadow-2xs"
            :class="VERDICT_STYLES[selectedItem.assessment.verdict].bannerCls"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 text-xs font-bold tracking-wide uppercase">
                <Sparkles class="h-4 w-4" />
                <span>Đánh giá bản chất chênh lệch &amp; Có cần sửa không?</span>
              </div>
              <span
                class="rounded-full border px-2.5 py-0.5 text-xs font-bold"
                :class="VERDICT_STYLES[selectedItem.assessment.verdict].badgeCls"
              >
                {{ PARITY_VERDICT_LABELS[selectedItem.assessment.verdict] }}
              </span>
            </div>

            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
              <div class="flex items-center justify-between rounded-xl border border-black/10 bg-white/80 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-950/60">
                <span class="font-medium text-slate-600 dark:text-slate-300">Logic nghiệp vụ</span>
                <span
                  class="inline-flex items-center gap-1 font-bold"
                  :class="
                    selectedItem.assessment.sameLogic
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-amber-700 dark:text-amber-300'
                  "
                >
                  <CheckCircle2 v-if="selectedItem.assessment.sameLogic" class="h-3.5 w-3.5" />
                  <AlertCircle v-else class="h-3.5 w-3.5" />
                  {{ selectedItem.assessment.sameLogic ? 'Giống nhau' : 'Khác nhau' }}
                </span>
              </div>

              <div class="flex items-center justify-between rounded-xl border border-black/10 bg-white/80 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-950/60">
                <span class="font-medium text-slate-600 dark:text-slate-300">Kết quả đầu ra</span>
                <span
                  class="inline-flex items-center gap-1 font-bold"
                  :class="
                    selectedItem.assessment.sameOutcome
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-rose-700 dark:text-rose-300'
                  "
                >
                  <CheckCircle2 v-if="selectedItem.assessment.sameOutcome" class="h-3.5 w-3.5" />
                  <AlertCircle v-else class="h-3.5 w-3.5" />
                  {{ selectedItem.assessment.sameOutcome ? 'Giống nhau' : 'Khác nhau' }}
                </span>
              </div>

              <div class="flex items-center justify-between rounded-xl border border-black/10 bg-white/80 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-950/60">
                <span class="font-medium text-slate-600 dark:text-slate-300">Có cần sửa không?</span>
                <span
                  class="rounded border px-2 py-0.5 text-[11px] font-bold"
                  :class="NEEDS_FIX_CLS[selectedItem.assessment.needsFix]"
                >
                  {{ PARITY_NEEDS_FIX_LABELS[selectedItem.assessment.needsFix] }}
                </span>
              </div>

              <div class="flex items-center justify-between rounded-xl border border-black/10 bg-white/80 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-950/60">
                <span class="font-medium text-slate-600 dark:text-slate-300">Bên cần sửa</span>
                <span
                  class="rounded border px-2 py-0.5 text-[11px] font-bold"
                  :class="FIX_TARGET_STYLES[selectedItem.assessment.fixTarget].cls"
                >
                  {{ PARITY_FIX_TARGET_LABELS[selectedItem.assessment.fixTarget] }}
                </span>
              </div>
            </div>

            <div class="grid grid-cols-1 gap-3 rounded-xl border border-black/10 bg-white/85 p-3.5 text-xs leading-relaxed text-slate-800 xl:grid-cols-2 dark:border-white/10 dark:bg-slate-950/65 dark:text-slate-200">
              <div>
                <div class="font-bold text-slate-900 dark:text-white">Giải thích chi tiết</div>
                <p class="mt-0.5">{{ selectedItem.assessment.explanation }}</p>
              </div>
              <div class="border-t border-slate-200/80 pt-2.5 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-3.5 dark:border-slate-800">
                <div class="font-bold text-slate-900 dark:text-white">Khuyến nghị xử lý</div>
                <p class="mt-0.5">{{ selectedItem.assessment.recommendation }}</p>
              </div>
            </div>
          </section>

          <!-- Original Tech Diff Note -->
          <section
            v-if="selectedItem.platformDiffNote"
            class="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-700 shadow-2xs dark:border-slate-800 dark:bg-[#0d1424] dark:text-slate-300"
          >
            <div class="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              <Info class="h-3.5 w-3.5" />
              Ghi chú kỹ thuật đối soát
            </div>
            <p>{{ selectedItem.platformDiffNote }}</p>
          </section>

          <!-- Bridge Parity Notes -->
          <section
            v-if="selectedItem.bridgeParityNotes.length > 0"
            class="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50/45 p-4 dark:border-indigo-500/30 dark:bg-indigo-500/8"
          >
            <h3 class="text-xs font-bold tracking-wide text-indigo-900 uppercase dark:text-indigo-300">
              Chi tiết khác biệt Mini App Bridge ({{ selectedItem.bridgeParityNotes.length }})
            </h3>
            <div
              v-for="note in selectedItem.bridgeParityNotes"
              :key="note.messageName"
              class="rounded-xl border border-indigo-200/80 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-slate-800 dark:border-indigo-500/25 dark:bg-slate-900/80 dark:text-slate-200"
            >
              <span class="font-mono font-bold text-indigo-700 dark:text-cyan-300">{{ note.messageName }}:</span>
              {{ note.parityNote }}
            </div>
          </section>

          <!-- Side-by-side iOS vs Android -->
          <section
            v-if="selectedItem.iosSummary || selectedItem.androidSummary"
            class="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#0d1424]"
          >
            <h3 class="text-xs font-bold tracking-wide text-slate-600 uppercase dark:text-slate-400">
              Đối chiếu cách cài đặt iOS ↔ Android
            </h3>
            <div class="grid gap-3 md:grid-cols-2">
              <div class="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs leading-relaxed text-slate-700 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-300">
                <div class="mb-1 text-[11px] font-bold tracking-wide text-slate-800 uppercase dark:text-indigo-300">
                  iOS (Swift)
                </div>
                <p v-if="selectedItem.iosSummary">{{ selectedItem.iosSummary }}</p>
                <p v-else class="italic text-slate-400 dark:text-slate-500">
                  Không áp dụng trên iOS (chỉ Android)
                </p>
              </div>

              <div class="rounded-xl border border-emerald-200 bg-emerald-50/45 p-3.5 text-xs leading-relaxed text-slate-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-slate-300">
                <div class="mb-1 text-[11px] font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">
                  Android (Kotlin / Java)
                </div>
                <p v-if="selectedItem.androidSummary">{{ selectedItem.androidSummary }}</p>
                <p v-else class="italic text-slate-400 dark:text-slate-500">
                  Không áp dụng trên Android (chỉ iOS)
                </p>
              </div>
            </div>
          </section>

          <!-- Collapsible 2-tab Platform AI Prompt Preview -->
          <section class="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#0d1424]">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-700 uppercase dark:text-slate-200">
                <Sparkles class="h-3.5 w-3.5 text-indigo-600 dark:text-cyan-400" />
                <span>AI Prompt sửa lỗi theo nền tảng</span>
              </div>

              <div class="flex flex-wrap items-center gap-1.5">
                <div class="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
                  <button
                    type="button"
                    class="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition"
                    :class="
                      activePromptTab === 'ios'
                        ? 'bg-white text-indigo-700 shadow-2xs dark:bg-slate-800 dark:text-indigo-200'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    "
                    @click="selectPromptTab('ios')"
                  >
                    <span>iOS (Swift)</span>
                    <span
                      v-if="isPromptRecommended('ios', selectedItem)"
                      class="rounded bg-indigo-100 px-1 py-0.2 text-[9.5px] font-bold text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200"
                    >
                      Ưu tiên
                    </span>
                  </button>
                  <button
                    type="button"
                    class="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition"
                    :class="
                      activePromptTab === 'android'
                        ? 'bg-white text-emerald-700 shadow-2xs dark:bg-slate-800 dark:text-emerald-200'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    "
                    @click="selectPromptTab('android')"
                  >
                    <span>Android (Kotlin / Java)</span>
                    <span
                      v-if="isPromptRecommended('android', selectedItem)"
                      class="rounded bg-emerald-100 px-1 py-0.2 text-[9.5px] font-bold text-emerald-700 dark:bg-emerald-500/25 dark:text-emerald-200"
                    >
                      Ưu tiên
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  @click="handleCopyPlatformPrompt(selectedItem, activePromptTab)"
                >
                  <Check v-if="copiedPromptPlatform === activePromptTab" class="h-3 w-3 text-emerald-500" />
                  <Copy v-else class="h-3 w-3" />
                  {{
                    copiedPromptPlatform === activePromptTab
                      ? activePromptTab === 'ios'
                        ? 'Đã copy iOS'
                        : 'Đã copy Android'
                      : activePromptTab === 'ios'
                        ? 'Copy Prompt iOS'
                        : 'Copy Prompt Android'
                  }}
                </button>

                <button
                  type="button"
                  :disabled="copyingPortPrompt"
                  class="inline-flex items-center gap-1 rounded-lg border border-cyan-300 bg-cyan-50 px-2.5 py-1 text-[11px] font-semibold text-cyan-800 transition hover:bg-cyan-100 disabled:opacity-60 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-200"
                  title="Tạo Prompt port logic từ iOS sang Android"
                  @click="handleCopyPortPrompt(selectedItem, 'ios_to_android')"
                >
                  <ArrowLeftRight class="h-3 w-3" />
                  Port iOS → Android
                </button>
                <button
                  type="button"
                  :disabled="copyingPortPrompt"
                  class="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
                  title="Tạo Prompt port logic từ Android sang iOS"
                  @click="handleCopyPortPrompt(selectedItem, 'android_to_ios')"
                >
                  <ArrowLeftRight class="h-3 w-3" />
                  Port Android → iOS
                </button>
                <label class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  <input v-model="includeLocalCodeInPortPrompt" type="checkbox" class="rounded" />
                  <span>Kèm code/diff local</span>
                </label>

                <button
                  type="button"
                  class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800"
                  @click="promptPreviewOpen = !promptPreviewOpen"
                >
                  <ChevronUp v-if="promptPreviewOpen" class="h-3.5 w-3.5" />
                  <ChevronDown v-else class="h-3.5 w-3.5" />
                  {{ promptPreviewOpen ? 'Thu gọn' : 'Xem trước' }}
                </button>
              </div>
            </div>

            <pre
              v-if="promptPreviewOpen"
              class="max-h-96 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-words text-slate-800 dark:border-slate-800 dark:bg-slate-950/80 dark:text-slate-200"
            >{{ activePromptText }}</pre>
          </section>
        </div>
      </main>
    </div>

    <CreateVbotWorkTaskModal
      v-model:open="createTaskOpen"
      :draft="activeTaskDraft"
      :fallback-url="vbotWorkUrl"
      @created="handleParityTaskCreated"
    />
  </div>
</template>

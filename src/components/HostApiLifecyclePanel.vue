<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  GitCompare,
  List,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Wrench,
  X,
} from 'lucide-vue-next';
import { useToast } from '../composables/useToast';
import {
  copyTextToClipboard,
  downloadTextFile,
  slugifyFilename,
} from '../core/downloadHelper';
import {
  buildDeadScreensAiCleanupPrompt,
  applyBulkHostApiTriage,
  buildBulkHostApiCleanupTaskDraft,
  buildHostApiAiCleanupPrompt,
  buildHostApiCleanupTaskDraft,
  compareHostApiBranches,
  computeHostApiStats,
  exportHostApiBranchDiffMarkdown,
  exportHostApiCsv,
  exportHostApiDiffMarkdown,
  exportHostApiMarkdown,
  filterHostApiEntries,
  groupHostApiEntriesByFile,
  hasUnreachableActiveChain,
  HOST_API_CLEANUP_LABELS,
  HOST_API_DEAD_SCREEN_KIND_LABELS,
  HOST_API_DOMAIN_LABELS,
  HOST_API_SAFETY_LABELS,
  HOST_API_STATUS_LABELS,
  isHostApiDoneTaskStale,
  resolveHostApiDeleteSafety,
  resolveHostApiLifecycleStatus,
  resolveHostApiTaskRef,
  type HostApiBranchDiffReport,
  type HostApiCleanupDiffReport,
  type HostApiDeleteSafetyTier,
  type HostApiLiveTaskStatus,
  type HostApiParityFilter,
  type HostApiPlatformStatusFilter,
} from '../core/hostApiEngine';
import type { SourcePeekLaunchContext } from '../core/sourcePeekClient';
import {
  loadCreatedVbotWorkTasks,
  syncVbotWorkTasksApi,
  type CreatedVbotWorkTask,
} from '../core/vbotWorkClient';
import type { VbotWorkTaskDraft } from '../core/vbotWorkTemplates';
import { buildIdeFileUrl, loadDevWorkspaceSettings } from '../core/workspaceSettings';
import {
  isSafeHttpUrl,
  type HostApiCleanupStage,
  type HostApiDeadScreenKind,
  type HostApiDomain,
  type HostApiEntry,
  type HostApiLifecycleStatus,
  type HostApiRegistryFile,
  type HostApiTriage,
} from '../data/hostApiSchema';
import type { FlowBranchInfo } from '../data/schema';

const props = defineProps<{
  availableBranches?: FlowBranchInfo[];
  registry: HostApiRegistryFile | null;
  activeBranchId: string;
  hasDraft: boolean;
  hasUnsavedScan: boolean;
  canUndo: boolean;
  saving: boolean;
  scanning: boolean;
  localDevWritable: boolean;
  canScan: boolean;
  canSave: boolean;
  vbotWorkFallbackUrl?: string;
  reappearedIds: string[];
  massVanishWarning: string | null;
  cleanupDiff?: HostApiCleanupDiffReport | null;
  diffing?: boolean;
}>();

const emit = defineEmits<{
  updateRegistry: [registry: HostApiRegistryFile];
  undoDraft: [];
  discardDraft: [];
  saveLocal: [];
  scan: [params: { mode: 'git_ref' | 'working_tree'; iosRef?: string; androidRef?: string }];
  diffWorkingTree: [];
  clearCleanupDiff: [];
  createTaskDraft: [draft: VbotWorkTaskDraft];
  openSourcePeek: [context: SourcePeekLaunchContext];
  jumpToNode: [nodeId: string];
}>();

const { pushToast } = useToast();

const query = ref('');
const statusFilter = ref<'all' | HostApiLifecycleStatus>('all');
const domainFilter = ref<'all' | HostApiDomain>('all');
const parityFilter = ref<HostApiParityFilter>('all');
const platformStatusFilter = ref<HostApiPlatformStatusFilter>('all');
const cleanupFilter = ref<'all' | HostApiCleanupStage>('all');
const safetyFilter = ref<'all' | HostApiDeleteSafetyTier>('all');
const reachabilityFilter = ref<'all' | 'unreachable_chain'>('all');
const viewMode = ref<'flat' | 'file' | 'dead-screens'>('flat');
const selectedIds = ref<Set<string>>(new Set());
const collapsedFiles = ref<Set<string>>(new Set());
const deadScreenPlatform = ref<'all' | 'ios' | 'android'>('all');
const deadScreenKind = ref<'all' | HostApiDeadScreenKind>('all');
const selectedDeadFiles = ref<Set<string>>(new Set());
const compareBranchId = ref('');
const comparingBranch = ref(false);
const branchDiffReport = ref<HostApiBranchDiffReport | null>(null);
const branchDiffExpanded = ref(false);
const branchDiffTab = ref<'drift' | 'onlyBase' | 'onlyTarget'>('drift');
const copiedBranchDiffMd = ref(false);
const createdVbotTasks = ref<Record<string, CreatedVbotWorkTask>>(loadCreatedVbotWorkTasks());
const liveTaskById = ref<Record<string, HostApiLiveTaskStatus>>({});
const syncingVbm = ref(false);
let compareBranchSeq = 0;
const scanMode = ref<'git_ref' | 'working_tree'>('git_ref');
const selectedId = ref<string | null>(null);
const copiedMd = ref(false);
const copiedDiffMd = ref(false);
const diffExpanded = ref(false);
const diffTab = ref<'removed' | 'cleaned' | 'added' | 'changed'>('cleaned');
const confirmMassVanish = ref(false);

// Triage draft form fields
const editOverride = ref<'auto' | 'keep_exception' | 'removed'>('auto');
const editStage = ref<HostApiCleanupStage>('none');
const editReason = ref('');
const editNotes = ref('');
const editOwner = ref('');
const editRelease = ref('');
const editTaskUrl = ref('');
const editVerifiedAt = ref('');
const triageError = ref<string | null>(null);

const entries = computed(() => props.registry?.entries ?? []);
const stats = computed(() => computeHostApiStats(entries.value));
const reappearedSet = computed(() => new Set(props.reappearedIds));

const filteredEntries = computed(() =>
  filterHostApiEntries(entries.value, {
    query: query.value,
    status: statusFilter.value,
    domain: domainFilter.value,
    parity: parityFilter.value,
    platformStatus: platformStatusFilter.value,
    cleanupStage: cleanupFilter.value,
    safety: safetyFilter.value,
    reachability: reachabilityFilter.value,
  }),
);

const fileGroups = computed(() => groupHostApiEntriesByFile(filteredEntries.value));

const selectedEntries = computed(() =>
  entries.value.filter((e) => selectedIds.value.has(e.id)),
);

const selectedEntry = computed<HostApiEntry | null>(() => {
  if (!selectedId.value) return null;
  return entries.value.find((e) => e.id === selectedId.value) ?? null;
});

watch(
  selectedEntry,
  (entry) => {
    triageError.value = null;
    if (!entry) return;
    editOverride.value = entry.triage?.overrideStatus ?? 'auto';
    editStage.value = entry.triage?.cleanupStage ?? 'none';
    editReason.value = entry.triage?.reason ?? '';
    editNotes.value = entry.triage?.notes ?? '';
    editOwner.value = entry.triage?.owner ?? '';
    editRelease.value = entry.triage?.targetRelease ?? '';
    editTaskUrl.value = entry.triage?.vbotWorkTaskUrl ?? '';
    editVerifiedAt.value = entry.triage?.verifiedAt ?? '';
  },
  { immediate: true },
);

const resetFilters = () => {
  query.value = '';
  statusFilter.value = 'all';
  domainFilter.value = 'all';
  parityFilter.value = 'all';
  platformStatusFilter.value = 'all';
  cleanupFilter.value = 'all';
  safetyFilter.value = 'all';
  reachabilityFilter.value = 'all';
};

const toggleUnreachableFilter = () => {
  if (reachabilityFilter.value === 'unreachable_chain') {
    reachabilityFilter.value = 'all';
    return;
  }
  statusFilter.value = 'all';
  platformStatusFilter.value = 'all';
  safetyFilter.value = 'all';
  reachabilityFilter.value = 'unreachable_chain';
};

watch(
  () => props.cleanupDiff,
  (diff) => {
    if (!diff) {
      diffExpanded.value = false;
      return;
    }
    if (diff.removedActive.length > 0) {
      diffExpanded.value = true;
      diffTab.value = 'removed';
    } else if (diff.cleanedDead.length > 0) {
      diffTab.value = 'cleaned';
    } else if (diff.added.length > 0) {
      diffTab.value = 'added';
    } else {
      diffTab.value = 'changed';
    }
  },
  { immediate: true },
);

const copyDiffMarkdown = async () => {
  if (!props.cleanupDiff) return;
  const ok = await copyTextToClipboard(exportHostApiDiffMarkdown(props.cleanupDiff));
  if (ok) {
    copiedDiffMd.value = true;
    pushToast('Đã copy báo cáo diff working tree (.md)', 'success');
    setTimeout(() => {
      copiedDiffMd.value = false;
    }, 1500);
  }
};

const selectEntryIfExists = (id: string) => {
  if (entries.value.some((e) => e.id === id)) {
    selectedId.value = id;
  } else {
    pushToast(`Endpoint ${id} không còn trong danh sách hiện tại`, 'info');
  }
};

// #1 Dead Screens Explorer helpers
const deadScreens = computed(() => props.registry?.deadScreens ?? []);
const filteredDeadScreens = computed(() =>
  deadScreens.value.filter((s) => {
    if (deadScreenPlatform.value !== 'all' && s.platform !== deadScreenPlatform.value) return false;
    if (deadScreenKind.value !== 'all' && s.kind !== deadScreenKind.value) return false;
    const q = query.value.trim().toLowerCase();
    if (!q) return true;
    return [s.file, s.primaryType, s.kind, ...s.apiIds].join(' ').toLowerCase().includes(q);
  }),
);
const deadScreenStats = computed(() => {
  const totalLines = filteredDeadScreens.value.reduce((sum, s) => sum + s.lineCount, 0);
  const totalApis = new Set(filteredDeadScreens.value.flatMap((s) => s.apiIds)).size;
  return { count: filteredDeadScreens.value.length, totalLines, totalApis };
});
const toggleSelectDeadScreen = (fileKey: string) => {
  const next = new Set(selectedDeadFiles.value);
  if (next.has(fileKey)) next.delete(fileKey);
  else next.add(fileKey);
  selectedDeadFiles.value = next;
};
const copyDeadScreensPrompt = async () => {
  const picked =
    selectedDeadFiles.value.size > 0
      ? deadScreens.value.filter((s) => selectedDeadFiles.value.has(`${s.platform}:${s.file}`))
      : filteredDeadScreens.value;
  if (picked.length === 0) return;
  const prompt = buildDeadScreensAiCleanupPrompt(picked, { branchLabel: props.activeBranchId });
  const ok = await copyTextToClipboard(prompt);
  if (ok) {
    pushToast(`Đã copy AI Cleanup Prompt (${picked.length} màn hình chết)`, 'success');
  }
};
const DEAD_KIND_OPTIONS: HostApiDeadScreenKind[] = [
  'activity',
  'fragment',
  'view_controller',
  'viewmodel',
  'bottom_sheet',
  'dialog',
  'other',
];

// #2 Cross-Branch Host API Diff helpers
const otherBranches = computed(() =>
  (props.availableBranches ?? []).filter((b) => b.id !== props.activeBranchId),
);
watch(
  () => props.activeBranchId,
  () => {
    compareBranchSeq += 1;
    branchDiffReport.value = null;
    comparingBranch.value = false;
    selectedDeadFiles.value = new Set();
    compareBranchId.value = otherBranches.value[0]?.id ?? '';
  },
  { immediate: true },
);
const runCompareBranch = async () => {
  if (!props.registry) return;
  const targetId = compareBranchId.value || otherBranches.value[0]?.id;
  if (!targetId) return;
  const seq = ++compareBranchSeq;
  comparingBranch.value = true;
  try {
    const { loadBranchHostApiRegistry } = await import('virtual:host-api-registry');
    const targetReg = await loadBranchHostApiRegistry(targetId);
    if (seq !== compareBranchSeq) return;
    if (!targetReg) {
      pushToast(`Nhánh ${targetId} chưa có snapshot Host API.`, 'info');
      return;
    }
    const report = compareHostApiBranches(props.registry, targetReg);
    branchDiffReport.value = report;
    branchDiffExpanded.value = report.highRiskCount > 0 || report.statusDrift.length > 0;
    branchDiffTab.value =
      report.statusDrift.length > 0
        ? 'drift'
        : report.onlyInBase.length > 0
          ? 'onlyBase'
          : 'onlyTarget';
    pushToast(
      `So sánh xong ${report.baseBranchId} ↔ ${report.targetBranchId}: ${report.statusDrift.length} lệch, ${report.highRiskCount} rủi ro cao.`,
      report.highRiskCount > 0 ? 'error' : 'success',
    );
  } catch (err) {
    if (seq !== compareBranchSeq) return;
    pushToast(
      err instanceof Error ? err.message : `Không thể tải snapshot nhánh ${targetId}`,
      'error',
    );
  } finally {
    if (seq === compareBranchSeq) {
      comparingBranch.value = false;
    }
  }
};
const copyBranchDiffMarkdown = async () => {
  if (!branchDiffReport.value) return;
  const ok = await copyTextToClipboard(exportHostApiBranchDiffMarkdown(branchDiffReport.value));
  if (ok) {
    copiedBranchDiffMd.value = true;
    pushToast('Đã copy Host API Branch Diff (.md)', 'success');
    setTimeout(() => {
      copiedBranchDiffMd.value = false;
    }, 1500);
  }
};

// #3 Live VBot Work Status helpers
const taskRefForEntry = (entry: HostApiEntry) =>
  resolveHostApiTaskRef(entry, createdVbotTasks.value);
const liveTaskForEntry = (entry: HostApiEntry): HostApiLiveTaskStatus | null => {
  const refInfo = taskRefForEntry(entry);
  if (!refInfo.taskId) return null;
  return liveTaskById.value[refInfo.taskId] ?? null;
};
const linkedTaskIds = computed(() => {
  const ids = new Set<string>();
  for (const e of entries.value) {
    const r = taskRefForEntry(e);
    if (r.taskId) ids.add(r.taskId);
  }
  return [...ids];
});
const VBM_STATUS_LABELS: Record<'todo' | 'doing' | 'review' | 'done', string> = {
  todo: 'Todo',
  doing: 'Đang làm',
  review: 'Review',
  done: 'Done',
};
const VBM_STATUS_CLS: Record<'todo' | 'doing' | 'review' | 'done', string> = {
  todo: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
  doing: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-200',
  review: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
  done: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
};
const syncLinkedVbmTasks = async () => {
  if (linkedTaskIds.value.length === 0 || syncingVbm.value) return;
  syncingVbm.value = true;
  createdVbotTasks.value = loadCreatedVbotWorkTasks();
  try {
    const nextMap: Record<string, HostApiLiveTaskStatus> = { ...liveTaskById.value };
    let syncedCount = 0;
    for (let i = 0; i < linkedTaskIds.value.length; i += 30) {
      const chunk = linkedTaskIds.value.slice(i, i + 30);
      const res = await syncVbotWorkTasksApi(chunk);
      if (!res.ok) {
        pushToast(res.error, 'error');
        return;
      }
      for (const item of res.results) {
        if (!item.ok) continue;
        syncedCount += 1;
        nextMap[item.id] = {
          taskId: item.id,
          key: item.key,
          status: item.status,
          boardStatus: item.boardStatus,
          title: item.title,
        };
      }
    }
    liveTaskById.value = nextMap;
    const staleCount = entries.value.filter((e) =>
      isHostApiDoneTaskStale(e, liveTaskForEntry(e)),
    ).length;
    pushToast(
      staleCount > 0
        ? `Đồng bộ ${syncedCount} task VbM — ⚠️ ${staleCount} API có task Done nhưng vẫn còn trong code!`
        : `Đã đồng bộ trạng thái live cho ${syncedCount} task VbM.`,
      staleCount > 0 ? 'error' : 'success',
    );
  } finally {
    syncingVbm.value = false;
  }
};

const toggleStatusCard = (status: HostApiLifecycleStatus) => {
  statusFilter.value = statusFilter.value === status ? 'all' : status;
};

const togglePlatformStatus = (next: HostApiPlatformStatusFilter) => {
  if (platformStatusFilter.value === next) {
    platformStatusFilter.value = 'all';
    return;
  }
  statusFilter.value = 'all';
  safetyFilter.value = 'all';
  platformStatusFilter.value = next;
};

const toggleSafetyTier = (next: HostApiDeleteSafetyTier) => {
  if (safetyFilter.value === next) {
    safetyFilter.value = 'all';
    return;
  }
  statusFilter.value = 'all';
  platformStatusFilter.value = 'all';
  safetyFilter.value = next;
};

const SAFETY_BADGE_CLS: Record<HostApiDeleteSafetyTier, string> = {
  safe_now:
    'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200',
  single_platform_gap:
    'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200',
  needs_review:
    'border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-500/40 dark:bg-orange-500/15 dark:text-orange-200',
  not_applicable: '',
};

const toggleSelectEntry = (id: string) => {
  const next = new Set(selectedIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  selectedIds.value = next;
};

const toggleSelectGroup = (groupEntries: HostApiEntry[], checked: boolean) => {
  const next = new Set(selectedIds.value);
  for (const e of groupEntries) {
    if (checked) next.add(e.id);
    else next.delete(e.id);
  }
  selectedIds.value = next;
};

const isGroupFullySelected = (groupEntries: HostApiEntry[]) =>
  groupEntries.length > 0 && groupEntries.every((e) => selectedIds.value.has(e.id));

const selectAllFiltered = () => {
  selectedIds.value = new Set(filteredEntries.value.map((e) => e.id));
};

const clearSelection = () => {
  selectedIds.value = new Set();
};

const toggleCollapseFile = (key: string) => {
  const next = new Set(collapsedFiles.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  collapsedFiles.value = next;
};

const applyBulkTriage = (patch: Partial<HostApiTriage>, label: string) => {
  if (!props.registry || selectedIds.value.size === 0) return;
  const updated = applyBulkHostApiTriage(props.registry, [...selectedIds.value], patch);
  emit('updateRegistry', updated);
  pushToast(`Đã cập nhật ${selectedIds.value.size} API → ${label}`, 'success');
};

const createBulkCleanupTask = () => {
  if (selectedEntries.value.length === 0) return;
  const draft = buildBulkHostApiCleanupTaskDraft(selectedEntries.value, {
    branchLabel: props.activeBranchId,
    fallbackUrl: props.vbotWorkFallbackUrl,
  });
  emit('createTaskDraft', draft);
};

const copyBulkAiPrompt = async () => {
  if (selectedEntries.value.length === 0) return;
  const prompt = buildHostApiAiCleanupPrompt(selectedEntries.value, {
    branchLabel: props.activeBranchId,
  });
  const ok = await copyTextToClipboard(prompt);
  if (ok) {
    pushToast(`Đã copy AI Cleanup Prompt (${selectedEntries.value.length} API)`, 'success');
  }
};

const openInIde = (file: string, line: number) => {
  const url = buildIdeFileUrl(file, loadDevWorkspaceSettings(), line);
  if (!url) {
    pushToast('Chưa cấu hình đường dẫn repo local trong Cài đặt Dev.', 'info');
    return;
  }
  window.open(url, '_self');
};

const STATUS_BADGE_CLS: Record<HostApiLifecycleStatus, string> = {
  active:
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200',
  unused:
    'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200',
  commented_out:
    'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-200',
  keep_exception:
    'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-200',
  removed:
    'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400',
};

const KPI_CARDS: Array<{ id: HostApiLifecycleStatus; label: string; desc: string; cls: string }> = [
  {
    id: 'active',
    label: 'Đang dùng (Active)',
    desc: 'Ít nhất 1 bên có caller active',
    cls: 'border-emerald-200 dark:border-emerald-500/30',
  },
  {
    id: 'unused',
    label: 'Không có caller (Unused)',
    desc: 'Khai báo mở, 0 caller active',
    cls: 'border-amber-300 dark:border-amber-500/35',
  },
  {
    id: 'commented_out',
    label: 'Đã comment chưa xóa',
    desc: 'Hàm/endpoint bị comment out',
    cls: 'border-violet-200 dark:border-violet-500/30',
  },
  {
    id: 'keep_exception',
    label: 'Ngoại lệ / Giữ lại',
    desc: 'Đánh dấu giữ lại có lý do',
    cls: 'border-sky-200 dark:border-sky-500/30',
  },
  {
    id: 'removed',
    label: 'Đã xóa',
    desc: 'Không còn trong code / override',
    cls: 'border-slate-300 dark:border-slate-700',
  },
];

const METHOD_BADGE_CLS: Record<string, string> = {
  GET: 'bg-emerald-600 text-white',
  POST: 'bg-indigo-600 text-white',
  PUT: 'bg-amber-600 text-white',
  PATCH: 'bg-cyan-600 text-white',
  DELETE: 'bg-rose-600 text-white',
  OTHER: 'bg-slate-600 text-white',
};

const DOMAIN_KEYS = Object.keys(HOST_API_DOMAIN_LABELS) as HostApiDomain[];
const CLEANUP_KEYS = Object.keys(HOST_API_CLEANUP_LABELS) as HostApiCleanupStage[];

const triggerScan = () => {
  if (!props.canScan) return;
  emit('scan', {
    mode: scanMode.value,
    ...(scanMode.value === 'git_ref'
      ? { iosRef: props.activeBranchId, androidRef: props.activeBranchId }
      : {}),
  });
};

const triggerSave = () => {
  if (!props.canSave) return;
  if (props.massVanishWarning && !confirmMassVanish.value) {
    confirmMassVanish.value = true;
    return;
  }
  confirmMassVanish.value = false;
  emit('saveLocal');
};

const applyTriageDraft = () => {
  if (!props.registry || !selectedEntry.value) return;
  const trimmedUrl = editTaskUrl.value.trim();
  if (trimmedUrl && !isSafeHttpUrl(trimmedUrl)) {
    triageError.value = 'Link task VBot Work chỉ chấp nhận http:// hoặc https:// hợp lệ.';
    return;
  }
  const trimmedDate = editVerifiedAt.value.trim();
  if (trimmedDate && !/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
    triageError.value = 'Ngày rà soát phải theo định dạng YYYY-MM-DD.';
    return;
  }
  triageError.value = null;

  const nextTriage: HostApiTriage = {
    overrideStatus: editOverride.value === 'auto' ? null : editOverride.value,
    cleanupStage: editStage.value,
    ...(editReason.value.trim() ? { reason: editReason.value.trim() } : {}),
    ...(editNotes.value.trim() ? { notes: editNotes.value.trim() } : {}),
    ...(editOwner.value.trim() ? { owner: editOwner.value.trim() } : {}),
    ...(editRelease.value.trim() ? { targetRelease: editRelease.value.trim() } : {}),
    ...(trimmedUrl ? { vbotWorkTaskUrl: trimmedUrl } : {}),
    ...(trimmedDate ? { verifiedAt: trimmedDate } : {}),
    ...(selectedEntry.value.triage?.removedAt
      ? { removedAt: selectedEntry.value.triage.removedAt }
      : {}),
  };

  const targetId = selectedEntry.value.id;
  emit('updateRegistry', {
    ...props.registry,
    entries: props.registry.entries.map((e) =>
      e.id === targetId ? { ...e, triage: nextTriage } : e,
    ),
  });
  pushToast(`Đã lưu nháp triage cho ${targetId}`, 'success');
};

const emitSourcePeek = (
  platform: 'ios' | 'android',
  file: string,
  line: number,
  symbol?: string,
) => {
  emit('openSourcePeek', {
    title: `${selectedEntry.value?.id ?? ''} — ${platform.toUpperCase()}`,
    ...(platform === 'ios'
      ? { iosRef: file, iosRefs: [file], iosLine: line }
      : { androidRef: file, androidRefs: [file], androidLine: line }),
    ...(symbol ? { symbolQuery: symbol } : {}),
  });
};

const createCleanupTask = () => {
  if (!selectedEntry.value) return;
  const draft = buildHostApiCleanupTaskDraft(selectedEntry.value, {
    branchLabel: props.activeBranchId,
    fallbackUrl: props.vbotWorkFallbackUrl,
  });
  emit('createTaskDraft', draft);
};

const exportMd = async () => {
  if (!props.registry) return;
  const ok = await copyTextToClipboard(exportHostApiMarkdown(props.registry, filteredEntries.value));
  if (ok) {
    copiedMd.value = true;
    pushToast('Đã copy báo cáo Host API (.md)', 'success');
    setTimeout(() => {
      copiedMd.value = false;
    }, 1500);
  }
};

const exportCsv = () => {
  const csv = exportHostApiCsv(filteredEntries.value);
  const name = `host-apis-${slugifyFilename(props.activeBranchId || 'nam-dev')}.csv`;
  downloadTextFile(name, csv, 'text/csv;charset=utf-8');
  pushToast(`Đã tải ${name}`, 'success');
};
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col overflow-hidden text-xs">
    <div
      v-if="!props.registry"
      class="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center"
    >
      <div class="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">
          Chưa có snapshot Host API cho nhánh <code>{{ props.activeBranchId || 'hiện tại' }}</code>
        </h3>
        <p class="mt-1.5 max-w-md text-slate-500 dark:text-slate-400">
          Hệ thống không fallback âm thầm sang nhánh khác. Hãy quét từ repo local hoặc chạy
          <code class="rounded bg-slate-100 px-1.5 py-0.5 font-mono dark:bg-slate-800">
            pnpm run sync:host-apis --branch {{ props.activeBranchId || 'Nam-dev' }} --write
          </code>
        </p>
        <button
          type="button"
          data-testid="host-api-scan-btn"
          :disabled="!props.canScan || props.scanning"
          class="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 font-semibold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          @click="triggerScan"
        >
          <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': props.scanning }" />
          {{ props.scanning ? 'Đang quét...' : 'Quét ngay từ repo local' }}
        </button>
      </div>
    </div>

    <template v-else>
      <div class="shrink-0 space-y-3 border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900/90">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">
              Host API Lifecycle ({{ stats.total }} endpoint)
            </h3>
            <span class="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {{ props.registry.branchId }} · {{ props.registry.scanMeta.mode }}
            </span>
            <span
              v-if="props.registry.scanMeta.iosCommit"
              class="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-white"
            >
              iOS {{ props.registry.scanMeta.iosCommit.slice(0, 7) }}
            </span>
            <span
              v-if="props.registry.scanMeta.androidCommit"
              class="rounded bg-emerald-600 px-1.5 py-0.5 font-mono text-[10px] text-white"
            >
              Android {{ props.registry.scanMeta.androidCommit.slice(0, 7) }}
            </span>
            <span class="text-[11px] text-slate-500 dark:text-slate-400">
              {{ props.registry.scanMeta.scannedAt.slice(0, 16).replace('T', ' ') }}
            </span>
            <span
              v-if="props.hasDraft"
              class="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-500/20 dark:text-amber-200"
            >
              Có bản nháp
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <select
              v-model="scanMode"
              aria-label="Chế độ quét"
              class="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="git_ref">Git ref ({{ props.activeBranchId }})</option>
              <option value="working_tree">Working tree hiện tại</option>
            </select>
            <button
              type="button"
              data-testid="host-api-scan-btn"
              :disabled="!props.canScan || props.scanning"
              :title="props.canScan ? 'Quét lại từ VBot-iOS & VBot-Android local' : 'Cần chạy local dev server để quét'"
              class="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1.5 font-semibold text-indigo-800 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25"
              @click="triggerScan"
            >
              <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': props.scanning }" />
              {{ props.scanning ? 'Đang quét...' : 'Quét lại' }}
            </button>
            <button
              type="button"
              data-testid="host-api-diff-wt-btn"
              :disabled="!props.canScan || props.diffing || props.scanning"
              :title="props.canScan ? 'So sánh snapshot nhánh với working tree hiện tại (không ghi đè)' : 'Cần chạy local dev server để so sánh'"
              class="inline-flex items-center gap-1 rounded-lg border border-cyan-300 bg-cyan-50 px-2.5 py-1.5 font-semibold text-cyan-800 hover:bg-cyan-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-200 dark:hover:bg-cyan-500/25"
              @click="emit('diffWorkingTree')"
            >
              <GitCompare class="h-3.5 w-3.5" :class="{ 'animate-pulse': props.diffing }" />
              {{ props.diffing ? 'Đang so sánh...' : 'So sánh Working tree' }}
            </button>
            <template v-if="otherBranches.length > 0">
              <select
                v-model="compareBranchId"
                data-testid="host-api-compare-branch-select"
                aria-label="Chọn nhánh so sánh"
                class="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
              >
                <option v-for="b in otherBranches" :key="b.id" :value="b.id">
                  {{ b.id }}
                </option>
              </select>
              <button
                type="button"
                data-testid="host-api-compare-branch-btn"
                :disabled="comparingBranch"
                class="inline-flex items-center gap-1 rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-1.5 font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
                @click="runCompareBranch"
              >
                <GitCompare class="h-3.5 w-3.5" :class="{ 'animate-pulse': comparingBranch }" />
                So sánh nhánh
              </button>
            </template>
            <button
              v-if="linkedTaskIds.length > 0"
              type="button"
              data-testid="host-api-sync-vbm-btn"
              :disabled="!props.localDevWritable || syncingVbm"
              :title="props.localDevWritable ? 'Đồng bộ trạng thái live từ VBot Work' : 'Cần chạy local dev server để đồng bộ VbM'"
              class="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25"
              @click="syncLinkedVbmTasks"
            >
              <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': syncingVbm }" />
              Đồng bộ VbM ({{ linkedTaskIds.length }})
            </button>
            <button
              type="button"
              data-testid="host-api-undo-btn"
              :disabled="!props.canUndo"
              class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              @click="emit('undoDraft')"
            >
              <Undo2 class="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              data-testid="host-api-discard-btn"
              :disabled="!props.hasDraft"
              class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              @click="emit('discardDraft')"
            >
              <RotateCcw class="h-3.5 w-3.5" />
              Hủy nháp
            </button>
            <button
              type="button"
              data-testid="host-api-save-btn"
              :disabled="!props.canSave || !props.hasDraft || props.saving"
              :title="props.canSave ? 'Ghi atomically vào data/' : 'Chỉ khả dụng khi chạy local dev server'"
              class="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              @click="triggerSave"
            >
              <Save class="h-3.5 w-3.5" />
              {{ confirmMassVanish ? 'Xác nhận lưu' : props.saving ? 'Đang lưu...' : 'Lưu data/' }}
            </button>
            <button
              type="button"
              data-testid="host-api-export-md"
              class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              @click="exportMd"
            >
              <Check v-if="copiedMd" class="h-3.5 w-3.5 text-emerald-500" />
              <Copy v-else class="h-3.5 w-3.5" />
              MD
            </button>
            <button
              type="button"
              data-testid="host-api-export-csv"
              class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              @click="exportCsv"
            >
              <Download class="h-3.5 w-3.5" />
              CSV
            </button>
          </div>
        </div>

        <div
          v-if="props.hasUnsavedScan"
          class="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
        >
          <AlertTriangle class="h-3.5 w-3.5 shrink-0" />
          <span>Kết quả quét mới chưa lưu vào <code>data/</code> — tải lại trang (F5) sẽ mất kết quả quét (triage thủ công vẫn giữ trong draft).</span>
        </div>

        <div
          v-if="props.massVanishWarning"
          class="flex items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-[11px] font-semibold text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
        >
          <AlertTriangle class="h-3.5 w-3.5 shrink-0" />
          <span>{{ props.massVanishWarning }}</span>
        </div>

        <div
          v-if="props.cleanupDiff"
          data-testid="host-api-cleanup-diff-panel"
          class="space-y-2.5 rounded-xl border p-3 text-[11px]"
          :class="
            props.cleanupDiff.removedActive.length > 0
              ? 'border-rose-300 bg-rose-50/70 dark:border-rose-500/40 dark:bg-rose-950/30'
              : 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-500/40 dark:bg-emerald-950/20'
          "
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <GitCompare class="h-3.5 w-3.5 shrink-0 text-slate-700 dark:text-slate-200" />
              <span class="font-bold text-slate-900 dark:text-slate-100">
                Tiến độ dọn (vs Working tree) — {{ props.cleanupDiff.branchId }}
              </span>
              <span class="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                {{ [props.cleanupDiff.scannedPlatforms.ios ? 'iOS' : null, props.cleanupDiff.scannedPlatforms.android ? 'Android' : null].filter(Boolean).join(' + ') || '—' }}
              </span>
              <span class="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {{ props.cleanupDiff.cleanupProgressPercent }}%
              </span>
            </div>

            <div class="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="host-api-diff-copy-md"
                class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                @click="copyDiffMarkdown"
              >
                <Check v-if="copiedDiffMd" class="h-3 w-3 text-emerald-500" />
                <Copy v-else class="h-3 w-3" />
                Copy PR Diff (.md)
              </button>
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                @click="diffExpanded = !diffExpanded"
              >
                <ChevronDown v-if="diffExpanded" class="h-3 w-3" />
                <ChevronRight v-else class="h-3 w-3" />
                {{ diffExpanded ? 'Thu gọn' : 'Chi tiết' }}
              </button>
              <button
                type="button"
                class="rounded p-1 text-slate-500 hover:bg-white/70 hover:text-slate-800 dark:hover:bg-slate-800"
                title="Đóng bảng diff"
                @click="emit('clearCleanupDiff')"
              >
                <X class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div class="h-2 w-full overflow-hidden rounded-full bg-white/80 dark:bg-slate-800">
            <div
              class="h-full rounded-full bg-emerald-500 transition-all"
              :style="{ width: `${props.cleanupDiff.cleanupProgressPercent}%` }"
            />
          </div>

          <div class="grid grid-cols-2 gap-2 md:grid-cols-4">
            <button
              type="button"
              class="rounded-lg border border-emerald-200 bg-white/90 px-2.5 py-1.5 text-left transition hover:bg-white dark:border-emerald-500/30 dark:bg-slate-900/80 dark:hover:bg-slate-800"
              @click="diffExpanded = true; diffTab = 'cleaned'"
            >
              <div class="text-sm font-extrabold text-emerald-700 dark:text-emerald-300">
                {{ props.cleanupDiff.cleanedDead.length }}
              </div>
              <div class="text-[10px] font-semibold text-slate-600 dark:text-slate-300">Đã dọn sạch</div>
            </button>
            <button
              type="button"
              class="rounded-lg border px-2.5 py-1.5 text-left transition"
              :class="
                props.cleanupDiff.removedActive.length > 0
                  ? 'border-rose-400 bg-rose-100 hover:bg-rose-200/70 dark:border-rose-500/60 dark:bg-rose-900/50 dark:hover:bg-rose-900/75'
                  : 'border-slate-200 bg-white/90 hover:bg-white dark:border-slate-700 dark:bg-slate-900/80 dark:hover:bg-slate-800'
              "
              @click="diffExpanded = true; diffTab = 'removed'"
            >
              <div
                class="text-sm font-extrabold"
                :class="props.cleanupDiff.removedActive.length > 0 ? 'text-rose-700 dark:text-rose-200' : 'text-slate-700 dark:text-slate-300'"
              >
                {{ props.cleanupDiff.removedActive.length }}
              </div>
              <div class="text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                ⚠️ Xóa nhầm Active
              </div>
            </button>
            <button
              type="button"
              class="rounded-lg border border-indigo-200 bg-white/90 px-2.5 py-1.5 text-left transition hover:bg-white dark:border-indigo-500/30 dark:bg-slate-900/80 dark:hover:bg-slate-800"
              @click="diffExpanded = true; diffTab = 'added'"
            >
              <div class="text-sm font-extrabold text-indigo-700 dark:text-indigo-300">
                {{ props.cleanupDiff.added.length }}
              </div>
              <div class="text-[10px] font-semibold text-slate-600 dark:text-slate-300">Mới thêm</div>
            </button>
            <div class="rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1.5 text-left dark:border-slate-700 dark:bg-slate-900/80">
              <div class="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                {{ props.cleanupDiff.currentDeadCount }} / {{ props.cleanupDiff.baseDeadCount }}
              </div>
              <div class="text-[10px] font-semibold text-slate-600 dark:text-slate-300">Còn lại chưa dọn</div>
            </div>
          </div>

          <div v-if="diffExpanded" class="space-y-2 rounded-lg border border-slate-200/80 bg-white/90 p-2.5 dark:border-slate-700 dark:bg-slate-900/90">
            <div class="flex flex-wrap gap-1">
              <button
                type="button"
                class="rounded px-2 py-0.5 text-[10.5px] font-semibold"
                :class="diffTab === 'removed' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'"
                @click="diffTab = 'removed'"
              >
                Xóa nhầm Active ({{ props.cleanupDiff.removedActive.length }})
              </button>
              <button
                type="button"
                class="rounded px-2 py-0.5 text-[10.5px] font-semibold"
                :class="diffTab === 'cleaned' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'"
                @click="diffTab = 'cleaned'"
              >
                Đã dọn sạch ({{ props.cleanupDiff.cleanedDead.length }})
              </button>
              <button
                type="button"
                class="rounded px-2 py-0.5 text-[10.5px] font-semibold"
                :class="diffTab === 'added' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'"
                @click="diffTab = 'added'"
              >
                Mới thêm ({{ props.cleanupDiff.added.length }})
              </button>
              <button
                type="button"
                class="rounded px-2 py-0.5 text-[10.5px] font-semibold"
                :class="diffTab === 'changed' ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'"
                @click="diffTab = 'changed'"
              >
                Đổi trạng thái ({{ props.cleanupDiff.statusChanged.length }})
              </button>
            </div>

            <div class="max-h-48 space-y-1 overflow-y-auto">
              <template v-if="diffTab === 'removed'">
                <p v-if="props.cleanupDiff.removedActive.length === 0" class="py-2 text-center text-slate-400">
                  Không có API Active nào bị ảnh hưởng.
                </p>
                <button
                  v-for="item in props.cleanupDiff.removedActive"
                  :key="`rem-${item.platform}-${item.id}`"
                  type="button"
                  class="flex w-full items-center justify-between gap-2 rounded border border-rose-200 bg-rose-50/70 px-2 py-1 text-left font-mono text-[10.5px] hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-950/40 dark:hover:bg-rose-900/50"
                  @click="selectEntryIfExists(item.id)"
                >
                  <span class="truncate font-bold text-rose-900 dark:text-rose-200">
                    [{{ item.platform }}] {{ item.id }}
                  </span>
                  <span class="shrink-0 text-[10px] text-rose-700 dark:text-rose-300">
                    {{ item.reason }} · {{ item.previousCallerCount }} caller
                  </span>
                </button>
              </template>

              <template v-else-if="diffTab === 'cleaned'">
                <p v-if="props.cleanupDiff.cleanedDead.length === 0" class="py-2 text-center text-slate-400">
                  Chưa có API thừa nào bị xóa trong working tree.
                </p>
                <button
                  v-for="item in props.cleanupDiff.cleanedDead"
                  :key="`cln-${item.platform}-${item.id}`"
                  type="button"
                  class="flex w-full items-center justify-between gap-2 rounded border border-emerald-200 bg-emerald-50/60 px-2 py-1 text-left font-mono text-[10.5px] hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:hover:bg-emerald-900/45"
                  @click="selectEntryIfExists(item.id)"
                >
                  <span class="truncate font-semibold text-emerald-900 dark:text-emerald-200">
                    [{{ item.platform }}] {{ item.id }}
                  </span>
                  <span class="shrink-0 text-[10px] text-emerald-700 dark:text-emerald-300">
                    {{ item.previousStatus }} → deleted
                  </span>
                </button>
              </template>

              <template v-else-if="diffTab === 'added'">
                <p v-if="props.cleanupDiff.added.length === 0" class="py-2 text-center text-slate-400">
                  Không có endpoint mới thêm.
                </p>
                <div
                  v-for="item in props.cleanupDiff.added"
                  :key="`add-${item.id}`"
                  class="flex items-center justify-between gap-2 rounded border border-indigo-200 bg-indigo-50/60 px-2 py-1 font-mono text-[10.5px] dark:border-indigo-500/30 dark:bg-indigo-950/30"
                >
                  <span class="truncate font-semibold text-indigo-900 dark:text-indigo-200">{{ item.id }}</span>
                  <span class="shrink-0 text-[10px] text-indigo-700 dark:text-indigo-300">{{ item.platforms.join(', ') }}</span>
                </div>
              </template>

              <template v-else>
                <p v-if="props.cleanupDiff.statusChanged.length === 0" class="py-2 text-center text-slate-400">
                  Không có thay đổi trạng thái nào khác.
                </p>
                <button
                  v-for="item in props.cleanupDiff.statusChanged"
                  :key="`chg-${item.platform}-${item.id}`"
                  type="button"
                  class="flex w-full items-center justify-between gap-2 rounded border border-amber-200 bg-amber-50/60 px-2 py-1 text-left font-mono text-[10.5px] hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-950/30 dark:hover:bg-amber-900/45"
                  @click="selectEntryIfExists(item.id)"
                >
                  <span class="truncate font-semibold text-amber-900 dark:text-amber-200">
                    [{{ item.platform }}] {{ item.id }}
                  </span>
                  <span class="shrink-0 text-[10px] text-amber-700 dark:text-amber-300">
                    {{ item.fromStatus }} → {{ item.toStatus }}
                  </span>
                </button>
              </template>
            </div>
          </div>
        </div>

        <div
          v-if="branchDiffReport"
          data-testid="host-api-branch-diff-panel"
          class="space-y-2 rounded-xl border border-violet-300 bg-violet-50/60 p-3 text-[11px] dark:border-violet-500/40 dark:bg-violet-950/25"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <GitCompare class="h-3.5 w-3.5 text-violet-700 dark:text-violet-300" />
              <span class="font-bold text-slate-900 dark:text-slate-100">
                So sánh 2 nhánh: <code>{{ branchDiffReport.baseBranchId }}</code> ↔ <code>{{ branchDiffReport.targetBranchId }}</code>
              </span>
              <span
                v-if="branchDiffReport.highRiskCount > 0"
                class="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white"
              >
                ⚠️ {{ branchDiffReport.highRiskCount }} rủi ro cao
              </span>
            </div>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="host-api-branch-diff-copy-md"
                class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                @click="copyBranchDiffMarkdown"
              >
                <Check v-if="copiedBranchDiffMd" class="h-3 w-3 text-emerald-500" />
                <Copy v-else class="h-3 w-3" />
                Copy Branch Diff (.md)
              </button>
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                @click="branchDiffExpanded = !branchDiffExpanded"
              >
                {{ branchDiffExpanded ? 'Thu gọn' : 'Chi tiết' }}
              </button>
              <button
                type="button"
                class="rounded p-1 text-slate-500 hover:bg-white/70 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                title="Đóng so sánh nhánh"
                @click="branchDiffReport = null"
              >
                <X class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2 md:grid-cols-4">
            <button
              type="button"
              class="rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1.5 text-left dark:border-slate-700 dark:bg-slate-900/80"
              @click="branchDiffExpanded = true; branchDiffTab = 'onlyBase'"
            >
              <div class="text-sm font-extrabold text-slate-900 dark:text-slate-100">{{ branchDiffReport.onlyInBase.length }}</div>
              <div class="text-[10px] font-semibold text-slate-600 dark:text-slate-300">Chỉ ở {{ branchDiffReport.baseBranchId }}</div>
            </button>
            <button
              type="button"
              class="rounded-lg border border-indigo-200 bg-white/90 px-2.5 py-1.5 text-left dark:border-indigo-500/30 dark:bg-slate-900/80"
              @click="branchDiffExpanded = true; branchDiffTab = 'onlyTarget'"
            >
              <div class="text-sm font-extrabold text-indigo-700 dark:text-indigo-300">{{ branchDiffReport.onlyInTarget.length }}</div>
              <div class="text-[10px] font-semibold text-slate-600 dark:text-slate-300">Chỉ ở {{ branchDiffReport.targetBranchId }}</div>
            </button>
            <button
              type="button"
              class="rounded-lg border border-amber-200 bg-white/90 px-2.5 py-1.5 text-left dark:border-amber-500/30 dark:bg-slate-900/80"
              @click="branchDiffExpanded = true; branchDiffTab = 'drift'"
            >
              <div class="text-sm font-extrabold text-amber-700 dark:text-amber-300">{{ branchDiffReport.statusDrift.length }}</div>
              <div class="text-[10px] font-semibold text-slate-600 dark:text-slate-300">Lệch trạng thái</div>
            </button>
            <button
              type="button"
              class="rounded-lg border px-2.5 py-1.5 text-left"
              :class="branchDiffReport.highRiskCount > 0 ? 'border-rose-400 bg-rose-100 dark:border-rose-500/60 dark:bg-rose-900/40' : 'border-slate-200 bg-white/90 dark:border-slate-700 dark:bg-slate-900/80'"
              @click="branchDiffExpanded = true; branchDiffTab = 'drift'"
            >
              <div class="text-sm font-extrabold" :class="branchDiffReport.highRiskCount > 0 ? 'text-rose-700 dark:text-rose-200' : 'text-slate-700 dark:text-slate-300'">
                {{ branchDiffReport.highRiskCount }}
              </div>
              <div class="text-[10px] font-semibold text-slate-700 dark:text-slate-200">Rủi ro cao (Active 1 bên)</div>
            </button>
          </div>

          <div v-if="branchDiffExpanded" class="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200/80 bg-white/90 p-2 dark:border-slate-700 dark:bg-slate-900/90">
            <template v-if="branchDiffTab === 'drift'">
              <p v-if="branchDiffReport.statusDrift.length === 0" class="py-2 text-center text-slate-400">Không có lệch trạng thái.</p>
              <button
                v-for="d in branchDiffReport.statusDrift"
                :key="`bd-${d.platform}-${d.id}`"
                type="button"
                class="flex w-full items-center justify-between gap-2 rounded border px-2 py-1 text-left font-mono text-[10.5px]"
                :class="d.isHighRisk ? 'border-rose-200 bg-rose-50/70 dark:border-rose-500/30 dark:bg-rose-950/30' : 'border-amber-200 bg-amber-50/60 dark:border-amber-500/30 dark:bg-amber-950/20'"
                @click="selectEntryIfExists(d.id)"
              >
                <span class="truncate font-semibold">[{{ d.platform }}] {{ d.id }}</span>
                <span class="shrink-0 text-[10px]">{{ d.baseStatus }} → {{ d.targetStatus }}</span>
              </button>
            </template>
            <template v-else-if="branchDiffTab === 'onlyBase'">
              <p v-if="branchDiffReport.onlyInBase.length === 0" class="py-2 text-center text-slate-400">Không có API riêng ở {{ branchDiffReport.baseBranchId }}.</p>
              <button
                v-for="item in branchDiffReport.onlyInBase"
                :key="`bob-${item.id}`"
                type="button"
                class="flex w-full items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-left font-mono text-[10.5px] dark:border-slate-700 dark:bg-slate-800/60"
                @click="selectEntryIfExists(item.id)"
              >
                <span class="truncate">{{ item.id }}</span>
                <span class="shrink-0 text-[10px] text-slate-500">{{ item.lifecycleStatus }}</span>
              </button>
            </template>
            <template v-else>
              <p v-if="branchDiffReport.onlyInTarget.length === 0" class="py-2 text-center text-slate-400">Không có API riêng ở {{ branchDiffReport.targetBranchId }}.</p>
              <div
                v-for="item in branchDiffReport.onlyInTarget"
                :key="`bot-${item.id}`"
                class="flex items-center justify-between gap-2 rounded border border-indigo-200 bg-indigo-50/60 px-2 py-1 font-mono text-[10.5px] dark:border-indigo-500/30 dark:bg-indigo-950/20"
              >
                <span class="truncate">{{ item.id }}</span>
                <span class="shrink-0 text-[10px] text-indigo-600 dark:text-indigo-300">{{ item.lifecycleStatus }}</span>
              </div>
            </template>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2 md:grid-cols-5">
          <button
            v-for="card in KPI_CARDS"
            :key="card.id"
            type="button"
            :data-testid="`kpi-${card.id}`"
            class="rounded-xl border bg-slate-50/70 p-2 text-left transition hover:bg-slate-100 dark:bg-slate-800/50 dark:hover:bg-slate-800"
            :class="[
              card.cls,
              statusFilter === card.id ? 'ring-2 ring-indigo-500 dark:ring-cyan-400' : '',
            ]"
            @click="toggleStatusCard(card.id)"
          >
            <div class="text-base leading-tight font-extrabold text-slate-900 dark:text-slate-100">
              {{ stats.byStatus[card.id] }}
            </div>
            <div class="text-[11px] font-bold text-slate-800 dark:text-slate-200">{{ card.label }}</div>
            <div class="text-[10px] text-slate-500 dark:text-slate-400">{{ card.desc }}</div>
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-[11px] dark:border-slate-800 dark:bg-slate-800/40">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
              VBot-iOS ({{ stats.byPlatform.ios.total }})
            </span>
            <button
              type="button"
              data-testid="plat-ios-active"
              class="rounded-full border px-2 py-0.5 font-semibold transition"
              :class="
                platformStatusFilter === 'ios_active'
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-50 dark:border-emerald-500/35 dark:bg-slate-900 dark:text-emerald-200 dark:hover:bg-emerald-500/20'
              "
              @click="togglePlatformStatus('ios_active')"
            >
              Đang dùng: {{ stats.byPlatform.ios.active }}
            </button>
            <button
              type="button"
              data-testid="plat-ios-unused"
              class="rounded-full border px-2 py-0.5 font-semibold transition"
              :class="
                platformStatusFilter === 'ios_unused'
                  ? 'border-amber-500 bg-amber-500 text-white'
                  : 'border-amber-200 bg-white text-amber-800 hover:bg-amber-50 dark:border-amber-500/35 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-500/20'
              "
              @click="togglePlatformStatus('ios_unused')"
            >
              Chưa dùng: {{ stats.byPlatform.ios.unused }}
            </button>
            <button
              type="button"
              data-testid="plat-ios-commented"
              class="rounded-full border px-2 py-0.5 font-semibold transition"
              :class="
                platformStatusFilter === 'ios_commented'
                  ? 'border-violet-600 bg-violet-600 text-white'
                  : 'border-violet-200 bg-white text-violet-800 hover:bg-violet-50 dark:border-violet-500/35 dark:bg-slate-900 dark:text-violet-200 dark:hover:bg-violet-500/20'
              "
              @click="togglePlatformStatus('ios_commented')"
            >
              Commented: {{ stats.byPlatform.ios.commented_out }}
            </button>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <span class="rounded bg-emerald-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
              VBot-Android ({{ stats.byPlatform.android.total }})
            </span>
            <button
              type="button"
              data-testid="plat-android-active"
              class="rounded-full border px-2 py-0.5 font-semibold transition"
              :class="
                platformStatusFilter === 'android_active'
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-50 dark:border-emerald-500/35 dark:bg-slate-900 dark:text-emerald-200 dark:hover:bg-emerald-500/20'
              "
              @click="togglePlatformStatus('android_active')"
            >
              Đang dùng: {{ stats.byPlatform.android.active }}
            </button>
            <button
              type="button"
              data-testid="plat-android-unused"
              class="rounded-full border px-2 py-0.5 font-semibold transition"
              :class="
                platformStatusFilter === 'android_unused'
                  ? 'border-amber-500 bg-amber-500 text-white'
                  : 'border-amber-200 bg-white text-amber-800 hover:bg-amber-50 dark:border-amber-500/35 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-500/20'
              "
              @click="togglePlatformStatus('android_unused')"
            >
              Chưa dùng: {{ stats.byPlatform.android.unused }}
            </button>
            <button
              type="button"
              data-testid="plat-android-commented"
              class="rounded-full border px-2 py-0.5 font-semibold transition"
              :class="
                platformStatusFilter === 'android_commented'
                  ? 'border-violet-600 bg-violet-600 text-white'
                  : 'border-violet-200 bg-white text-violet-800 hover:bg-violet-50 dark:border-violet-500/35 dark:bg-slate-900 dark:text-violet-200 dark:hover:bg-violet-500/20'
              "
              @click="togglePlatformStatus('android_commented')"
            >
              Commented: {{ stats.byPlatform.android.commented_out }}
            </button>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Giao nhau:
            </span>
            <button
              type="button"
              data-testid="plat-both-active"
              class="rounded-full border px-2 py-0.5 font-semibold transition"
              :class="
                platformStatusFilter === 'both_active'
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-indigo-200 bg-white text-indigo-800 hover:bg-indigo-50 dark:border-indigo-500/35 dark:bg-slate-900 dark:text-indigo-200 dark:hover:bg-indigo-500/20'
              "
              @click="togglePlatformStatus('both_active')"
            >
              Cả 2 dùng: {{ stats.byPlatform.bothActive }}
            </button>
            <button
              type="button"
              data-testid="plat-ios-only-active"
              class="rounded-full border px-2 py-0.5 font-semibold transition"
              :class="
                platformStatusFilter === 'ios_only_active'
                  ? 'border-slate-800 bg-slate-800 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              "
              @click="togglePlatformStatus('ios_only_active')"
            >
              Chỉ iOS dùng: {{ stats.byPlatform.iosOnlyActive }}
            </button>
            <button
              type="button"
              data-testid="plat-android-only-active"
              class="rounded-full border px-2 py-0.5 font-semibold transition"
              :class="
                platformStatusFilter === 'android_only_active'
                  ? 'border-emerald-700 bg-emerald-700 text-white'
                  : 'border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50 dark:border-emerald-500/35 dark:bg-slate-900 dark:text-emerald-200 dark:hover:bg-emerald-500/20'
              "
              @click="togglePlatformStatus('android_only_active')"
            >
              Chỉ Android dùng: {{ stats.byPlatform.androidOnlyActive }}
            </button>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <div class="relative min-w-52 flex-1">
            <Search class="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              v-model="query"
              type="text"
              placeholder="Tìm path, symbol, file, ghi chú..."
              class="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs focus:border-indigo-400 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <select v-model="domainFilter" class="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-800">
            <option value="all">Mọi domain</option>
            <option v-for="d in DOMAIN_KEYS" :key="d" :value="d">{{ HOST_API_DOMAIN_LABELS[d] }}</option>
          </select>
          <select v-model="parityFilter" class="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-800">
            <option value="all">Mọi nền tảng</option>
            <option value="both">Cả iOS &amp; Android</option>
            <option value="ios_only">Chỉ iOS</option>
            <option value="android_only">Chỉ Android</option>
            <option value="mismatch">Lệch trạng thái ({{ stats.mismatchCount }})</option>
            <option value="unmapped_flow">Chưa map Flow ({{ stats.unmappedFlowCount }})</option>
          </select>
          <select v-model="platformStatusFilter" class="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-800">
            <option value="all">Trạng thái từng bên</option>
            <option value="ios_active">iOS đang dùng</option>
            <option value="android_active">Android đang dùng</option>
            <option value="both_active">Cả 2 cùng dùng</option>
            <option value="ios_only_active">Chỉ iOS đang dùng</option>
            <option value="android_only_active">Chỉ Android đang dùng</option>
            <option value="ios_unused">iOS Unused</option>
            <option value="android_unused">Android Unused</option>
            <option value="ios_commented">iOS Commented</option>
            <option value="android_commented">Android Commented</option>
          </select>
          <select v-model="cleanupFilter" class="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-800">
            <option value="all">Mọi giai đoạn</option>
            <option v-for="c in CLEANUP_KEYS" :key="c" :value="c">{{ HOST_API_CLEANUP_LABELS[c] }}</option>
          </select>
          <button
            type="button"
            class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            @click="resetFilters"
          >
            Đặt lại
          </button>

          <div class="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              data-testid="view-mode-flat"
              class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition"
              :class="viewMode === 'flat' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-400'"
              @click="viewMode = 'flat'"
            >
              <List class="h-3 w-3" />
              Danh sách
            </button>
            <button
              type="button"
              data-testid="view-mode-file"
              class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition"
              :class="viewMode === 'file' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-400'"
              @click="viewMode = 'file'"
            >
              <FolderOpen class="h-3 w-3" />
              Theo file ({{ fileGroups.length }})
            </button>
            <button
              type="button"
              data-testid="view-mode-dead-screens"
              class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition"
              :class="viewMode === 'dead-screens' ? 'bg-rose-600 text-white' : 'text-slate-600 dark:text-slate-400'"
              @click="viewMode = 'dead-screens'"
            >
              <Trash2 class="h-3 w-3" />
              Màn hình chết ({{ deadScreens.length }})
            </button>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Độ an toàn xóa:
            </span>
            <button
              type="button"
              data-testid="safety-safe_now"
              class="rounded-full border px-2 py-0.5 font-semibold transition"
              :class="
                safetyFilter === 'safe_now'
                  ? 'border-rose-600 bg-rose-600 text-white'
                  : 'border-rose-200 bg-white text-rose-800 hover:bg-rose-50 dark:border-rose-500/35 dark:bg-slate-900 dark:text-rose-200 dark:hover:bg-rose-500/20'
              "
              @click="toggleSafetyTier('safe_now')"
            >
              An toàn cao (xóa ngay): {{ stats.bySafety.safe_now }}
            </button>
            <button
              type="button"
              data-testid="safety-single_platform_gap"
              class="rounded-full border px-2 py-0.5 font-semibold transition"
              :class="
                safetyFilter === 'single_platform_gap'
                  ? 'border-amber-500 bg-amber-500 text-white'
                  : 'border-amber-200 bg-white text-amber-800 hover:bg-amber-50 dark:border-amber-500/35 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-500/20'
              "
              @click="toggleSafetyTier('single_platform_gap')"
            >
              Lệch 1 HĐH: {{ stats.bySafety.single_platform_gap }}
            </button>
            <button
              type="button"
              data-testid="safety-needs_review"
              class="rounded-full border px-2 py-0.5 font-semibold transition"
              :class="
                safetyFilter === 'needs_review'
                  ? 'border-orange-500 bg-orange-500 text-white'
                  : 'border-orange-200 bg-white text-orange-800 hover:bg-orange-50 dark:border-orange-500/35 dark:bg-slate-900 dark:text-orange-200 dark:hover:bg-orange-500/20'
              "
              @click="toggleSafetyTier('needs_review')"
            >
              Cần soi kỹ: {{ stats.bySafety.needs_review }}
            </button>
            <button
              type="button"
              data-testid="host-api-filter-unreachable"
              class="rounded-full border px-2 py-0.5 font-semibold transition"
              :class="
                reachabilityFilter === 'unreachable_chain'
                  ? 'border-amber-600 bg-amber-600 text-white'
                  : 'border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25'
              "
              @click="toggleUnreachableFilter"
            >
              Nghi màn hình cũ ({{ stats.unreachableChainCount }})
            </button>
          </div>

          <button
            v-if="filteredEntries.length > 0"
            type="button"
            class="text-[11px] font-semibold text-indigo-600 hover:underline dark:text-cyan-300"
            @click="selectedIds.size === filteredEntries.length ? clearSelection() : selectAllFiltered()"
          >
            {{ selectedIds.size === filteredEntries.length ? 'Bỏ chọn tất cả' : `Chọn ${filteredEntries.length} mục đang lọc` }}
          </button>
        </div>

        <div
          v-if="selectedIds.size > 0"
          data-testid="bulk-action-bar"
          class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-2 text-[11px] dark:border-cyan-500/40 dark:bg-cyan-500/10"
        >
          <div class="flex items-center gap-2 font-bold text-indigo-900 dark:text-cyan-200">
            <span>Đã chọn {{ selectedIds.size }} API</span>
            <button type="button" class="text-[10.5px] font-normal underline" @click="clearSelection">
              Bỏ chọn
            </button>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="bulk-mark-candidate"
              class="rounded-lg border border-amber-300 bg-white px-2 py-1 font-semibold text-amber-800 hover:bg-amber-50 dark:border-amber-500/40 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-500/20"
              @click="applyBulkTriage({ cleanupStage: 'candidate' }, 'Đề xuất xóa')"
            >
              Đề xuất xóa
            </button>
            <button
              type="button"
              data-testid="bulk-mark-exception"
              class="rounded-lg border border-sky-300 bg-white px-2 py-1 font-semibold text-sky-800 hover:bg-sky-50 dark:border-sky-500/40 dark:bg-slate-900 dark:text-sky-200 dark:hover:bg-sky-500/20"
              @click="applyBulkTriage({ overrideStatus: 'keep_exception' }, 'Ngoại lệ / Giữ lại')"
            >
              Ngoại lệ
            </button>
            <button
              type="button"
              data-testid="bulk-mark-removed"
              class="rounded-lg border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              @click="applyBulkTriage({ overrideStatus: 'removed', cleanupStage: 'done' }, 'Đã xóa')"
            >
              Đã xóa
            </button>
            <button
              type="button"
              data-testid="bulk-create-task-btn"
              class="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 font-semibold text-white hover:bg-indigo-500"
              @click="createBulkCleanupTask"
            >
              <Wrench class="h-3 w-3" />
              Tạo 1 task VbM
            </button>
            <button
              type="button"
              data-testid="bulk-copy-ai-prompt-btn"
              class="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 font-semibold text-white hover:bg-slate-800 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
              @click="copyBulkAiPrompt"
            >
              <Sparkles class="h-3 w-3" />
              Copy AI Prompt
            </button>
          </div>
        </div>
      </div>

      <div class="flex min-h-0 flex-1 overflow-hidden">
        <div
          class="min-h-0 overflow-y-auto p-3"
          :class="
            selectedEntry
              ? 'w-[40%] min-w-[340px] max-w-[560px] shrink-0'
              : 'flex-1'
          "
        >
          <div v-if="viewMode === 'dead-screens'" data-testid="dead-screens-view" class="space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/60 px-3 py-2 text-[11px] dark:border-rose-500/35 dark:bg-rose-950/20">
              <div class="flex flex-wrap items-center gap-1.5">
                <button
                  v-for="p in (['all', 'ios', 'android'] as const)"
                  :key="p"
                  type="button"
                  class="rounded-full border px-2 py-0.5 font-semibold"
                  :class="
                    deadScreenPlatform === p
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-cyan-400 dark:bg-cyan-400 dark:text-slate-950'
                      : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  "
                  @click="deadScreenPlatform = p"
                >
                  {{ p === 'all' ? 'Tất cả' : p === 'ios' ? 'iOS' : 'Android' }}
                </button>
                <select
                  v-model="deadScreenKind"
                  class="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="all">Mọi loại UI</option>
                  <option v-for="k in DEAD_KIND_OPTIONS" :key="k" :value="k">
                    {{ HOST_API_DEAD_SCREEN_KIND_LABELS[k] }}
                  </option>
                </select>
                <span class="pl-1 font-semibold text-slate-700 dark:text-slate-200">
                  {{ deadScreenStats.count }} file · {{ deadScreenStats.totalLines.toLocaleString() }} dòng · {{ deadScreenStats.totalApis }} API dính theo
                </span>
              </div>
              <button
                type="button"
                data-testid="dead-screens-copy-prompt"
                :disabled="filteredDeadScreens.length === 0"
                class="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
                @click="copyDeadScreensPrompt"
              >
                <Sparkles class="h-3 w-3" />
                Copy AI Prompt ({{ selectedDeadFiles.size > 0 ? selectedDeadFiles.size : filteredDeadScreens.length }})
              </button>
            </div>

            <p v-if="filteredDeadScreens.length === 0" class="py-10 text-center text-slate-500">
              Không tìm thấy màn hình chết nào khớp bộ lọc.
            </p>
            <ul v-else class="space-y-1.5">
              <li
                v-for="screen in filteredDeadScreens"
                :key="`${screen.platform}:${screen.file}`"
                data-testid="dead-screen-row"
                class="rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900/70"
              >
                <div class="flex flex-wrap items-start justify-between gap-2">
                  <div class="flex min-w-0 items-start gap-2">
                    <input
                      type="checkbox"
                      :checked="selectedDeadFiles.has(`${screen.platform}:${screen.file}`)"
                      class="mt-0.5 h-3.5 w-3.5 rounded accent-rose-600"
                      @change="toggleSelectDeadScreen(`${screen.platform}:${screen.file}`)"
                    />
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <span
                          class="rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-white"
                          :class="screen.platform === 'ios' ? 'bg-slate-800' : 'bg-emerald-600'"
                        >
                          {{ screen.platform }}
                        </span>
                        <span class="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200">
                          {{ HOST_API_DEAD_SCREEN_KIND_LABELS[screen.kind] }}
                        </span>
                        <span class="font-bold text-slate-900 dark:text-slate-100">{{ screen.primaryType }}</span>
                        <span class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {{ screen.lineCount }} dòng
                        </span>
                      </div>
                      <div class="mt-0.5 break-all font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {{ screen.file }}
                      </div>
                      <div v-if="screen.apiIds.length > 0" class="mt-1.5 flex flex-wrap gap-1">
                        <button
                          v-for="apiId in screen.apiIds"
                          :key="apiId"
                          type="button"
                          data-testid="dead-screen-api-chip"
                          class="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
                          @click="selectEntryIfExists(apiId)"
                        >
                          {{ apiId }}
                        </button>
                      </div>
                    </div>
                  </div>
                  <div class="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      class="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-cyan-600 dark:hover:bg-slate-800"
                      title="Soi code màn hình"
                      @click="emitSourcePeek(screen.platform, screen.file, 1, screen.primaryType)"
                    >
                      <Code2 class="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      class="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800"
                      title="Mở trong IDE"
                      @click="openInIde(screen.file, 1)"
                    >
                      <ExternalLink class="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </li>
            </ul>
          </div>
          <p v-else-if="filteredEntries.length === 0" class="py-12 text-center text-slate-500">
            Không có endpoint nào khớp bộ lọc hiện tại.
          </p>
          <ul v-else-if="viewMode === 'flat'" class="space-y-1.5">
            <li
              v-for="entry in filteredEntries"
              :key="entry.id"
              data-testid="host-api-row"
              class="cursor-pointer rounded-xl border px-3 py-2.5 transition"
              :class="
                selectedId === entry.id
                  ? 'border-indigo-500 bg-indigo-50/70 dark:border-cyan-400 dark:bg-cyan-500/10'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-slate-700'
              "
              @click="selectedId = entry.id"
            >
              <div
                class="flex flex-wrap gap-1.5"
                :class="selectedEntry ? 'flex-col items-start' : 'items-center justify-between'"
              >
                <div class="flex min-w-0 flex-wrap items-center gap-1.5">
                  <input
                    type="checkbox"
                    data-testid="select-api-checkbox"
                    :checked="selectedIds.has(entry.id)"
                    class="h-3.5 w-3.5 rounded accent-indigo-600"
                    @click.stop
                    @change="toggleSelectEntry(entry.id)"
                  />
                  <span class="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold" :class="METHOD_BADGE_CLS[entry.method]">
                    {{ entry.method }}
                  </span>
                  <code class="font-mono font-bold break-all text-slate-900 dark:text-slate-100">
                    {{ entry.path }}
                  </code>
                  <span class="rounded border px-1.5 py-0.5 text-[10px] font-semibold" :class="STATUS_BADGE_CLS[resolveHostApiLifecycleStatus(entry)]">
                    {{ HOST_API_STATUS_LABELS[resolveHostApiLifecycleStatus(entry)] }}
                  </span>
                  <span
                    v-if="resolveHostApiDeleteSafety(entry) !== 'not_applicable'"
                    class="rounded border px-1.5 py-0.5 text-[10px] font-semibold"
                    :class="SAFETY_BADGE_CLS[resolveHostApiDeleteSafety(entry)]"
                  >
                    {{ HOST_API_SAFETY_LABELS[resolveHostApiDeleteSafety(entry)] }}
                  </span>
                  <span
                    v-if="reappearedSet.has(entry.id)"
                    class="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800 dark:bg-rose-500/20 dark:text-rose-200"
                  >
                    Xuất hiện lại
                  </span>
                </div>

                <div class="flex flex-wrap items-center gap-1">
                  <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {{ HOST_API_DOMAIN_LABELS[entry.domain] }}
                  </span>
                  <span
                    v-if="entry.ios"
                    class="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-white"
                  >
                    iOS: {{ entry.ios.detectedStatus }} ({{ entry.ios.callerCount }})
                  </span>
                  <span
                    v-if="entry.android"
                    class="rounded bg-emerald-600 px-1.5 py-0.5 font-mono text-[10px] text-white"
                  >
                    AND: {{ entry.android.detectedStatus }} ({{ entry.android.callerCount }})
                  </span>
                  <span
                    v-if="entry.ios?.isDeadWrapper || entry.android?.isDeadWrapper"
                    class="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-200"
                  >
                    Dead wrapper?
                  </span>
                  <span
                    v-if="entry.ios?.ambiguousSymbol || entry.android?.ambiguousSymbol"
                    class="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-semibold text-orange-800 dark:bg-orange-500/20 dark:text-orange-200"
                  >
                    Trùng tên
                  </span>
                  <span
                    v-if="hasUnreachableActiveChain(entry)"
                    class="rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200"
                  >
                    Màn hình ẩn
                  </span>
                  <span
                    v-if="taskRefForEntry(entry).key || liveTaskForEntry(entry)"
                    class="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                    :class="
                      liveTaskForEntry(entry)?.boardStatus
                        ? VBM_STATUS_CLS[liveTaskForEntry(entry)!.boardStatus!]
                        : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                    "
                  >
                    <span>{{ liveTaskForEntry(entry)?.key ?? taskRefForEntry(entry).key ?? 'VbM' }}</span>
                    <span v-if="liveTaskForEntry(entry)?.boardStatus">
                      · {{ VBM_STATUS_LABELS[liveTaskForEntry(entry)!.boardStatus!] }}
                    </span>
                  </span>
                  <span
                    v-if="isHostApiDoneTaskStale(entry, liveTaskForEntry(entry))"
                    data-testid="host-api-stale-done-badge"
                    class="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white"
                  >
                    ⚠️ Task Done nhưng API vẫn còn
                  </span>
                  <span v-if="entry.flowNodeIds.length > 0" class="text-[10px] text-indigo-600 dark:text-cyan-300">
                    {{ entry.flowNodeIds.length }} Flow node
                  </span>
                  <span v-if="entry.triage && entry.triage.cleanupStage !== 'none'" class="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                    {{ HOST_API_CLEANUP_LABELS[entry.triage.cleanupStage] }}
                  </span>
                </div>
              </div>
            </li>
          </ul>
          <div v-else class="space-y-2">
            <div
              v-for="(group, gIdx) in fileGroups"
              :key="group.key"
              class="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/80"
            >
              <div class="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
                <div class="flex min-w-0 items-center gap-2">
                  <input
                    type="checkbox"
                    :data-testid="`select-file-group-${gIdx}`"
                    :checked="isGroupFullySelected(group.entries)"
                    class="h-3.5 w-3.5 rounded accent-indigo-600"
                    title="Chọn cả file"
                    @change="toggleSelectGroup(group.entries, ($event.target as HTMLInputElement).checked)"
                  />
                  <button
                    type="button"
                    class="flex min-w-0 items-center gap-1.5 text-left"
                    @click="toggleCollapseFile(group.key)"
                  >
                    <ChevronRight v-if="collapsedFiles.has(group.key)" class="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <ChevronDown v-else class="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span
                      class="shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-white"
                      :class="group.platform === 'ios' ? 'bg-slate-800' : 'bg-emerald-600'"
                    >
                      {{ group.platform }}
                    </span>
                    <code class="truncate font-mono text-[11px] font-bold text-slate-900 dark:text-slate-100" :title="group.file">
                      {{ group.file }}
                    </code>
                  </button>
                </div>
                <div class="flex shrink-0 items-center gap-1 text-[10px] font-semibold">
                  <span v-if="group.unusedCount + group.commentedCount > 0" class="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">
                    {{ group.unusedCount + group.commentedCount }} thừa
                  </span>
                  <span v-if="group.safeNowCount > 0" class="rounded bg-rose-100 px-1.5 py-0.5 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200">
                    {{ group.safeNowCount }} an toàn xóa
                  </span>
                  <span class="rounded bg-slate-200 px-1.5 py-0.5 text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                    {{ group.entries.length }} API
                  </span>
                </div>
              </div>
              <ul v-if="!collapsedFiles.has(group.key)" class="divide-y divide-slate-100 dark:divide-slate-800/80">
                <li
                  v-for="entry in group.entries"
                  :key="`${group.key}:${entry.id}`"
                  data-testid="host-api-row"
                  class="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-3 py-2 transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  :class="selectedId === entry.id ? 'bg-indigo-50/70 dark:bg-cyan-500/10' : ''"
                  @click="selectedId = entry.id"
                >
                  <div class="flex min-w-0 flex-wrap items-center gap-1.5">
                    <input
                      type="checkbox"
                      :checked="selectedIds.has(entry.id)"
                      class="h-3.5 w-3.5 rounded accent-indigo-600"
                      @click.stop
                      @change="toggleSelectEntry(entry.id)"
                    />
                    <span class="rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold" :class="METHOD_BADGE_CLS[entry.method]">
                      {{ entry.method }}
                    </span>
                    <code class="font-mono text-[11px] font-semibold break-all text-slate-800 dark:text-slate-200">
                      {{ entry.path }}
                    </code>
                  </div>
                  <div class="flex items-center gap-1 text-[10px]">
                    <span
                      v-if="hasUnreachableActiveChain(entry)"
                      class="rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200"
                    >
                      Màn hình ẩn
                    </span>
                    <span class="rounded border px-1.5 py-0.5 font-semibold" :class="STATUS_BADGE_CLS[resolveHostApiLifecycleStatus(entry)]">
                      {{ entry[group.platform]?.detectedStatus ?? resolveHostApiLifecycleStatus(entry) }}
                    </span>
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <aside
          v-if="selectedEntry"
          class="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto border-l border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold" :class="METHOD_BADGE_CLS[selectedEntry.method]">
                  {{ selectedEntry.method }}
                </span>
                <span class="rounded border px-1.5 py-0.5 text-[10px] font-semibold" :class="STATUS_BADGE_CLS[resolveHostApiLifecycleStatus(selectedEntry)]">
                  {{ HOST_API_STATUS_LABELS[resolveHostApiLifecycleStatus(selectedEntry)] }}
                </span>
                <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {{ HOST_API_DOMAIN_LABELS[selectedEntry.domain] }}
                </span>
                <span v-if="selectedEntry.lastSeenAt" class="text-[10px] text-slate-400">
                  Last seen: {{ selectedEntry.lastSeenAt }}
                </span>
              </div>
              <code class="mt-1.5 block font-mono text-sm font-bold break-all text-slate-900 dark:text-slate-100">
                {{ selectedEntry.path }}
              </code>
            </div>
            <button
              type="button"
              class="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              @click="selectedId = null"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <div
            v-if="reappearedSet.has(selectedEntry.id)"
            class="rounded-lg border border-rose-300 bg-rose-50 p-2.5 text-[11px] text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
          >
            Endpoint này vừa xuất hiện lại trong source (hoặc vẫn đang bị override <code>removed</code>).
          </div>

          <div
            v-if="isHostApiDoneTaskStale(selectedEntry, liveTaskForEntry(selectedEntry))"
            class="rounded-lg border border-rose-400 bg-rose-100 p-2.5 text-[11px] font-semibold text-rose-900 dark:border-rose-500/60 dark:bg-rose-950/50 dark:text-rose-200"
          >
            ⚠️ Task VBot Work ({{ liveTaskForEntry(selectedEntry)?.key ?? taskRefForEntry(selectedEntry).key ?? 'VbM' }}) đã <strong>Done</strong> nhưng endpoint vẫn còn trong source!
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="create-cleanup-task-btn"
              class="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-500"
              @click="createCleanupTask"
            >
              <Wrench class="h-3.5 w-3.5" />
              Tạo task VBot Work dọn API
            </button>
            <a
              v-if="selectedEntry.triage?.vbotWorkTaskUrl && isSafeHttpUrl(selectedEntry.triage.vbotWorkTaskUrl)"
              :href="selectedEntry.triage.vbotWorkTaskUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1 rounded-lg border border-cyan-300 bg-cyan-50 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-800 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-200"
            >
              Mở task
              <ExternalLink class="h-3 w-3" />
            </a>

            <div v-if="selectedEntry.flowNodeIds.length > 0" class="flex flex-wrap items-center gap-1.5 pl-1">
              <span class="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Flow Node:</span>
              <button
                v-for="(nid, idx) in selectedEntry.flowNodeIds"
                :key="nid"
                type="button"
                :data-testid="`jump-flow-node-${idx}`"
                class="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-800 hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25"
                @click="emit('jumpToNode', nid)"
              >
                {{ nid }}
                <ExternalLink class="h-2.5 w-2.5" />
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <div
              v-for="plat in (['ios', 'android'] as const)"
              :key="plat"
              class="flex min-w-0 flex-col space-y-2 rounded-xl border border-slate-200 bg-slate-50/40 p-3 dark:border-slate-800 dark:bg-slate-950/35"
            >
              <div class="flex flex-wrap items-center justify-between gap-1.5">
                <h4
                  class="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white"
                  :class="plat === 'ios' ? 'bg-slate-800' : 'bg-emerald-600'"
                >
                  {{ plat === 'ios' ? 'VBot-iOS' : 'VBot-Android' }}
                </h4>
                <span v-if="selectedEntry[plat]" class="text-[10.5px] font-medium text-slate-600 dark:text-slate-300">
                  {{ selectedEntry[plat]!.detectedStatus }} · {{ selectedEntry[plat]!.callerCount }} active ·
                  {{ selectedEntry[plat]!.commentedCallerCount }} commented
                </span>
                <span v-else class="text-[10.5px] text-slate-400">Không khai báo</span>
              </div>

              <template v-if="selectedEntry[plat]">
                <div
                  v-if="selectedEntry[plat]!.reachability === 'unreachable_chain'"
                  data-testid="unreachable-reason-callout"
                  class="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-[10.5px] text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
                >
                  <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <div class="min-w-0">
                    <div class="font-bold">Nghi màn hình ẩn / không reachable</div>
                    <div class="mt-0.5 break-words">
                      {{ selectedEntry[plat]!.unreachableReason ?? 'Không tìm thấy đường dẫn tĩnh từ entry point.' }}
                    </div>
                    <div class="mt-0.5 text-[10px] opacity-80">
                      Phân tích tĩnh tham khảo — kiểm tra kỹ trước khi xóa.
                    </div>
                  </div>
                </div>
                <div class="space-y-1.5">
                  <div class="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Khai báo ({{ selectedEntry[plat]!.declarations.length }})
                  </div>
                  <div
                    v-for="(decl, idx) in selectedEntry[plat]!.declarations"
                    :key="`${decl.file}:${decl.line}`"
                    class="flex items-start justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div class="min-w-0 font-mono text-[10.5px]">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <span class="font-bold text-slate-900 dark:text-slate-100">{{ decl.symbol }}</span>
                        <span v-if="decl.isCommented" class="rounded bg-violet-100 px-1 py-0.5 text-[9.5px] font-semibold text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                          commented
                        </span>
                      </div>
                      <div
                        class="mt-0.5 break-all text-[10px] text-slate-500 dark:text-slate-400"
                        :title="`${decl.file}:${decl.line}`"
                      >
                        {{ decl.file }}:{{ decl.line }}
                      </div>
                    </div>
                    <div class="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        :data-testid="`peek-decl-${plat}-${idx}`"
                        class="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-cyan-600 dark:hover:bg-slate-800"
                        title="Soi code đúng dòng"
                        @click="emitSourcePeek(plat, decl.file, decl.line, decl.symbol)"
                      >
                        <Code2 class="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        :data-testid="`ide-decl-${plat}-${idx}`"
                        class="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800"
                        title="Mở trong IDE đúng dòng"
                        @click="openInIde(decl.file, decl.line)"
                      >
                        <ExternalLink class="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                <div v-if="selectedEntry[plat]!.callers.length > 0" class="space-y-1.5 pt-1">
                  <div class="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Callers ({{ selectedEntry[plat]!.callers.length }}/{{ selectedEntry[plat]!.callerCount }})
                  </div>
                  <div class="max-h-72 space-y-1.5 overflow-y-auto pr-0.5">
                    <div
                      v-for="caller in selectedEntry[plat]!.callers"
                      :key="`${caller.file}:${caller.line}`"
                      class="flex items-start justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div class="min-w-0 flex-1">
                        <div
                          class="break-all font-mono text-[10px] font-medium text-slate-700 dark:text-slate-200"
                          :title="`${caller.file}:${caller.line}`"
                        >
                          {{ caller.file }}:{{ caller.line }}
                        </div>
                        <pre class="mt-0.5 font-mono text-[10px] whitespace-pre-wrap break-all text-slate-500 dark:text-slate-400">{{ caller.snippet }}</pre>
                      </div>
                      <div class="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-cyan-500 dark:hover:bg-slate-800"
                          title="Soi code đúng dòng"
                          @click="emitSourcePeek(plat, caller.file, caller.line)"
                        >
                          <Code2 class="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-indigo-500 dark:hover:bg-slate-800"
                          title="Mở trong IDE đúng dòng"
                          @click="openInIde(caller.file, caller.line)"
                        >
                          <ExternalLink class="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                <p v-else class="pt-1 text-[10.5px] italic text-slate-400">
                  Không tìm thấy caller active nào.
                </p>
              </template>
            </div>
          </div>

          <div class="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <h4 class="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
              <Trash2 class="h-3.5 w-3.5" />
              Quản lý Triage (lưu draft cục bộ)
            </h4>
            <div class="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              <label class="block space-y-0.5">
                <span class="text-[10px] text-slate-500">Trạng thái ghi đè</span>
                <select
                  v-model="editOverride"
                  data-testid="triage-override-select"
                  class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="auto">Tự động theo kết quả quét</option>
                  <option value="keep_exception">Ngoại lệ / Giữ lại</option>
                  <option value="removed">Đã xóa</option>
                </select>
              </label>
              <label class="block space-y-0.5">
                <span class="text-[10px] text-slate-500">Giai đoạn dọn dẹp</span>
                <select
                  v-model="editStage"
                  class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option v-for="c in CLEANUP_KEYS" :key="c" :value="c">
                    {{ HOST_API_CLEANUP_LABELS[c] }}
                  </option>
                </select>
              </label>
              <label class="block space-y-0.5">
                <span class="text-[10px] text-slate-500">Owner</span>
                <input v-model="editOwner" type="text" class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900" />
              </label>
              <label class="block space-y-0.5">
                <span class="text-[10px] text-slate-500">Target release</span>
                <input v-model="editRelease" type="text" class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900" />
              </label>
              <label class="block space-y-0.5">
                <span class="text-[10px] text-slate-500">Link task VBot Work (http/https)</span>
                <input v-model="editTaskUrl" type="url" placeholder="https://work.vpmedia.vn/..." class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900" />
              </label>
              <label class="block space-y-0.5">
                <span class="text-[10px] text-slate-500">Ngày rà soát (YYYY-MM-DD)</span>
                <input v-model="editVerifiedAt" type="text" placeholder="2026-12-29" class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900" />
              </label>
              <label class="block space-y-0.5 md:col-span-2">
                <span class="text-[10px] text-slate-500">Lý do</span>
                <input v-model="editReason" type="text" class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900" />
              </label>
              <label class="block space-y-0.5 md:col-span-2">
                <span class="text-[10px] text-slate-500">Ghi chú</span>
                <textarea v-model="editNotes" rows="2" class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900" />
              </label>
            </div>
            <p v-if="triageError" class="text-[11px] font-semibold text-rose-600">{{ triageError }}</p>
            <div class="flex justify-end">
              <button
                type="button"
                data-testid="triage-save-draft-btn"
                class="rounded-lg bg-slate-900 px-4 py-1.5 font-semibold text-white hover:bg-slate-800 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
                @click="applyTriageDraft"
              >
                Cập nhật nháp triage
              </button>
            </div>
          </div>
        </aside>
      </div>
    </template>
  </div>
</template>

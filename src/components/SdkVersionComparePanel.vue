<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCode2,
  FileText,
  GitMerge,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  AlertTriangle,
} from 'lucide-vue-next';
import { downloadTextFile } from '../core/downloadHelper';
import {
  SDK_FLOW_CATEGORY_LABELS,
  SDK_MERGE_RISK_LABELS,
  SDK_MERGE_STATUS_LABELS,
  SDK_MERGE_STRATEGY_LABELS,
  SDK_SNAPSHOT_ERA_LABELS,
  SDK_SNAPSHOT_FLOW_STATUS_LABELS,
} from '../core/sdkEngine';
import {
  compareSdkSnapshots,
  computeMergePlanSummary,
  exportSdkDiffMarkdown,
  exportSdkMergeBlueprintMarkdown,
  resolveDefaultSnapshotPair,
  type SdkFlowDiffKind,
} from '../core/sdkVersionDiff';
import type { SourcePeekLaunchContext } from '../core/sourcePeekClient';
import { detectCodeRefPlatform } from '../core/workspaceSettings';
import type {
  SdkMergeDecision,
  SdkMergeRisk,
  SdkMergeStatus,
  SdkMergeStrategy,
  SdkPackage,
  SdkSnapshotFlowStatus,
  SdkVersionSnapshot,
} from '../data/sdkSchema';
import { useToast } from '../composables/useToast';

const props = defineProps<{
  sdk: SdkPackage;
}>();

const emit = defineEmits<{
  addSnapshot: [];
  editSnapshot: [snapshot: SdkVersionSnapshot];
  deleteSnapshot: [snapshotId: string];
  openSourcePeek: [context: SourcePeekLaunchContext];
  saveMergeDecision: [decision: SdkMergeDecision];
  deleteMergeDecision: [flowId: string];
}>();

const { pushToast } = useToast();

const baseId = ref('');
const targetId = ref('');
const onlyChanged = ref(false);
const onlyUndecided = ref(false);

const editingDecisionFlowId = ref<string | null>(null);
const draftStrategy = ref<SdkMergeStrategy>('hybrid');
const draftRisk = ref<SdkMergeRisk>('medium');
const draftStatus = ref<SdkMergeStatus>('planned');
const draftRationale = ref('');
const draftActionsText = ref('');
const draftOwner = ref('');

const MERGE_STRATEGY_ORDER: SdkMergeStrategy[] = [
  'keep_base',
  'take_target',
  'hybrid',
  'drop',
  'undecided',
];

const mergeDecisionMap = computed(() => {
  const map = new Map<string, SdkMergeDecision>();
  for (const dec of props.sdk.mergeDecisions) {
    map.set(dec.flowId, dec);
  }
  return map;
});

const syncDefaultSnapshots = () => {
  const pair = resolveDefaultSnapshotPair(props.sdk);
  if (pair) {
    baseId.value = pair.baseId;
    targetId.value = pair.targetId;
  } else {
    baseId.value = props.sdk.versionSnapshots[0]?.id ?? '';
    targetId.value = props.sdk.versionSnapshots[0]?.id ?? '';
  }
};

watch(
  () => [props.sdk.id, props.sdk.versionSnapshots.length] as const,
  () => {
    const validIds = new Set(props.sdk.versionSnapshots.map((s) => s.id));
    if (!validIds.has(baseId.value) || !validIds.has(targetId.value)) {
      syncDefaultSnapshots();
    }
    editingDecisionFlowId.value = null;
  },
  { immediate: true },
);

const report = computed(() => {
  if (!baseId.value || !targetId.value) return null;
  return compareSdkSnapshots(props.sdk, baseId.value, targetId.value);
});

const mergeSummary = computed(() =>
  report.value
    ? computeMergePlanSummary(report.value.items, props.sdk.mergeDecisions)
    : null,
);

const visibleItems = computed(() => {
  if (!report.value) return [];
  return report.value.items.filter((item) => {
    if (onlyChanged.value && item.change === 'unchanged') return false;
    if (onlyUndecided.value) {
      const dec = mergeDecisionMap.value.get(item.flowId);
      if (dec && dec.strategy !== 'undecided') return false;
    }
    return true;
  });
});

const legacySnapshot = computed(() =>
  props.sdk.versionSnapshots.find((s) => s.era === 'legacy'),
);
const previousSnapshot = computed(() =>
  props.sdk.versionSnapshots.find((s) => s.era === 'previous'),
);
const referenceSnapshot = computed(() =>
  props.sdk.versionSnapshots.find((s) => s.era === 'reference'),
);
const currentSnapshot = computed(
  () =>
    props.sdk.versionSnapshots.find((s) => s.era === 'current') ??
    props.sdk.versionSnapshots[props.sdk.versionSnapshots.length - 1],
);

const selectedTargetSnapshot = computed(
  () => props.sdk.versionSnapshots.find((s) => s.id === targetId.value) ?? null,
);

const swapSnapshots = () => {
  const prevBase = baseId.value;
  baseId.value = targetId.value;
  targetId.value = prevBase;
};

const applyPreset = (preset: 'prev_current' | 'legacy_current' | 'ref_current') => {
  if (!currentSnapshot.value) return;
  targetId.value = currentSnapshot.value.id;
  if (preset === 'legacy_current' && legacySnapshot.value) {
    baseId.value = legacySnapshot.value.id;
  } else if (preset === 'ref_current' && referenceSnapshot.value) {
    baseId.value = referenceSnapshot.value.id;
  } else if (previousSnapshot.value) {
    baseId.value = previousSnapshot.value.id;
  }
};

const handleExportDiffMd = () => {
  if (!report.value) return;
  const md = exportSdkDiffMarkdown(props.sdk, report.value);
  downloadTextFile(`sdk-diff-${props.sdk.id}-${report.value.base.id}-vs-${report.value.target.id}.md`, md);
  pushToast('Đã xuất báo cáo so sánh SDK (.md)', 'success');
};

const handleExportMergeBlueprintMd = () => {
  if (!report.value) return;
  const md = exportSdkMergeBlueprintMarkdown(
    props.sdk,
    report.value,
    props.sdk.mergeDecisions,
  );
  downloadTextFile(
    `sdk-merge-blueprint-${props.sdk.id}-${report.value.base.version}-vs-${report.value.target.version}.md`,
    md,
  );
  pushToast('Đã xuất Đặc tả Kế hoạch Gộp SDK (.md)', 'success');
};

const quickSelectStrategy = (
  flowId: string,
  flowTitle: string,
  strategy: SdkMergeStrategy,
) => {
  const existing = mergeDecisionMap.value.get(flowId);
  const nextDecision: SdkMergeDecision = {
    flowId,
    strategy,
    risk: existing?.risk ?? (strategy === 'hybrid' ? 'medium' : 'low'),
    status: existing?.status ?? 'planned',
    rationale:
      existing?.rationale ||
      `Chốt phương án "${SDK_MERGE_STRATEGY_LABELS[strategy]}" cho luồng ${flowTitle}.`,
    actionItems: existing?.actionItems ?? [],
    ...(existing?.owner ? { owner: existing.owner } : {}),
  };
  emit('saveMergeDecision', nextDecision);
};

const toggleDecisionEditor = (flowId: string, flowTitle: string) => {
  if (editingDecisionFlowId.value === flowId) {
    editingDecisionFlowId.value = null;
    return;
  }
  const existing = mergeDecisionMap.value.get(flowId);
  editingDecisionFlowId.value = flowId;
  draftStrategy.value = existing?.strategy ?? 'hybrid';
  draftRisk.value = existing?.risk ?? 'medium';
  draftStatus.value = existing?.status ?? 'planned';
  draftRationale.value =
    existing?.rationale ?? `Chốt hướng gộp cho luồng ${flowTitle}.`;
  draftActionsText.value = (existing?.actionItems ?? []).join('\n');
  draftOwner.value = existing?.owner ?? '';
};

const submitDecisionEditor = (flowId: string) => {
  const rationale = draftRationale.value.trim();
  if (!rationale) {
    pushToast('Vui lòng nhập lý do / hướng gộp cho luồng này.', 'error');
    return;
  }
  const actionItems = draftActionsText.value
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  emit('saveMergeDecision', {
    flowId,
    strategy: draftStrategy.value,
    risk: draftRisk.value,
    status: draftStatus.value,
    rationale,
    actionItems,
    ...(draftOwner.value.trim() ? { owner: draftOwner.value.trim() } : {}),
  });
  editingDecisionFlowId.value = null;
};

const strategyBtnClass = (strategy: SdkMergeStrategy, active: boolean) => {
  if (!active) {
    return 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800';
  }
  if (strategy === 'keep_base') {
    return 'border-indigo-500 bg-indigo-600 text-white dark:border-indigo-400 dark:bg-indigo-500';
  }
  if (strategy === 'take_target') {
    return 'border-emerald-500 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950';
  }
  if (strategy === 'hybrid') {
    return 'border-cyan-500 bg-cyan-600 text-white dark:border-cyan-400 dark:bg-cyan-500 dark:text-slate-950';
  }
  if (strategy === 'drop') {
    return 'border-rose-500 bg-rose-600 text-white dark:border-rose-400 dark:bg-rose-500';
  }
  return 'border-slate-500 bg-slate-700 text-white dark:bg-slate-600';
};

const riskBadgeClass = (risk: SdkMergeRisk) => {
  if (risk === 'high') return 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300';
  if (risk === 'medium') return 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300';
  return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300';
};

const triggerSourcePeek = (codeRef: string, title: string) => {
  const plat = detectCodeRefPlatform(codeRef);
  emit('openSourcePeek', {
    title,
    ...(plat === 'android'
      ? { androidRef: codeRef, androidRefs: [codeRef] }
      : { iosRef: codeRef, iosRefs: [codeRef] }),
  });
};

const diffBadgeClass = (kind: SdkFlowDiffKind) => {
  if (kind === 'added') {
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300';
  }
  if (kind === 'changed') {
    return 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300';
  }
  if (kind === 'removed') {
    return 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300';
  }
  return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400';
};

const diffLabel = (kind: SdkFlowDiffKind) => {
  if (kind === 'added') return 'Thêm mới';
  if (kind === 'changed') return 'Thay đổi logic';
  if (kind === 'removed') return 'Đã gỡ bỏ';
  return 'Không đổi';
};

const specStatusClass = (status: SdkSnapshotFlowStatus) => {
  if (status === 'supported') {
    return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300';
  }
  if (status === 'partial') {
    return 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300';
  }
  if (status === 'removed') {
    return 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300';
  }
  return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400';
};
</script>

<template>
  <div class="space-y-4">
    <!-- Empty / < 2 snapshots -->
    <div
      v-if="props.sdk.versionSnapshots.length < 2"
      class="space-y-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-6 text-center dark:border-slate-700 dark:bg-slate-900/30"
    >
      <p class="text-xs text-slate-600 dark:text-slate-300">
        Cần ít nhất 2 mốc phiên bản (Snapshot) để so sánh trực tiếp luồng và logic cho {{ props.sdk.name }}.
      </p>
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
        @click="emit('addSnapshot')"
      >
        <Plus class="h-3.5 w-3.5" />
        Thêm mốc phiên bản
      </button>
    </div>

    <template v-else-if="report">
      <!-- Selector & Quick Presets -->
      <div class="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
        <div class="grid grid-cols-1 gap-2.5 md:grid-cols-11 md:items-end">
          <label class="block text-xs md:col-span-5">
            <span class="font-semibold text-slate-600 dark:text-slate-300">Bản trước (Base)</span>
            <select
              v-model="baseId"
              class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option v-for="snap in props.sdk.versionSnapshots" :key="snap.id" :value="snap.id">
                {{ snap.label }} ({{ SDK_SNAPSHOT_ERA_LABELS[snap.era] }})
              </option>
            </select>
          </label>

          <div class="flex justify-center md:col-span-1">
            <button
              type="button"
              title="Đảo chiều so sánh"
              class="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              @click="swapSnapshots"
            >
              <ArrowLeftRight class="h-3.5 w-3.5" />
            </button>
          </div>

          <label class="block text-xs md:col-span-5">
            <span class="font-semibold text-slate-600 dark:text-slate-300">Bản mới (Target)</span>
            <select
              v-model="targetId"
              class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option v-for="snap in props.sdk.versionSnapshots" :key="snap.id" :value="snap.id">
                {{ snap.label }} ({{ SDK_SNAPSHOT_ERA_LABELS[snap.era] }})
              </option>
            </select>
          </label>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              v-if="previousSnapshot && currentSnapshot"
              type="button"
              class="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25 dark:hover:text-cyan-200"
              @click="applyPreset('prev_current')"
            >
              {{ previousSnapshot.version }} ↔ {{ currentSnapshot.version }}
            </button>
            <button
              v-if="referenceSnapshot && currentSnapshot"
              type="button"
              class="rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25 dark:hover:text-sky-200"
              @click="applyPreset('ref_current')"
            >
              Public gốc ↔ Hiện tại
            </button>
            <button
              v-if="legacySnapshot && currentSnapshot"
              type="button"
              class="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25 dark:hover:text-amber-200"
              @click="applyPreset('legacy_current')"
            >
              Legacy Linphone ↔ Hiện tại
            </button>
            <label class="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <input v-model="onlyChanged" type="checkbox" class="rounded" />
              <span>Chỉ hiện luồng có thay đổi</span>
            </label>
            <label class="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <input v-model="onlyUndecided" type="checkbox" class="rounded" />
              <span>Chỉ hiện mục chưa chốt</span>
            </label>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-md border border-cyan-300 bg-cyan-50 px-2.5 py-1 text-[11px] font-semibold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-200 dark:hover:bg-cyan-500/25 dark:hover:text-cyan-100"
              @click="handleExportMergeBlueprintMd"
            >
              <GitMerge class="h-3 w-3" />
              Xuất Đặc tả gộp (.md)
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              @click="handleExportDiffMd"
            >
              <FileText class="h-3 w-3" />
              Xuất Diff .md
            </button>
            <button
              v-if="selectedTargetSnapshot"
              type="button"
              title="Sửa mốc Target đang chọn"
              class="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              @click="emit('editSnapshot', selectedTargetSnapshot)"
            >
              <Pencil class="h-3 w-3" />
              Sửa mốc
            </button>
            <button
              v-if="selectedTargetSnapshot && props.sdk.versionSnapshots.length > 2"
              type="button"
              title="Xóa mốc Target đang chọn"
              class="inline-flex items-center rounded-md border border-rose-200 bg-white p-1 text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-slate-800 dark:text-rose-400 dark:hover:bg-rose-500/20"
              @click="emit('deleteSnapshot', selectedTargetSnapshot.id)"
            >
              <Trash2 class="h-3 w-3" />
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
              @click="emit('addSnapshot')"
            >
              <Plus class="h-3 w-3" />
              Thêm mốc
            </button>
          </div>
        </div>
      </div>

      <!-- Diff KPI Strip -->
      <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div class="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 dark:border-emerald-500/30 dark:bg-emerald-500/10">
          <div class="text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300">Luồng thêm mới</div>
          <div class="font-mono text-lg font-bold text-emerald-800 dark:text-emerald-200">{{ report.counts.added }}</div>
        </div>
        <div class="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 dark:border-amber-500/30 dark:bg-amber-500/10">
          <div class="text-[10.5px] font-semibold text-amber-800 dark:text-amber-300">Thay đổi logic</div>
          <div class="font-mono text-lg font-bold text-amber-900 dark:text-amber-200">{{ report.counts.changed }}</div>
        </div>
        <div class="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 dark:border-rose-500/30 dark:bg-rose-500/10">
          <div class="text-[10.5px] font-semibold text-rose-700 dark:text-rose-300">Đã gỡ bỏ</div>
          <div class="font-mono text-lg font-bold text-rose-800 dark:text-rose-200">{{ report.counts.removed }}</div>
        </div>
        <div class="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900/60">
          <div class="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">Không đổi</div>
          <div class="font-mono text-lg font-bold text-slate-800 dark:text-slate-200">{{ report.counts.unchanged }}</div>
        </div>
      </div>

      <!-- Merge Blueprint Progress Strip -->
      <div
        v-if="mergeSummary"
        class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-200/80 bg-cyan-50/50 px-3.5 py-2.5 text-[11px] dark:border-cyan-500/30 dark:bg-cyan-950/20"
      >
        <div class="flex items-center gap-1.5 font-bold text-cyan-800 dark:text-cyan-200">
          <GitMerge class="h-3.5 w-3.5 shrink-0" />
          <span>Kế hoạch gộp bản SDK tốt nhất ({{ mergeSummary.total - mergeSummary.undecided }}/{{ mergeSummary.total }} luồng đã chốt):</span>
        </div>
        <div class="flex flex-wrap items-center gap-1.5 font-semibold">
          <span class="rounded bg-indigo-100 px-2 py-0.5 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200">
            Giữ bản cũ: {{ mergeSummary.keepBase }}
          </span>
          <span class="rounded bg-emerald-100 px-2 py-0.5 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200">
            Lấy bản mới: {{ mergeSummary.takeTarget }}
          </span>
          <span class="rounded bg-cyan-100 px-2 py-0.5 text-cyan-900 dark:bg-cyan-500/20 dark:text-cyan-200">
            Gộp cả hai: {{ mergeSummary.hybrid }}
          </span>
          <span
            v-if="mergeSummary.drop > 0"
            class="rounded bg-rose-100 px-2 py-0.5 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200"
          >
            Loại bỏ: {{ mergeSummary.drop }}
          </span>
          <span
            v-if="mergeSummary.undecided > 0"
            class="rounded bg-slate-200 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            Chưa chốt: {{ mergeSummary.undecided }}
          </span>
          <span
            v-if="mergeSummary.highRisk > 0"
            class="rounded bg-rose-100 px-2 py-0.5 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200"
          >
            Rủi ro cao: {{ mergeSummary.highRisk }}
          </span>
        </div>
      </div>

      <!-- Architecture Overview Side-by-Side -->
      <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div class="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[10.5px] font-bold text-slate-500 uppercase">Bản trước</span>
            <span class="font-mono text-[10.5px] text-slate-500">{{ report.base.releaseDate }}</span>
          </div>
          <div class="mt-0.5 text-xs font-bold text-slate-900 dark:text-white">{{ report.base.label }}</div>
          <div class="mt-0.5 font-mono text-[11px] text-indigo-700 dark:text-cyan-300">{{ report.base.engine }}</div>
          <p class="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300">{{ report.base.summary }}</p>
          <ul v-if="report.base.architectureNotes.length > 0" class="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-slate-500 dark:text-slate-400">
            <li v-for="n in report.base.architectureNotes" :key="n">{{ n }}</li>
          </ul>
        </div>

        <div class="rounded-xl border border-emerald-200 bg-emerald-50/20 p-3.5 dark:border-emerald-500/30 dark:bg-emerald-950/15">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[10.5px] font-bold text-emerald-700 uppercase dark:text-emerald-300">Bản mới</span>
            <span class="font-mono text-[10.5px] text-slate-500">{{ report.target.releaseDate }}</span>
          </div>
          <div class="mt-0.5 text-xs font-bold text-slate-900 dark:text-white">{{ report.target.label }}</div>
          <div class="mt-0.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">{{ report.target.engine }}</div>
          <p class="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300">{{ report.target.summary }}</p>
          <ul v-if="report.target.architectureNotes.length > 0" class="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-slate-600 dark:text-slate-300">
            <li v-for="n in report.target.architectureNotes" :key="n">{{ n }}</li>
          </ul>
        </div>
      </div>

      <!-- Per-Flow Side-by-Side Comparison -->
      <div class="space-y-3">
        <div
          v-for="item in visibleItems"
          :key="item.flowId"
          class="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/50"
        >
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900/50">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-bold text-slate-900 dark:text-white">
                {{ item.flowTitle }}
              </span>
              <span
                v-if="item.category"
                class="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                {{ SDK_FLOW_CATEGORY_LABELS[item.category] }}
              </span>
            </div>
            <span
              class="rounded-full px-2 py-0.5 text-[10.5px] font-bold"
              :class="diffBadgeClass(item.change)"
            >
              {{ diffLabel(item.change) }}
            </span>
          </div>

          <div class="grid grid-cols-1 divide-y divide-slate-200 md:grid-cols-2 md:divide-x md:divide-y-0 dark:divide-slate-800">
            <!-- Left: Base -->
            <div class="space-y-2 p-3.5">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[10.5px] font-bold text-slate-500 uppercase">
                  {{ report.base.version }}
                </span>
                <span
                  v-if="item.baseSpec"
                  class="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                  :class="specStatusClass(item.baseSpec.status)"
                >
                  {{ SDK_SNAPSHOT_FLOW_STATUS_LABELS[item.baseSpec.status] }}
                </span>
              </div>

              <template v-if="item.baseSpec">
                <p class="text-xs font-medium text-slate-800 dark:text-slate-200">
                  {{ item.baseSpec.mechanism }}
                </p>
                <ol v-if="item.baseSpec.steps.length > 0" class="list-decimal space-y-0.5 pl-4 text-[11px] text-slate-600 dark:text-slate-400">
                  <li v-for="st in item.baseSpec.steps" :key="st">{{ st }}</li>
                </ol>
                <div
                  v-if="item.baseSpec.limitations.length > 0"
                  class="rounded-md border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/12 dark:text-rose-200"
                >
                  <div class="flex items-center gap-1 font-bold">
                    <AlertTriangle class="h-3 w-3 shrink-0" />
                    Hạn chế / Lỗi ở bản trước:
                  </div>
                  <ul class="mt-0.5 list-disc space-y-0.5 pl-4">
                    <li v-for="lim in item.baseSpec.limitations" :key="lim">{{ lim }}</li>
                  </ul>
                </div>
              </template>
              <p v-else class="text-xs italic text-slate-400">
                Luồng này chưa tồn tại ở bản trước.
              </p>
            </div>

            <!-- Right: Target -->
            <div class="space-y-2 p-3.5">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[10.5px] font-bold text-emerald-700 uppercase dark:text-emerald-300">
                  {{ report.target.version }}
                </span>
                <span
                  v-if="item.targetSpec"
                  class="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                  :class="specStatusClass(item.targetSpec.status)"
                >
                  {{ SDK_SNAPSHOT_FLOW_STATUS_LABELS[item.targetSpec.status] }}
                </span>
              </div>

              <template v-if="item.targetSpec">
                <p class="text-xs font-medium text-slate-800 dark:text-slate-200">
                  {{ item.targetSpec.mechanism }}
                </p>
                <ol v-if="item.targetSpec.steps.length > 0" class="list-decimal space-y-0.5 pl-4 text-[11px] text-slate-600 dark:text-slate-300">
                  <li v-for="st in item.targetSpec.steps" :key="st">{{ st }}</li>
                </ol>

                <div v-if="item.addedGuards.length > 0" class="flex flex-wrap items-center gap-1">
                  <span class="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                    <ShieldCheck class="h-3 w-3" />
                    Guard mới:
                  </span>
                  <span
                    v-for="g in item.addedGuards"
                    :key="g"
                    class="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200"
                  >
                    + {{ g }}
                  </span>
                </div>

                <div v-if="item.addedMethods.length > 0" class="flex flex-wrap items-center gap-1">
                  <span class="text-[10px] font-bold text-indigo-700 dark:text-cyan-300">Hàm mới:</span>
                  <span
                    v-for="m in item.addedMethods"
                    :key="m"
                    class="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] text-indigo-800 dark:bg-cyan-500/15 dark:text-cyan-200"
                  >
                    + {{ m }}
                  </span>
                </div>

                <div
                  v-if="item.resolvedLimitations.length > 0"
                  class="rounded-md border border-emerald-200 bg-emerald-50 p-2 text-[11px] text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/12 dark:text-emerald-200"
                >
                  <div class="flex items-center gap-1 font-bold">
                    <CheckCircle2 class="h-3 w-3 shrink-0" />
                    Đã khắc phục so với bản trước:
                  </div>
                  <ul class="mt-0.5 list-disc space-y-0.5 pl-4">
                    <li v-for="res in item.resolvedLimitations" :key="res">{{ res }}</li>
                  </ul>
                </div>

                <div v-if="item.targetSpec.codeRefs.length > 0" class="flex flex-wrap gap-1 pt-0.5">
                  <button
                    v-for="codeRef in item.targetSpec.codeRefs"
                    :key="codeRef"
                    type="button"
                    class="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-indigo-700 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:text-cyan-300 dark:hover:bg-slate-700 dark:hover:text-cyan-200"
                    @click="triggerSourcePeek(codeRef, item.flowTitle)"
                  >
                    <FileCode2 class="h-3 w-3" />
                    {{ codeRef }}
                  </button>
                </div>
              </template>
              <p v-else class="text-xs italic text-slate-400">
                Luồng này không còn trong bản mới.
              </p>
            </div>
          </div>

          <!-- Merge Decision Bar for This Flow -->
          <div class="border-t border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/40">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  <GitMerge class="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
                  Quyết định gộp:
                </span>
                <button
                  v-for="strategy in MERGE_STRATEGY_ORDER"
                  :key="strategy"
                  type="button"
                  class="rounded-md border px-2 py-0.5 text-[11px] font-semibold transition"
                  :class="strategyBtnClass(strategy, (mergeDecisionMap.get(item.flowId)?.strategy ?? 'undecided') === strategy)"
                  @click="quickSelectStrategy(item.flowId, item.flowTitle, strategy)"
                >
                  {{ SDK_MERGE_STRATEGY_LABELS[strategy] }}
                </button>
              </div>

              <div class="flex items-center gap-1.5">
                <span
                  v-if="mergeDecisionMap.get(item.flowId)"
                  class="rounded px-1.5 py-0.5 text-[10px] font-bold"
                  :class="riskBadgeClass(mergeDecisionMap.get(item.flowId)!.risk)"
                >
                  Rủi ro: {{ SDK_MERGE_RISK_LABELS[mergeDecisionMap.get(item.flowId)!.risk] }}
                </span>
                <span
                  v-if="mergeDecisionMap.get(item.flowId)"
                  class="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  {{ SDK_MERGE_STATUS_LABELS[mergeDecisionMap.get(item.flowId)!.status] }}
                </span>
                <button
                  type="button"
                  class="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
                  @click="toggleDecisionEditor(item.flowId, item.flowTitle)"
                >
                  <span>Chi tiết &amp; Ghi chú gộp</span>
                  <ChevronUp v-if="editingDecisionFlowId === item.flowId" class="h-3 w-3" />
                  <ChevronDown v-else class="h-3 w-3" />
                </button>
              </div>
            </div>

            <!-- Summary of current rationale & checklist (when collapsed) -->
            <div
              v-if="mergeDecisionMap.get(item.flowId) && editingDecisionFlowId !== item.flowId"
              class="mt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-300"
            >
              <p>
                <strong>Hướng gộp:</strong> {{ mergeDecisionMap.get(item.flowId)!.rationale }}
              </p>
              <ul
                v-if="mergeDecisionMap.get(item.flowId)!.actionItems.length > 0"
                class="list-disc space-y-0.5 pl-4 text-slate-500 dark:text-slate-400"
              >
                <li
                  v-for="act in mergeDecisionMap.get(item.flowId)!.actionItems"
                  :key="act"
                >
                  {{ act }}
                </li>
              </ul>
            </div>

            <!-- Inline Decision Editor -->
            <div
              v-if="editingDecisionFlowId === item.flowId"
              class="mt-3 space-y-2.5 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-950/60"
            >
              <div class="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <label class="block text-[11px]">
                  <span class="font-semibold text-slate-600 dark:text-slate-300">Phương án</span>
                  <select
                    v-model="draftStrategy"
                    class="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option
                      v-for="(label, key) in SDK_MERGE_STRATEGY_LABELS"
                      :key="key"
                      :value="key"
                    >
                      {{ label }}
                    </option>
                  </select>
                </label>
                <label class="block text-[11px]">
                  <span class="font-semibold text-slate-600 dark:text-slate-300">Mức rủi ro</span>
                  <select
                    v-model="draftRisk"
                    class="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option
                      v-for="(label, key) in SDK_MERGE_RISK_LABELS"
                      :key="key"
                      :value="key"
                    >
                      {{ label }}
                    </option>
                  </select>
                </label>
                <label class="block text-[11px]">
                  <span class="font-semibold text-slate-600 dark:text-slate-300">Trạng thái</span>
                  <select
                    v-model="draftStatus"
                    class="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option
                      v-for="(label, key) in SDK_MERGE_STATUS_LABELS"
                      :key="key"
                      :value="key"
                    >
                      {{ label }}
                    </option>
                  </select>
                </label>
                <label class="block text-[11px]">
                  <span class="font-semibold text-slate-600 dark:text-slate-300">Phụ trách</span>
                  <input
                    v-model="draftOwner"
                    type="text"
                    placeholder="vd: Mobile iOS Team"
                    class="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <label class="block text-[11px]">
                <span class="font-semibold text-slate-600 dark:text-slate-300">Lý do &amp; Kiến trúc gộp *</span>
                <textarea
                  v-model="draftRationale"
                  rows="2"
                  class="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>

              <label class="block text-[11px]">
                <span class="font-semibold text-slate-600 dark:text-slate-300">Checklist công việc cho team SDK (mỗi dòng 1 việc)</span>
                <textarea
                  v-model="draftActionsText"
                  rows="2"
                  class="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>

              <div class="flex items-center justify-end gap-2">
                <button
                  v-if="mergeDecisionMap.get(item.flowId)"
                  type="button"
                  class="rounded-md border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-500/20"
                  @click="
                    emit('deleteMergeDecision', item.flowId);
                    editingDecisionFlowId = null;
                  "
                >
                  Xóa quyết định
                </button>
                <button
                  type="button"
                  class="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                  @click="editingDecisionFlowId = null"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  class="rounded-md bg-cyan-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-cyan-700 dark:bg-cyan-500 dark:text-slate-950"
                  @click="submitDecisionEditor(item.flowId)"
                >
                  Lưu quyết định
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

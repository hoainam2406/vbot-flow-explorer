<script setup lang="ts">
import { GitBranch } from 'lucide-vue-next';
import {
  PARITY_NEEDS_FIX_LABELS,
  type ParityBranchOrigin,
  type ParityItem,
} from '../../core/parityAnalyzer';
import { PARITY_TRIAGE_LABELS, type ParityTriageStatus } from '../../core/vbotWorkTemplates';
import {
  CATEGORY_META,
  FIX_TARGET_STYLES,
  NEEDS_FIX_CLS,
  VERDICT_STYLES,
} from './parityStyles';

const props = defineProps<{
  item: ParityItem;
  selected: boolean;
  branchDeltaStatus?: ParityBranchOrigin;
  activeBranchLabel: string;
  baseBranchLabel?: string;
  triageStatus: ParityTriageStatus;
}>();

const emit = defineEmits<{
  select: [nodeId: string];
}>();
</script>

<template>
  <li>
    <button
      type="button"
      class="w-full rounded-xl border p-3 text-left transition"
      :class="
        props.selected
          ? 'border-indigo-500 bg-indigo-50/70 shadow-2xs dark:border-cyan-500 dark:bg-cyan-500/12'
          : 'border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700 dark:hover:bg-slate-800/70'
      "
      @click="emit('select', props.item.nodeId)"
    >
      <div class="mb-1 flex flex-wrap items-center gap-1.5">
        <span class="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-cyan-300">
          {{ props.item.code }}
        </span>
        <span
          class="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold"
          :class="VERDICT_STYLES[props.item.assessment.verdict].badgeCls"
        >
          <span
            class="h-1.5 w-1.5 rounded-full"
            :class="VERDICT_STYLES[props.item.assessment.verdict].dotCls"
          />
          {{ VERDICT_STYLES[props.item.assessment.verdict].shortLabel }}
        </span>

        <span
          class="rounded border px-1.5 py-0.5 text-[10px] font-semibold"
          :class="NEEDS_FIX_CLS[props.item.assessment.needsFix]"
        >
          {{ PARITY_NEEDS_FIX_LABELS[props.item.assessment.needsFix] }}
        </span>

        <span
          v-if="props.item.assessment.fixTarget !== 'none'"
          class="rounded border px-1.5 py-0.5 text-[10px] font-bold"
          :class="FIX_TARGET_STYLES[props.item.assessment.fixTarget].cls"
        >
          {{ FIX_TARGET_STYLES[props.item.assessment.fixTarget].shortLabel }}
        </span>

        <span
          v-if="props.branchDeltaStatus === 'added'"
          class="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-200"
        >
          <GitBranch class="h-2.5 w-2.5" />
          Mới · {{ props.activeBranchLabel }}
        </span>
        <span
          v-else-if="props.branchDeltaStatus === 'updated'"
          class="inline-flex items-center gap-1 rounded border border-violet-300 bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold text-violet-800 dark:border-violet-500/40 dark:bg-violet-500/20 dark:text-violet-200"
        >
          <GitBranch class="h-2.5 w-2.5" />
          Đổi so với {{ props.baseBranchLabel }}
        </span>

        <span
          v-if="props.triageStatus !== 'open'"
          class="ml-auto rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
        >
          {{ PARITY_TRIAGE_LABELS[props.triageStatus] }}
        </span>
      </div>

      <div class="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
        {{ props.item.nodeLabel }}
      </div>

      <div class="mt-0.5 flex flex-wrap items-center gap-1 text-[10.5px] text-slate-500 dark:text-slate-400">
        <span class="truncate">{{ props.item.branchLabel }}</span>
        <span>·</span>
        <span
          v-for="cat in props.item.categories"
          :key="cat"
          class="rounded px-1 py-0.2 text-[9.5px] font-semibold"
          :class="CATEGORY_META[cat].cls"
        >
          {{ CATEGORY_META[cat].label }}
        </span>
      </div>
    </button>
  </li>
</template>

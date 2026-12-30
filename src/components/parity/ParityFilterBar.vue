<script setup lang="ts">
import { computed, ref } from 'vue';
import { GitBranch, Search, Wrench } from 'lucide-vue-next';
import type {
  ParityBranchDeltaSummary,
  ParityCategory,
  ParitySummary,
} from '../../core/parityAnalyzer';
import { PARITY_TRIAGE_LABELS, type ParityTriageStatus } from '../../core/vbotWorkTemplates';
import type { ParityFixTarget, ParityVerdict } from '../../data/schema';
import {
  VERDICT_STYLES,
  type BranchDeltaFilter,
  type VerdictFilter,
} from './parityStyles';

const props = defineProps<{
  report: ParitySummary;
  branchDelta: ParityBranchDeltaSummary | null;
  activeBranchLabel: string;
  selectedVerdict: VerdictFilter;
  branchDeltaFilter: BranchDeltaFilter;
  selectedFixTarget: 'all' | ParityFixTarget;
  selectedCategory: 'all' | ParityCategory;
  selectedBranchId: string;
  selectedTriage: 'all' | ParityTriageStatus;
  query: string;
}>();

const emit = defineEmits<{
  'update:selectedVerdict': [value: VerdictFilter];
  'update:branchDeltaFilter': [value: BranchDeltaFilter];
  'update:selectedFixTarget': [value: 'all' | ParityFixTarget];
  'update:selectedCategory': [value: 'all' | ParityCategory];
  'update:selectedBranchId': [value: string];
  'update:selectedTriage': [value: 'all' | ParityTriageStatus];
  'update:query': [value: string];
}>();

const searchInputRef = ref<HTMLInputElement | null>(null);

const focusSearch = () => {
  searchInputRef.value?.focus();
};

defineExpose({ focusSearch });

const verdictCards = computed<
  Array<{
    id: ParityVerdict;
    title: string;
    count: number;
    desc: string;
  }>
>(() => [
  {
    id: 'action_needed',
    title: 'Nên sửa (Lỗi / Parity Gap)',
    count: props.report.byVerdict.action_needed,
    desc: VERDICT_STYLES.action_needed.cardDesc,
  },
  {
    id: 'logic_diff',
    title: 'Khác logic / Kết quả',
    count: props.report.byVerdict.logic_diff,
    desc: VERDICT_STYLES.logic_diff.cardDesc,
  },
  {
    id: 'os_impl_only',
    title: 'Chỉ khác OS / Ngôn ngữ',
    count: props.report.byVerdict.os_impl_only,
    desc: VERDICT_STYLES.os_impl_only.cardDesc,
  },
  {
    id: 'synced',
    title: 'Đã đồng bộ (Chỉ ghi chú)',
    count: props.report.byVerdict.synced,
    desc: VERDICT_STYLES.synced.cardDesc,
  },
]);

const needsAttentionCount = computed(
  () => props.report.byVerdict.action_needed + props.report.byVerdict.logic_diff,
);

const categoryTabs = computed<
  Array<{ id: 'all' | ParityCategory; label: string; count: number; activeCls: string }>
>(() => [
  {
    id: 'all',
    label: 'Mọi loại',
    count: props.report.total,
    activeCls: 'border-indigo-600 bg-indigo-600 text-white',
  },
  {
    id: 'ios_only',
    label: 'Chỉ có iOS',
    count: props.report.iosOnly,
    activeCls: 'border-slate-800 bg-slate-800 text-white dark:border-slate-600 dark:bg-slate-700',
  },
  {
    id: 'android_only',
    label: 'Chỉ có Android',
    count: props.report.androidOnly,
    activeCls: 'border-emerald-600 bg-emerald-600 text-white',
  },
  {
    id: 'behavior_diff',
    label: 'Khác hành vi',
    count: props.report.behaviorDiff,
    activeCls: 'border-amber-500 bg-amber-500 text-white',
  },
  {
    id: 'bridge_parity',
    label: 'Khác Bridge',
    count: props.report.bridgeParity,
    activeCls: 'border-violet-600 bg-violet-600 text-white',
  },
]);

const toggleVerdictCard = (verdict: ParityVerdict) => {
  emit('update:selectedVerdict', props.selectedVerdict === verdict ? 'all' : verdict);
};
</script>

<template>
  <div class="space-y-3 border-b border-slate-200 bg-slate-50/90 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/55">
    <div class="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
      <button
        v-for="card in verdictCards"
        :key="card.id"
        type="button"
        class="flex items-start justify-between gap-2 rounded-xl border p-3 text-left transition"
        :class="
          props.selectedVerdict === card.id
            ? VERDICT_STYLES[card.id].activeCardCls
            : VERDICT_STYLES[card.id].cardCls
        "
        @click="toggleVerdictCard(card.id)"
      >
        <div class="min-w-0">
          <div class="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
            <span class="h-2 w-2 shrink-0 rounded-full" :class="VERDICT_STYLES[card.id].dotCls" />
            <span class="truncate">{{ card.title }}</span>
          </div>
          <p class="mt-0.5 line-clamp-1 text-[11px] text-slate-500 dark:text-slate-400">
            {{ card.desc }}
          </p>
        </div>
        <span class="shrink-0 font-mono text-base font-extrabold text-slate-900 dark:text-white">
          {{ card.count }}
        </span>
      </button>
    </div>

    <div class="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition"
        :class="
          props.selectedVerdict === 'all'
            ? 'border-slate-900 bg-slate-900 text-white dark:border-cyan-500 dark:bg-cyan-500/25 dark:text-cyan-200'
            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
        "
        @click="emit('update:selectedVerdict', 'all')"
      >
        Tất cả ({{ props.report.total }})
      </button>

      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition"
        :class="
          props.selectedVerdict === 'needs_attention'
            ? 'border-rose-600 bg-rose-600 text-white'
            : 'border-rose-200 bg-rose-50 text-rose-800 hover:border-rose-300 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200'
        "
        @click="
          emit(
            'update:selectedVerdict',
            props.selectedVerdict === 'needs_attention' ? 'all' : 'needs_attention',
          )
        "
      >
        <Wrench class="h-3 w-3" />
        Chỉ xem mục cần sửa / lệch kết quả ({{ needsAttentionCount }})
      </button>

      <template v-if="props.branchDelta && props.branchDelta.changedTotal > 0">
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition"
          :class="
            props.branchDeltaFilter === 'branch_only'
              ? 'border-emerald-600 bg-emerald-600 text-white'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-300 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200'
          "
          @click="
            emit(
              'update:branchDeltaFilter',
              props.branchDeltaFilter === 'branch_only' ? 'all' : 'branch_only',
            )
          "
        >
          <GitBranch class="h-3 w-3" />
          Riêng {{ props.activeBranchLabel }} ({{ props.branchDelta.changedTotal }})
        </button>

        <button
          v-if="props.branchDelta.addedCount > 0"
          type="button"
          class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition"
          :class="
            props.branchDeltaFilter === 'added'
              ? 'border-teal-600 bg-teal-600 text-white'
              : 'border-teal-200 bg-teal-50 text-teal-800 hover:border-teal-300 dark:border-teal-500/35 dark:bg-teal-500/15 dark:text-teal-200'
          "
          @click="
            emit('update:branchDeltaFilter', props.branchDeltaFilter === 'added' ? 'all' : 'added')
          "
        >
          Mới thêm (+{{ props.branchDelta.addedCount }})
        </button>

        <button
          v-if="props.branchDelta.updatedCount > 0"
          type="button"
          class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition"
          :class="
            props.branchDeltaFilter === 'updated'
              ? 'border-violet-600 bg-violet-600 text-white'
              : 'border-violet-200 bg-violet-50 text-violet-800 hover:border-violet-300 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-200'
          "
          @click="
            emit(
              'update:branchDeltaFilter',
              props.branchDeltaFilter === 'updated' ? 'all' : 'updated',
            )
          "
        >
          Cập nhật ({{ props.branchDelta.updatedCount }})
        </button>
      </template>

      <span class="mx-1 hidden h-4 w-px bg-slate-200 sm:inline-block dark:bg-slate-700" />

      <button
        v-for="tab in categoryTabs"
        :key="tab.id"
        type="button"
        class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition"
        :class="
          props.selectedCategory === tab.id
            ? tab.activeCls
            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-slate-600'
        "
        @click="emit('update:selectedCategory', tab.id)"
      >
        <span>{{ tab.label }}</span>
        <span
          class="rounded-full px-1.5 py-0.2 font-mono text-[10px] font-bold"
          :class="
            props.selectedCategory === tab.id
              ? 'bg-white/20 text-white'
              : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
          "
        >
          {{ tab.count }}
        </span>
      </button>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <div class="relative min-w-52 flex-1">
        <Search class="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          ref="searchInputRef"
          :value="props.query"
          type="text"
          placeholder="Lọc theo mã (vd CALL-05), tên bước, sự kiện bridge, giải thích hoặc khuyến nghị..."
          class="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-cyan-500"
          @input="emit('update:query', ($event.target as HTMLInputElement).value)"
        />
      </div>

      <select
        :value="props.selectedFixTarget"
        aria-label="Lọc theo bên cần sửa"
        class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:focus:border-cyan-500"
        @change="
          emit('update:selectedFixTarget', ($event.target as HTMLSelectElement).value as 'all' | ParityFixTarget)
        "
      >
        <option value="all">Mọi bên cần sửa</option>
        <option value="ios">Cần sửa iOS ({{ props.report.byFixTarget.ios }})</option>
        <option value="android">Cần sửa Android ({{ props.report.byFixTarget.android }})</option>
        <option value="both">Cần sửa cả 2 bên ({{ props.report.byFixTarget.both }})</option>
        <option value="tbd">Chờ chốt bên chuẩn ({{ props.report.byFixTarget.tbd }})</option>
        <option value="none">Không cần sửa ({{ props.report.byFixTarget.none }})</option>
      </select>

      <select
        :value="props.selectedBranchId"
        aria-label="Lọc theo module"
        class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:focus:border-cyan-500"
        @change="emit('update:selectedBranchId', ($event.target as HTMLSelectElement).value)"
      >
        <option value="all">Tất cả nhánh ({{ props.report.total }})</option>
        <option
          v-for="branch in props.report.byBranch"
          :key="branch.branchId"
          :value="branch.branchId"
        >
          {{ branch.branchLabel }} ({{ branch.count }})
        </option>
      </select>

      <select
        :value="props.selectedTriage"
        aria-label="Lọc theo trạng thái xử lý"
        class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:focus:border-cyan-500"
        @change="
          emit('update:selectedTriage', ($event.target as HTMLSelectElement).value as 'all' | ParityTriageStatus)
        "
      >
        <option value="all">Mọi trạng thái</option>
        <option
          v-for="(label, key) in PARITY_TRIAGE_LABELS"
          :key="key"
          :value="key"
        >
          {{ label }}
        </option>
      </select>
    </div>
  </div>
</template>

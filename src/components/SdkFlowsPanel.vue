<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Code2,
  FileCode2,
  GitBranch,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-vue-next';
import {
  filterSdkFlows,
  SDK_FLOW_CATEGORY_LABELS,
} from '../core/sdkEngine';
import type { SourcePeekLaunchContext } from '../core/sourcePeekClient';
import { detectCodeRefPlatform } from '../core/workspaceSettings';
import type {
  SdkFlowCategory,
  SdkLogicFlow,
  SdkPackage,
} from '../data/sdkSchema';

const props = defineProps<{
  sdk: SdkPackage;
  focusFlowId?: string;
}>();

const emit = defineEmits<{
  addFlow: [];
  editFlow: [flow: SdkLogicFlow];
  deleteFlow: [flowId: string];
  openSourcePeek: [context: SourcePeekLaunchContext];
}>();

const categoryFilter = ref<'all' | SdkFlowCategory>('all');
const query = ref('');
const expandedIds = ref<Set<string>>(new Set());

const availableCategories = computed<SdkFlowCategory[]>(() => {
  const seen = new Set<SdkFlowCategory>();
  for (const flow of props.sdk.flows) {
    seen.add(flow.category);
  }
  return [...seen];
});

const filteredFlows = computed(() =>
  filterSdkFlows(props.sdk.flows, {
    category: categoryFilter.value,
    query: query.value,
  }),
);

const allExpanded = computed(
  () =>
    filteredFlows.value.length > 0 &&
    filteredFlows.value.every((f) => expandedIds.value.has(f.id)),
);

const toggleFlow = (flowId: string) => {
  const next = new Set(expandedIds.value);
  if (next.has(flowId)) {
    next.delete(flowId);
  } else {
    next.add(flowId);
  }
  expandedIds.value = next;
};

const toggleExpandAll = () => {
  if (allExpanded.value) {
    expandedIds.value = new Set();
  } else {
    expandedIds.value = new Set(filteredFlows.value.map((f) => f.id));
  }
};

const triggerSourcePeek = (codeRef: string, title: string, symbolQuery?: string) => {
  const plat = detectCodeRefPlatform(codeRef);
  emit('openSourcePeek', {
    title,
    ...(plat === 'android'
      ? { androidRef: codeRef, androidRefs: [codeRef] }
      : { iosRef: codeRef, iosRefs: [codeRef] }),
    ...(symbolQuery ? { symbolQuery } : {}),
  });
};

watch(
  () => props.sdk.id,
  () => {
    categoryFilter.value = 'all';
    query.value = '';
    const firstId = props.sdk.flows[0]?.id;
    expandedIds.value = firstId ? new Set([firstId]) : new Set();
  },
  { immediate: true },
);

watch(
  () => props.focusFlowId,
  (targetId) => {
    if (!targetId) return;
    if (!props.sdk.flows.some((f) => f.id === targetId)) return;
    categoryFilter.value = 'all';
    query.value = '';
    const next = new Set(expandedIds.value);
    next.add(targetId);
    expandedIds.value = next;
  },
  { immediate: true },
);
</script>

<template>
  <div class="space-y-4">
    <!-- Filter & Toolbar -->
    <div class="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          class="rounded-md px-2.5 py-1 text-[11px] font-semibold transition"
          :class="
            categoryFilter === 'all'
              ? 'bg-slate-900 text-white dark:bg-slate-700'
              : 'bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
          "
          @click="categoryFilter = 'all'"
        >
          Tất cả ({{ props.sdk.flows.length }})
        </button>
        <button
          v-for="cat in availableCategories"
          :key="cat"
          type="button"
          class="rounded-md px-2.5 py-1 text-[11px] font-semibold transition"
          :class="
            categoryFilter === cat
              ? 'bg-indigo-600 text-white dark:bg-cyan-500 dark:text-slate-950'
              : 'bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
          "
          @click="categoryFilter = cat"
        >
          {{ SDK_FLOW_CATEGORY_LABELS[cat] }}
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="relative w-52">
          <Search class="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            v-model="query"
            type="text"
            placeholder="Tìm hàm, guard, bước..."
            class="w-full rounded-lg border border-slate-200 bg-white py-1 pr-2.5 pl-8 text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <button
          v-if="filteredFlows.length > 0"
          type="button"
          class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
          @click="toggleExpandAll"
        >
          {{ allExpanded ? 'Thu gọn' : 'Mở tất cả' }}
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
          @click="emit('addFlow')"
        >
          <Plus class="h-3.5 w-3.5" />
          Thêm luồng
        </button>
      </div>
    </div>

    <!-- Empty State -->
    <div
      v-if="filteredFlows.length === 0"
      class="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/30 dark:text-slate-400"
    >
      <p>
        {{
          props.sdk.flows.length === 0
            ? 'Chưa có luồng logic nào được khai báo cho SDK này.'
            : 'Không tìm thấy luồng nào khớp điều kiện lọc.'
        }}
      </p>
    </div>

    <!-- Flow Cards -->
    <div v-else class="space-y-3">
      <div
        v-for="flow in filteredFlows"
        :key="flow.id"
        class="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/50"
      >
        <div
          class="flex cursor-pointer flex-wrap items-start justify-between gap-2 px-4 py-3 transition hover:bg-slate-50/80 dark:hover:bg-slate-900/60"
          @click="toggleFlow(flow.id)"
        >
          <div class="flex min-w-0 flex-1 items-start gap-2">
            <span class="mt-0.5 text-slate-400">
              <ChevronDown v-if="expandedIds.has(flow.id)" class="h-4 w-4" />
              <ChevronRight v-else class="h-4 w-4" />
            </span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-cyan-500/15 dark:text-cyan-300">
                  {{ SDK_FLOW_CATEGORY_LABELS[flow.category] }}
                </span>
                <h4 class="text-xs font-bold text-slate-900 dark:text-white">
                  {{ flow.title }}
                </h4>
                <span class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {{ flow.steps.length }} bước
                </span>
                <span
                  v-if="flow.guards.length > 0"
                  class="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                >
                  {{ flow.guards.length }} guard
                </span>
              </div>
              <p class="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                <strong>Kích hoạt:</strong> {{ flow.trigger }}
              </p>
            </div>
          </div>

          <div class="flex items-center gap-1" @click.stop>
            <button
              type="button"
              title="Sửa luồng"
              class="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              @click="emit('editFlow', flow)"
            >
              <Pencil class="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Xóa luồng"
              class="rounded p-1 text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-500/20"
              @click="emit('deleteFlow', flow.id)"
            >
              <Trash2 class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <!-- Expanded Detail -->
        <div
          v-if="expandedIds.has(flow.id)"
          class="space-y-4 border-t border-slate-200 bg-slate-50/40 px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/30"
        >
          <p class="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
            {{ flow.summary }}
          </p>

          <!-- Step-by-step sequence -->
          <div class="space-y-2.5">
            <div class="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Trình tự thực thi chi tiết
            </div>
            <div
              v-for="step in flow.steps"
              :key="`${flow.id}-step-${step.order}`"
              class="relative flex gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/70"
            >
              <div class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 font-mono text-[11px] font-bold text-white dark:bg-cyan-500 dark:text-slate-950">
                {{ step.order }}
              </div>
              <div class="min-w-0 flex-1 space-y-1.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="text-xs font-bold text-slate-900 dark:text-white">
                      {{ step.title }}
                    </span>
                    <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {{ step.layer }}
                    </span>
                  </div>
                  <button
                    v-if="step.codeRef"
                    type="button"
                    class="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10.5px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25 dark:hover:text-cyan-200"
                    @click="triggerSourcePeek(step.codeRef, `${flow.title} — ${step.title}`, step.symbolQuery)"
                  >
                    <FileCode2 class="h-3 w-3" />
                    Xem code
                  </button>
                </div>

                <div
                  v-if="step.method"
                  class="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-indigo-700 dark:bg-slate-900 dark:text-cyan-300"
                >
                  <Code2 class="h-3 w-3 shrink-0" />
                  <span>{{ step.method }}</span>
                </div>

                <p class="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {{ step.detail }}
                </p>

                <div
                  v-if="step.guardCondition"
                  class="flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/12 dark:text-amber-200"
                >
                  <ShieldAlert class="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span><strong>Guard:</strong> <code class="font-mono">{{ step.guardCondition }}</code></span>
                </div>
              </div>
            </div>
          </div>

          <!-- Metadata Grid: API / Callbacks / Guards / Edge Cases -->
          <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div
              v-if="flow.apiMethods.length > 0 || flow.callbacks.length > 0"
              class="space-y-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div v-if="flow.apiMethods.length > 0">
                <div class="text-[10.5px] font-bold text-slate-500 uppercase">API / Methods</div>
                <div class="mt-1 flex flex-wrap gap-1">
                  <span
                    v-for="m in flow.apiMethods"
                    :key="m"
                    class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-800 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {{ m }}
                  </span>
                </div>
              </div>
              <div v-if="flow.callbacks.length > 0">
                <div class="text-[10.5px] font-bold text-slate-500 uppercase">Callbacks / Events</div>
                <div class="mt-1 flex flex-wrap gap-1">
                  <span
                    v-for="cb in flow.callbacks"
                    :key="cb"
                    class="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10.5px] text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                  >
                    {{ cb }}
                  </span>
                </div>
              </div>
            </div>

            <div
              v-if="flow.guards.length > 0 || flow.edgeCases.length > 0"
              class="space-y-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div v-if="flow.guards.length > 0">
                <div class="flex items-center gap-1 text-[10.5px] font-bold text-amber-700 uppercase dark:text-amber-300">
                  <GitBranch class="h-3 w-3" />
                  Guards &amp; Cơ chế bảo vệ
                </div>
                <ul class="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-700 dark:text-slate-300">
                  <li v-for="g in flow.guards" :key="g">{{ g }}</li>
                </ul>
              </div>
              <div v-if="flow.edgeCases.length > 0">
                <div class="flex items-center gap-1 text-[10.5px] font-bold text-rose-700 uppercase dark:text-rose-300">
                  <AlertTriangle class="h-3 w-3" />
                  Edge Cases cần lưu ý
                </div>
                <ul class="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-700 dark:text-slate-300">
                  <li v-for="ec in flow.edgeCases" :key="ec">{{ ec }}</li>
                </ul>
              </div>
            </div>
          </div>

          <!-- CodeRefs -->
          <div v-if="flow.codeRefs.length > 0" class="flex flex-wrap items-center gap-1.5">
            <span class="text-[10.5px] font-bold text-slate-500 uppercase">CodeRefs:</span>
            <button
              v-for="codeRef in flow.codeRefs"
              :key="codeRef"
              type="button"
              class="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10.5px] text-indigo-700 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:text-cyan-300 dark:hover:bg-slate-700 dark:hover:text-cyan-200"
              @click="triggerSourcePeek(codeRef, flow.title)"
            >
              <FileCode2 class="h-3 w-3" />
              {{ codeRef }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

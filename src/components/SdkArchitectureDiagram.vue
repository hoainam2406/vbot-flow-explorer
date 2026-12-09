<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  GitMerge,
  Layers,
  Sparkles,
} from 'lucide-vue-next';
import {
  buildSdkArchitectureDiagram,
  type SdkDiagramNode,
  type SdkDiagramTone,
} from '../core/sdkDiagramBuilder';
import type { SdkCapabilityDomain, SdkPackage } from '../data/sdkSchema';

const props = defineProps<{
  sdk: SdkPackage;
  activeDomain?: 'all' | SdkCapabilityDomain;
}>();

const emit = defineEmits<{
  selectDomain: [domain: 'all' | SdkCapabilityDomain];
  openCompare: [];
}>();

const collapsed = ref(false);
const activeScenarioId = ref('overview');

const model = computed(() => buildSdkArchitectureDiagram(props.sdk));

watch(
  () => props.sdk.id,
  () => {
    activeScenarioId.value = model.value.scenarios[0]?.id ?? 'overview';
  },
  { immediate: true },
);

const activeScenario = computed(
  () =>
    model.value.scenarios.find((s) => s.id === activeScenarioId.value) ??
    model.value.scenarios[0] ??
    null,
);

const activeNodeSet = computed(() => new Set(activeScenario.value?.activeNodeIds ?? []));

const isNodeActive = (nodeId: string): boolean => {
  if (activeNodeSet.value.size === 0) return true;
  return activeNodeSet.value.has(nodeId);
};

const handleLayerClick = (node: SdkDiagramNode) => {
  if (!node.domainFilter) return;
  const next = props.activeDomain === node.domainFilter ? 'all' : node.domainFilter;
  emit('selectDomain', next);
};

const toneCardClass = (tone: SdkDiagramTone): string => {
  if (tone === 'host') {
    return 'border-indigo-200 bg-indigo-50/70 dark:border-indigo-500/35 dark:bg-indigo-950/35';
  }
  if (tone === 'miniapp') {
    return 'border-cyan-200 bg-cyan-50/70 dark:border-cyan-500/35 dark:bg-cyan-950/30';
  }
  if (tone === 'patch') {
    return 'border-amber-200 bg-amber-50/70 dark:border-amber-500/35 dark:bg-amber-950/30';
  }
  if (tone === 'engine') {
    return 'border-violet-200 bg-violet-50/70 dark:border-violet-500/35 dark:bg-violet-950/30';
  }
  if (tone === 'os') {
    return 'border-sky-200 bg-sky-50/70 dark:border-sky-500/35 dark:bg-sky-950/30';
  }
  if (tone === 'backend') {
    return 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/35 dark:bg-emerald-950/30';
  }
  return 'border-cyan-300 bg-cyan-50/80 dark:border-cyan-500/45 dark:bg-cyan-950/40';
};

const toneBadgeClass = (tone: SdkDiagramTone): string => {
  if (tone === 'patch') {
    return 'bg-amber-100 text-amber-800 dark:bg-amber-500/25 dark:text-amber-200';
  }
  if (tone === 'host') {
    return 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/25 dark:text-indigo-200';
  }
  if (tone === 'miniapp') {
    return 'bg-cyan-100 text-cyan-800 dark:bg-cyan-500/25 dark:text-cyan-200';
  }
  if (tone === 'engine') {
    return 'bg-violet-100 text-violet-800 dark:bg-violet-500/25 dark:text-violet-200';
  }
  if (tone === 'os') {
    return 'bg-sky-100 text-sky-800 dark:bg-sky-500/25 dark:text-sky-200';
  }
  if (tone === 'backend') {
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/25 dark:text-emerald-200';
  }
  return 'bg-cyan-100 text-cyan-800 dark:bg-cyan-500/25 dark:text-cyan-200';
};
</script>

<template>
  <section
    aria-label="Sơ đồ tổng quan kiến trúc SDK"
    class="w-full overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/70"
  >
    <!-- Header + Scenario Pills -->
    <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60">
      <div class="min-w-0 space-y-0.5">
        <div class="flex items-center gap-2">
          <Layers class="h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-400" />
          <h3 class="text-xs font-bold text-slate-900 dark:text-white">
            {{ model.title }}
          </h3>
        </div>
        <p class="text-[11px] text-slate-600 dark:text-slate-300">
          {{ model.subtitle }}
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        <button
          v-for="sc in model.scenarios"
          :key="sc.id"
          type="button"
          class="rounded-md border px-2.5 py-1 text-[11px] font-semibold transition"
          :class="
            activeScenario?.id === sc.id
              ? 'border-cyan-500 bg-cyan-600 text-white dark:border-cyan-400 dark:bg-cyan-500 dark:text-slate-950'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
          "
          @click="
            activeScenarioId = sc.id;
            collapsed = false;
          "
        >
          {{ sc.label }}
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
          @click="collapsed = !collapsed"
        >
          <span>{{ collapsed ? 'Hiện sơ đồ' : 'Thu gọn' }}</span>
          <ChevronDown v-if="collapsed" class="h-3.5 w-3.5" />
          <ChevronUp v-else class="h-3.5 w-3.5" />
        </button>
      </div>
    </div>

    <div v-if="!collapsed" class="space-y-3.5 p-4">
      <!-- Walkthrough Strip for Active Scenario -->
      <div
        v-if="activeScenario"
        class="space-y-2 rounded-lg border border-cyan-200/70 bg-cyan-50/40 px-3 py-2.5 dark:border-cyan-500/25 dark:bg-cyan-950/20"
      >
        <div class="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200">
          <Sparkles class="h-3.5 w-3.5 shrink-0 text-cyan-600 dark:text-cyan-400" />
          <span>{{ activeScenario.summary }}</span>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <div
            v-for="(stepText, idx) in activeScenario.steps"
            :key="idx"
            class="inline-flex items-center gap-1.5 rounded-md border border-slate-200/80 bg-white px-2 py-1 text-[10.5px] text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <span class="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-cyan-600 text-[9.5px] font-bold text-white dark:bg-cyan-500 dark:text-slate-950">
              {{ idx + 1 }}
            </span>
            <span>{{ stepText }}</span>
          </div>
        </div>
      </div>

      <!-- 3-Column Visual Architecture Graph -->
      <div class="grid grid-cols-1 items-stretch gap-2.5 lg:grid-cols-11">
        <!-- Column 1: Left Callers -->
        <div class="flex flex-col justify-center space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 lg:col-span-3 dark:border-slate-800 dark:bg-slate-900/40">
          <div class="text-[10.5px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
            {{ model.leftTitle }}
          </div>
          <div
            v-for="node in model.leftNodes"
            :key="node.id"
            class="rounded-lg border p-2.5 transition"
            :class="[
              toneCardClass(node.tone),
              isNodeActive(node.id) ? 'ring-1 ring-cyan-500/40' : 'opacity-45',
            ]"
          >
            <div class="flex items-center justify-between gap-1.5">
              <span class="text-xs font-bold text-slate-900 dark:text-white">{{ node.title }}</span>
              <span
                v-if="node.badge"
                class="shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-bold"
                :class="toneBadgeClass(node.tone)"
              >
                {{ node.badge }}
              </span>
            </div>
            <p class="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
              {{ node.subtitle }}
            </p>
            <div v-if="node.items?.length" class="mt-1.5 flex flex-wrap gap-1">
              <code
                v-for="it in node.items"
                :key="it"
                class="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-700 dark:bg-slate-950/70 dark:text-slate-200"
              >
                {{ it }}
              </code>
            </div>
          </div>
        </div>

        <!-- Connector 1: Left <-> Center -->
        <div class="flex flex-row items-center justify-center gap-2 py-1 lg:col-span-1 lg:flex-col">
          <div class="flex flex-col items-center text-center">
            <span class="text-[9.5px] font-semibold text-indigo-700 dark:text-cyan-300">
              {{ model.leftToCenterLabel }}
            </span>
            <svg class="my-0.5 hidden h-5 w-10 text-indigo-500 lg:block dark:text-cyan-400" viewBox="0 0 40 16" fill="none">
              <line x1="2" y1="8" x2="34" y2="8" stroke="currentColor" stroke-width="2" />
              <polyline points="29,3 36,8 29,13" stroke="currentColor" stroke-width="2" fill="none" />
            </svg>
            <ArrowLeftRight class="my-0.5 h-4 w-4 text-cyan-600 lg:hidden dark:text-cyan-400" />
          </div>
          <div class="hidden flex-col items-center text-center lg:flex">
            <svg class="my-0.5 h-5 w-10 text-emerald-500" viewBox="0 0 40 16" fill="none">
              <line x1="6" y1="8" x2="38" y2="8" stroke="currentColor" stroke-width="1.75" stroke-dasharray="3 2" />
              <polyline points="11,3 4,8 11,13" stroke="currentColor" stroke-width="1.75" fill="none" />
            </svg>
            <span class="text-[9.5px] font-medium text-emerald-700 dark:text-emerald-300">
              {{ model.centerToLeftLabel }}
            </span>
          </div>
        </div>

        <!-- Column 2: SDK Internal Layers (Center Focus) -->
        <div class="flex flex-col justify-center space-y-2 rounded-xl border-2 border-cyan-500/50 bg-cyan-50/20 p-3 lg:col-span-3 dark:border-cyan-500/40 dark:bg-cyan-950/15">
          <div class="flex items-center justify-between gap-1">
            <span class="text-[10.5px] font-bold tracking-wider text-cyan-800 uppercase dark:text-cyan-300">
              {{ model.centerTitle }}
            </span>
            <span
              v-if="props.activeDomain && props.activeDomain !== 'all'"
              class="rounded bg-cyan-600 px-1.5 py-0.5 text-[9.5px] font-bold text-white dark:bg-cyan-500 dark:text-slate-950"
            >
              Đang lọc
            </span>
          </div>

          <button
            v-for="layer in model.centerLayers"
            :key="layer.id"
            type="button"
            :title="layer.domainFilter ? 'Bấm để lọc danh sách chức năng bên dưới theo lớp này' : undefined"
            class="w-full rounded-lg border p-2.5 text-left transition"
            :class="[
              toneCardClass(layer.tone),
              layer.domainFilter ? 'cursor-pointer hover:brightness-95 dark:hover:brightness-110' : 'cursor-default',
              props.activeDomain === layer.domainFilter
                ? 'ring-2 ring-cyan-500 dark:ring-cyan-400'
                : isNodeActive(layer.id)
                  ? 'ring-1 ring-cyan-500/30'
                  : 'opacity-45',
            ]"
            @click="handleLayerClick(layer)"
          >
            <div class="flex items-center justify-between gap-1.5">
              <span class="text-xs font-bold text-slate-900 dark:text-white">{{ layer.title }}</span>
              <span
                v-if="layer.badge"
                class="shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-bold"
                :class="toneBadgeClass(layer.tone)"
              >
                {{ layer.badge }}
              </span>
            </div>
            <p class="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
              {{ layer.subtitle }}
            </p>
            <div v-if="layer.items?.length" class="mt-1.5 flex flex-wrap gap-1">
              <code
                v-for="it in layer.items"
                :key="it"
                class="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-700 dark:bg-slate-950/70 dark:text-slate-200"
              >
                {{ it }}
              </code>
            </div>
          </button>
        </div>

        <!-- Connector 2: Center <-> Right -->
        <div class="flex flex-row items-center justify-center gap-2 py-1 lg:col-span-1 lg:flex-col">
          <div class="flex flex-col items-center text-center">
            <span class="text-[9.5px] font-semibold text-indigo-700 dark:text-cyan-300">
              {{ model.centerToRightLabel }}
            </span>
            <svg class="my-0.5 hidden h-5 w-10 text-indigo-500 lg:block dark:text-cyan-400" viewBox="0 0 40 16" fill="none">
              <line x1="2" y1="8" x2="34" y2="8" stroke="currentColor" stroke-width="2" />
              <polyline points="29,3 36,8 29,13" stroke="currentColor" stroke-width="2" fill="none" />
            </svg>
            <ArrowLeftRight class="my-0.5 h-4 w-4 text-cyan-600 lg:hidden dark:text-cyan-400" />
          </div>
          <div class="hidden flex-col items-center text-center lg:flex">
            <svg class="my-0.5 h-5 w-10 text-emerald-500" viewBox="0 0 40 16" fill="none">
              <line x1="6" y1="8" x2="38" y2="8" stroke="currentColor" stroke-width="1.75" stroke-dasharray="3 2" />
              <polyline points="11,3 4,8 11,13" stroke="currentColor" stroke-width="1.75" fill="none" />
            </svg>
            <span class="text-[9.5px] font-medium text-emerald-700 dark:text-emerald-300">
              {{ model.rightToCenterLabel }}
            </span>
          </div>
        </div>

        <!-- Column 3: OS & Backend -->
        <div class="flex flex-col justify-center space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 lg:col-span-3 dark:border-slate-800 dark:bg-slate-900/40">
          <div class="text-[10.5px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
            {{ model.rightTitle }}
          </div>
          <div
            v-for="node in model.rightNodes"
            :key="node.id"
            class="rounded-lg border p-2.5 transition"
            :class="[
              toneCardClass(node.tone),
              isNodeActive(node.id) ? 'ring-1 ring-cyan-500/40' : 'opacity-45',
            ]"
          >
            <div class="flex items-center justify-between gap-1.5">
              <span class="text-xs font-bold text-slate-900 dark:text-white">{{ node.title }}</span>
              <span
                v-if="node.badge"
                class="shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-bold"
                :class="toneBadgeClass(node.tone)"
              >
                {{ node.badge }}
              </span>
            </div>
            <p class="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
              {{ node.subtitle }}
            </p>
            <div v-if="node.items?.length" class="mt-1.5 flex flex-wrap gap-1">
              <code
                v-for="it in node.items"
                :key="it"
                class="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-700 dark:bg-slate-950/70 dark:text-slate-200"
              >
                {{ it }}
              </code>
            </div>
          </div>
        </div>
      </div>

      <!-- Optional 0.0.1 vs 1.1.11 Architecture Visual Comparison Strip -->
      <div
        v-if="model.versionCompareNote"
        class="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3 dark:border-amber-500/30 dark:bg-amber-950/15"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="grid flex-1 grid-cols-1 gap-2.5 md:grid-cols-2">
            <div class="rounded-lg border border-indigo-200 bg-white/90 p-2.5 dark:border-indigo-500/30 dark:bg-slate-900/80">
              <div class="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                {{ model.versionCompareNote.baseTitle }}
              </div>
              <div class="mt-1 flex flex-wrap items-center gap-1 text-[10.5px] text-slate-700 dark:text-slate-200">
                <span
                  v-for="(item, i) in model.versionCompareNote.baseChain"
                  :key="i"
                  class="rounded bg-indigo-50 px-1.5 py-0.5 dark:bg-indigo-500/20"
                >
                  {{ item }}
                </span>
              </div>
            </div>

            <div class="rounded-lg border border-emerald-200 bg-white/90 p-2.5 dark:border-emerald-500/30 dark:bg-slate-900/80">
              <div class="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                {{ model.versionCompareNote.targetTitle }}
              </div>
              <div class="mt-1 flex flex-wrap items-center gap-1 text-[10.5px] text-slate-700 dark:text-slate-200">
                <span
                  v-for="(item, i) in model.versionCompareNote.targetChain"
                  :key="i"
                  class="rounded bg-emerald-50 px-1.5 py-0.5 dark:bg-emerald-500/20"
                >
                  {{ item }}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            class="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-2 text-[11px] font-bold text-white transition hover:bg-cyan-700 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
            @click="emit('openCompare')"
          >
            <GitMerge class="h-3.5 w-3.5" />
            Mở bảng So sánh &amp; Gộp
          </button>
        </div>

        <p class="mt-2 text-[11px] font-medium text-amber-900 dark:text-amber-200">
          {{ model.versionCompareNote.goalNote }}
        </p>
      </div>
    </div>
  </section>
</template>

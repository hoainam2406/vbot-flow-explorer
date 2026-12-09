<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  AlertTriangle,
  Code2,
  Compass,
  GitBranch,
  Layers,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-vue-next';
import {
  filterSdkCapabilities,
  SDK_CAPABILITY_DOMAIN_LABELS,
  SDK_CAPABILITY_STATUS_LABELS,
} from '../core/sdkEngine';
import type { SourcePeekLaunchContext } from '../core/sourcePeekClient';
import { detectCodeRefPlatform } from '../core/workspaceSettings';
import type {
  SdkCapability,
  SdkCapabilityDomain,
  SdkCapabilityStatus,
  SdkPackage,
} from '../data/sdkSchema';
import SdkArchitectureDiagram from './SdkArchitectureDiagram.vue';

const props = defineProps<{
  sdk: SdkPackage;
}>();

const emit = defineEmits<{
  addCapability: [];
  editCapability: [cap: SdkCapability];
  deleteCapability: [capId: string];
  openFlow: [flowId: string];
  openSourcePeek: [context: SourcePeekLaunchContext];
  openCompare: [];
}>();

const domainFilter = ref<'all' | SdkCapabilityDomain>('all');
const statusFilter = ref<'all' | SdkCapabilityStatus>('all');
const query = ref('');

const availableDomains = computed<SdkCapabilityDomain[]>(() => {
  const seen = new Set<SdkCapabilityDomain>();
  for (const cap of props.sdk.capabilities) {
    seen.add(cap.domain);
  }
  return [...seen];
});

const statusCounts = computed(() => {
  let stable = 0;
  let patched = 0;
  let missingInCurrent = 0;
  for (const cap of props.sdk.capabilities) {
    if (cap.status === 'stable') stable += 1;
    else if (cap.status === 'patched') patched += 1;
    else if (cap.status === 'missing_in_current') missingInCurrent += 1;
  }
  return {
    total: props.sdk.capabilities.length,
    stable,
    patched,
    missingInCurrent,
  };
});

const filteredCapabilities = computed(() =>
  filterSdkCapabilities(props.sdk.capabilities, {
    domain: domainFilter.value,
    status: statusFilter.value,
    query: query.value,
  }),
);

const flowTitleById = computed(() => {
  const map = new Map<string, string>();
  for (const flow of props.sdk.flows) {
    map.set(flow.id, flow.title);
  }
  return map;
});

const statusBadgeClass = (status: SdkCapabilityStatus) => {
  if (status === 'stable') {
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300';
  }
  if (status === 'patched') {
    return 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300';
  }
  if (status === 'missing_in_current') {
    return 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300';
  }
  if (status === 'beta') {
    return 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-300';
  }
  return 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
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

watch(
  () => props.sdk.id,
  () => {
    domainFilter.value = 'all';
    statusFilter.value = 'all';
    query.value = '';
  },
);
</script>

<template>
  <div class="w-full space-y-4">
    <!-- Interactive Visual Architecture Diagram -->
    <SdkArchitectureDiagram
      :sdk="props.sdk"
      :active-domain="domainFilter"
      @select-domain="domainFilter = $event"
      @open-compare="emit('openCompare')"
    />

    <!-- Consumer-Friendly KPI Summary Strip -->
    <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      <div class="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60">
        <div class="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">Tổng chức năng SDK</div>
        <div class="font-mono text-lg font-bold text-slate-900 dark:text-white">{{ statusCounts.total }}</div>
      </div>
      <div class="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 dark:border-emerald-500/30 dark:bg-emerald-500/10">
        <div class="text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300">Chạy ổn định</div>
        <div class="font-mono text-lg font-bold text-emerald-800 dark:text-emerald-200">{{ statusCounts.stable }}</div>
      </div>
      <div class="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 dark:border-amber-500/30 dark:bg-amber-500/10">
        <div class="text-[10.5px] font-semibold text-amber-800 dark:text-amber-300">Đang dùng Patch tạm</div>
        <div class="font-mono text-lg font-bold text-amber-900 dark:text-amber-200">{{ statusCounts.patched }}</div>
      </div>
      <div class="rounded-lg border border-rose-200 bg-rose-50/60 px-3 py-2 dark:border-rose-500/30 dark:bg-rose-500/10">
        <div class="text-[10.5px] font-semibold text-rose-700 dark:text-rose-300">Mất ở bản mới</div>
        <div class="font-mono text-lg font-bold text-rose-800 dark:text-rose-200">{{ statusCounts.missingInCurrent }}</div>
      </div>
    </div>

    <!-- Filter & Toolbar -->
    <div class="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          class="rounded-md px-2.5 py-1 text-[11px] font-semibold transition"
          :class="
            domainFilter === 'all'
              ? 'bg-slate-900 text-white dark:bg-slate-700'
              : 'bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
          "
          @click="domainFilter = 'all'"
        >
          Tất cả nhóm ({{ props.sdk.capabilities.length }})
        </button>
        <button
          v-for="dom in availableDomains"
          :key="dom"
          type="button"
          class="rounded-md px-2.5 py-1 text-[11px] font-semibold transition"
          :class="
            domainFilter === dom
              ? 'bg-indigo-600 text-white dark:bg-cyan-500 dark:text-slate-950'
              : 'bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
          "
          @click="domainFilter = dom"
        >
          {{ SDK_CAPABILITY_DOMAIN_LABELS[dom] }}
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <select
          v-model="statusFilter"
          class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <option value="all">Mọi trạng thái</option>
          <option
            v-for="(label, key) in SDK_CAPABILITY_STATUS_LABELS"
            :key="key"
            :value="key"
          >
            {{ label }}
          </option>
        </select>

        <div class="relative w-52">
          <Search class="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            v-model="query"
            type="text"
            placeholder="Tìm chức năng, API, lưu ý..."
            class="w-full rounded-lg border border-slate-200 bg-white py-1 pr-2.5 pl-8 text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
          @click="emit('addCapability')"
        >
          <Plus class="h-3.5 w-3.5" />
          Thêm chức năng
        </button>
      </div>
    </div>

    <!-- Empty state -->
    <div
      v-if="filteredCapabilities.length === 0"
      class="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/30 dark:text-slate-400"
    >
      <Layers class="mx-auto mb-2 h-5 w-5 opacity-60" />
      <p>
        {{
          props.sdk.capabilities.length === 0
            ? `Chưa khai báo danh sách chức năng cho ${props.sdk.name}.`
            : 'Không có chức năng nào khớp bộ lọc hiện tại.'
        }}
      </p>
    </div>

    <!-- 2-Column Consumer-Friendly Capability Grid -->
    <div v-else class="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
      <article
        v-for="cap in filteredCapabilities"
        :key="cap.id"
        class="flex flex-col justify-between space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950/50"
      >
        <div class="space-y-2.5">
          <!-- Card Header -->
          <div class="flex items-start justify-between gap-2">
            <div class="space-y-1">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                  {{ SDK_CAPABILITY_DOMAIN_LABELS[cap.domain] }}
                </span>
                <span
                  class="rounded-full px-2 py-0.5 text-[10px] font-bold"
                  :class="statusBadgeClass(cap.status)"
                >
                  {{ SDK_CAPABILITY_STATUS_LABELS[cap.status] }}
                </span>
              </div>
              <h3 class="text-sm font-bold text-slate-900 dark:text-white">
                {{ cap.title }}
              </h3>
            </div>

            <div class="flex shrink-0 items-center gap-1">
              <button
                type="button"
                title="Sửa mô tả chức năng"
                class="rounded p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                @click="emit('editCapability', cap)"
              >
                <Pencil class="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Xóa chức năng"
                class="rounded p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/20"
                @click="emit('deleteCapability', cap.id)"
              >
                <Trash2 class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <!-- Plain-language Explanation -->
          <p class="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
            {{ cap.plainSummary }}
          </p>

          <!-- How Host App Calls & Events -->
          <div class="space-y-2 rounded-lg border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/50">
            <div class="flex items-start gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
              <Compass class="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-600 dark:text-cyan-400" />
              <div>
                <span class="font-bold text-slate-800 dark:text-slate-100">Cách Host App gọi: </span>
                <span>{{ cap.howToUse }}</span>
              </div>
            </div>

            <div v-if="cap.apiCalls.length > 0" class="flex flex-wrap gap-1 pt-0.5">
              <code
                v-for="api in cap.apiCalls"
                :key="api"
                class="rounded border border-indigo-200/80 bg-indigo-50/80 px-1.5 py-0.5 font-mono text-[10.5px] text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
              >
                {{ api }}
              </code>
            </div>

            <div v-if="cap.events.length > 0" class="space-y-1 border-t border-slate-200/70 pt-2 dark:border-slate-800">
              <div class="flex items-center gap-1 text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300">
                <Sparkles class="h-3 w-3" />
                Sự kiện SDK trả về:
              </div>
              <div class="flex flex-wrap gap-1">
                <code
                  v-for="ev in cap.events"
                  :key="ev"
                  class="rounded border border-emerald-200/80 bg-emerald-50/70 px-1.5 py-0.5 font-mono text-[10.5px] text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200"
                >
                  {{ ev }}
                </code>
              </div>
            </div>
          </div>

          <!-- Known Limits / Warnings -->
          <div
            v-if="cap.knownLimits.length > 0"
            class="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-200"
          >
            <div class="flex items-center gap-1 font-bold">
              <AlertTriangle class="h-3.5 w-3.5 shrink-0" />
              Lưu ý &amp; Rủi ro cho người dùng SDK:
            </div>
            <ul class="mt-1 list-disc space-y-0.5 pl-4">
              <li v-for="lim in cap.knownLimits" :key="lim">{{ lim }}</li>
            </ul>
          </div>
        </div>

        <!-- Footer: Jump to Logic Flow & Source Peek -->
        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              v-for="fid in cap.linkedFlowIds"
              :key="fid"
              type="button"
              class="inline-flex items-center gap-1 rounded-md border border-cyan-200 bg-cyan-50 px-2 py-1 text-[11px] font-semibold text-cyan-800 transition hover:bg-cyan-100 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-200 dark:hover:bg-cyan-500/25 dark:hover:text-cyan-100"
              @click="emit('openFlow', fid)"
            >
              <GitBranch class="h-3 w-3 shrink-0" />
              <span>Xem luồng: {{ flowTitleById.get(fid) ?? fid }}</span>
            </button>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <button
              v-for="refPath in cap.hostUsageRefs"
              :key="refPath"
              type="button"
              class="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10.5px] text-slate-600 hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-cyan-500/40 dark:hover:bg-slate-800 dark:hover:text-cyan-300"
              @click="triggerSourcePeek(refPath, `${cap.title} — ${refPath}`)"
            >
              <Code2 class="h-3 w-3 shrink-0" />
              {{ refPath }}
            </button>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { Check, Copy, Search } from 'lucide-vue-next';
import {
  CORE_BRIDGE_SPECS,
  type CoreBridgeSpecItem,
} from '../../data/miniAppBridgeCatalog';
import type { PlatformViewMode } from '../../data/schema';
import JsonCodeBlock from '../JsonCodeBlock.vue';

const props = defineProps<{
  platformMode: PlatformViewMode;
  copiedKey: string | null;
}>();

const emit = defineEmits<{
  copyValue: [key: string, value: string];
}>();

const protocolQuery = ref('');
const selectedDirection = ref<'all' | CoreBridgeSpecItem['direction']>('all');
const selectedCategory = ref<'all' | CoreBridgeSpecItem['category']>('all');

const DIRECTION_OPTIONS: Array<{
  id: 'all' | CoreBridgeSpecItem['direction'];
  label: string;
}> = [
  { id: 'all', label: 'Tất cả chiều' },
  { id: 'launch_param', label: 'Launch Params' },
  { id: 'miniapp_to_host', label: 'Mini App → Host' },
  { id: 'host_action', label: 'Custom Host Action' },
  { id: 'host_to_miniapp', label: 'Host → Mini App' },
];

const CATEGORY_OPTIONS: Array<{
  id: 'all' | CoreBridgeSpecItem['category'];
  label: string;
}> = [
  { id: 'all', label: 'Mọi nhóm' },
  { id: 'lifecycle', label: 'Vòng đời' },
  { id: 'auth', label: 'Token / Auth' },
  { id: 'permissions', label: 'Quyền RBAC' },
  { id: 'call', label: 'Cuộc gọi' },
  { id: 'autodial', label: 'Autodial' },
  { id: 'contacts', label: 'Danh bạ' },
  { id: 'navigation', label: 'Điều hướng' },
  { id: 'ui', label: 'UI / Haptic' },
];

const DIRECTION_BADGE: Record<CoreBridgeSpecItem['direction'], { label: string; cls: string }> = {
  launch_param: {
    label: 'Launch Params',
    cls: 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300',
  },
  miniapp_to_host: {
    label: 'Mini App → Host',
    cls: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-300',
  },
  host_action: {
    label: 'Custom Host Action',
    cls: 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-300',
  },
  host_to_miniapp: {
    label: 'Host → Mini App',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
};

const filteredSpecs = computed(() => {
  const q = protocolQuery.value.trim().toLowerCase();
  return CORE_BRIDGE_SPECS.filter((item) => {
    if (selectedDirection.value !== 'all' && item.direction !== selectedDirection.value) {
      return false;
    }
    if (selectedCategory.value !== 'all' && item.category !== selectedCategory.value) {
      return false;
    }
    if (!q) return true;
    const hay = [
      item.name,
      item.summary,
      item.miniAppCode,
      item.iosHandler,
      item.androidHandler,
      item.responseEvent ?? '',
      item.usedByApps.join(' '),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
});
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
    <div class="space-y-2 border-b border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/60">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="relative min-w-64 flex-1">
          <Search class="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            v-model="protocolQuery"
            type="text"
            placeholder="Tìm hàm hoặc event (VD: start_autodial, make_call, request_module_token, refresh_data)..."
            class="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-cyan-500"
          />
        </div>

        <div class="flex flex-wrap items-center gap-1">
          <button
            v-for="opt in DIRECTION_OPTIONS"
            :key="opt.id"
            type="button"
            class="rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition"
            :class="
              selectedDirection === opt.id
                ? 'border-indigo-500 bg-indigo-600 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            "
            @click="selectedDirection = opt.id"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-1">
        <button
          v-for="cat in CATEGORY_OPTIONS"
          :key="cat.id"
          type="button"
          class="rounded-md border px-2 py-0.5 text-[11px] font-medium transition"
          :class="
            selectedCategory === cat.id
              ? 'border-slate-800 bg-slate-800 text-white dark:border-cyan-500/40 dark:bg-cyan-500/20 dark:text-cyan-300'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
          "
          @click="selectedCategory = cat.id"
        >
          {{ cat.label }}
        </button>
        <span class="ml-auto font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Hiển thị {{ filteredSpecs.length }} / {{ CORE_BRIDGE_SPECS.length }} mục
        </span>
      </div>
    </div>

    <div class="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50/40 p-5 dark:bg-[#090d16]">
      <p v-if="filteredSpecs.length === 0" class="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
        Không tìm thấy hàm hay sự kiện nào khớp bộ lọc hiện tại.
      </p>

      <div
        v-for="spec in filteredSpecs"
        :key="spec.id"
        class="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900/80"
      >
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <span
                class="rounded border px-2 py-0.5 text-[10px] font-bold"
                :class="DIRECTION_BADGE[spec.direction].cls"
              >
                {{ DIRECTION_BADGE[spec.direction].label }}
              </span>
              <span class="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {{ spec.category }}
              </span>
              <span
                v-if="spec.responseEvent"
                class="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300"
              >
                ↳ {{ spec.responseEvent }}
              </span>
            </div>
            <h3 class="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
              {{ spec.name }}
            </h3>
          </div>

          <div class="flex flex-wrap gap-1">
            <span
              v-for="appTag in spec.usedByApps"
              :key="appTag"
              class="rounded-md border border-cyan-200 bg-cyan-50/70 px-2 py-0.5 font-mono text-[10px] font-medium text-cyan-800 dark:border-cyan-500/30 dark:bg-cyan-500/10 dark:text-cyan-300"
            >
              {{ appTag }}
            </span>
          </div>
        </div>

        <p class="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
          {{ spec.summary }}
        </p>

        <div class="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div class="space-y-1">
            <div class="flex items-center justify-between text-[11px]">
              <span class="font-bold text-cyan-800 dark:text-cyan-300">Code Mini App (@vbotma/sdk)</span>
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                @click="emit('copyValue', `spec-code-${spec.id}`, spec.miniAppCode)"
              >
                <Check
                  v-if="props.copiedKey === `spec-code-${spec.id}`"
                  class="h-3 w-3 text-emerald-600 dark:text-emerald-400"
                />
                <Copy v-else class="h-3 w-3" />
                {{ props.copiedKey === `spec-code-${spec.id}` ? 'Đã copy' : 'Copy Code' }}
              </button>
            </div>
            <pre class="overflow-x-auto rounded-lg border border-slate-800/90 bg-[#0b1120] p-2.5 font-mono text-[11px] leading-relaxed text-cyan-100 dark:border-slate-700/75"><code>{{ spec.miniAppCode }}</code></pre>
          </div>

          <div v-if="spec.requestJson || spec.responseJson" class="space-y-2">
            <div v-if="spec.requestJson" class="space-y-1">
              <div class="flex items-center justify-between text-[11px]">
                <span class="font-bold text-indigo-800 dark:text-indigo-300">Payload gửi lên Host</span>
                <button
                  type="button"
                  class="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  @click="emit('copyValue', `spec-req-${spec.id}`, spec.requestJson)"
                >
                  <Check
                    v-if="props.copiedKey === `spec-req-${spec.id}`"
                    class="h-3 w-3 text-emerald-600 dark:text-emerald-400"
                  />
                  <Copy v-else class="h-3 w-3" />
                  Copy
                </button>
              </div>
              <JsonCodeBlock :code="spec.requestJson" />
            </div>

            <div v-if="spec.responseJson" class="space-y-1">
              <div class="flex items-center justify-between text-[11px]">
                <span class="font-bold text-emerald-800 dark:text-emerald-300">Payload Host trả về / đẩy xuống</span>
                <button
                  type="button"
                  class="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  @click="emit('copyValue', `spec-res-${spec.id}`, spec.responseJson)"
                >
                  <Check
                    v-if="props.copiedKey === `spec-res-${spec.id}`"
                    class="h-3 w-3 text-emerald-600 dark:text-emerald-400"
                  />
                  <Copy v-else class="h-3 w-3" />
                  Copy
                </button>
              </div>
              <JsonCodeBlock :code="spec.responseJson" />
            </div>
          </div>
        </div>

        <div
          class="mt-3 grid grid-cols-1 gap-2"
          :class="props.platformMode === 'compare' ? 'md:grid-cols-2' : ''"
        >
          <div
            v-if="props.platformMode !== 'android'"
            class="rounded-lg border border-indigo-100 bg-indigo-50/50 px-3 py-2 text-[11px] dark:border-indigo-500/30 dark:bg-indigo-500/10"
          >
            <span class="font-bold text-indigo-700 dark:text-indigo-300">Host iOS: </span>
            <code class="font-mono text-slate-800 dark:text-slate-200">{{ spec.iosHandler }}</code>
          </div>
          <div
            v-if="props.platformMode !== 'ios'"
            class="rounded-lg border border-emerald-200 bg-emerald-50/45 px-3 py-2 text-[11px] dark:border-emerald-500/30 dark:bg-emerald-500/10"
          >
            <span class="font-bold text-emerald-700 dark:text-emerald-300">Host Android: </span>
            <code class="font-mono text-slate-800 dark:text-slate-200">{{ spec.androidHandler }}</code>
          </div>
        </div>

        <p
          v-if="spec.parityNote"
          class="mt-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-1.5 text-[11px] text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <span class="font-bold">Lưu ý Parity: </span>{{ spec.parityNote }}
        </p>
      </div>
    </div>
  </div>
</template>

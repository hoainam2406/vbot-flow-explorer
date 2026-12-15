<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import {
  Check,
  Code2,
  Copy,
  ListChecks,
  RotateCcw,
  Sliders,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-vue-next';
import { useToast } from '../composables/useToast';
import { copyTextToClipboard } from '../core/downloadHelper';
import { buildLiveUsageSnippet } from '../core/miniAppUiCodegen';
import type { MiniAppUiComponentEntry } from '../data/miniAppUiSchema';
import type { MiniAppUiEventLogEntry } from './MiniAppUiPreviewStage.vue';

const props = defineProps<{
  componentEntry: MiniAppUiComponentEntry;
  modelValue: Record<string, unknown>;
  activePresetId: string | null;
  importStatement: string;
  eventLogs: MiniAppUiEventLogEntry[];
}>();

const emit = defineEmits<{
  updateProp: [key: string, value: unknown];
  applyPreset: [presetId: string];
  resetProps: [];
  clearEvents: [];
}>();

const { pushToast } = useToast();

const activeTab = ref<'props' | 'code' | 'api' | 'events'>('props');
const copiedCode = ref(false);
const copiedImport = ref(false);
let copyCodeTimer: ReturnType<typeof setTimeout> | null = null;
let copyImportTimer: ReturnType<typeof setTimeout> | null = null;

const liveUsageCode = computed(() =>
  buildLiveUsageSnippet(props.componentEntry, props.modelValue),
);

const copyUsageCode = async () => {
  const ok = await copyTextToClipboard(liveUsageCode.value);
  if (!ok) {
    pushToast('Không thể copy vào clipboard', 'error');
    return;
  }
  copiedCode.value = true;
  if (copyCodeTimer) clearTimeout(copyCodeTimer);
  copyCodeTimer = setTimeout(() => {
    copiedCode.value = false;
  }, 1800);
  pushToast('Đã copy code Svelte 5', 'success');
};

const copyImportCode = async () => {
  if (!props.importStatement) return;
  const ok = await copyTextToClipboard(props.importStatement);
  if (!ok) {
    pushToast('Không thể copy import', 'error');
    return;
  }
  copiedImport.value = true;
  if (copyImportTimer) clearTimeout(copyImportTimer);
  copyImportTimer = setTimeout(() => {
    copiedImport.value = false;
  }, 1800);
  pushToast('Đã copy câu lệnh import', 'success');
};

onBeforeUnmount(() => {
  if (copyCodeTimer) clearTimeout(copyCodeTimer);
  if (copyImportTimer) clearTimeout(copyImportTimer);
});

const CHIP_HEX_SWATCHES: Record<string, string> = {
  primary: '#18181b',
  success: '#10b981',
  info: '#0ea5e9',
  warning: '#f59e0b',
  error: '#ef4444',
  blue: '#3b82f6',
  emerald: '#10b981',
  violet: '#8b5cf6',
  orange: '#f97316',
  slate: '#64748b',
};

const getSwatchColor = (val: string | number): string => {
  const s = String(val);
  if (s.startsWith('#')) return s;
  return CHIP_HEX_SWATCHES[s] ?? '#64748b';
};
</script>

<template>
  <div
    class="flex min-h-0 flex-1 flex-col overflow-hidden bg-white dark:bg-[#0b1120]"
  >
    <!-- Unified 4-Tab Workbench Bar -->
    <div
      class="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-2 dark:border-slate-800/80"
    >
      <div class="flex min-w-0 flex-wrap items-center gap-1.5">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition"
          :class="
            activeTab === 'props'
              ? 'bg-cyan-50 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-200'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
          "
          @click="activeTab = 'props'"
        >
          <Sliders class="h-3.5 w-3.5" />
          Chỉnh Props
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition"
          :class="
            activeTab === 'code'
              ? 'bg-cyan-50 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-200'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
          "
          @click="activeTab = 'code'"
        >
          <Code2 class="h-3.5 w-3.5" />
          Code (Live)
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition"
          :class="
            activeTab === 'api'
              ? 'bg-cyan-50 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-200'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
          "
          @click="activeTab = 'api'"
        >
          <ListChecks class="h-3.5 w-3.5" />
          Bảng Props ({{ props.componentEntry.propsTable.length }})
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition"
          :class="
            activeTab === 'events'
              ? 'bg-cyan-50 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-200'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
          "
          @click="activeTab = 'events'"
        >
          <Terminal class="h-3.5 w-3.5" />
          Event Log
          <span
            v-if="props.eventLogs.length > 0"
            class="rounded-full bg-emerald-100 px-1.5 font-mono text-[10px] text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
          >
            {{ props.eventLogs.length }}
          </span>
        </button>
      </div>

      <button
        v-if="activeTab === 'props'"
        type="button"
        class="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
        title="Khôi phục giá trị mặc định"
        @click="emit('resetProps')"
      >
        <RotateCcw class="h-3 w-3" />
        Reset
      </button>
      <button
        v-else-if="activeTab === 'code'"
        type="button"
        class="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        @click="copyUsageCode"
      >
        <Check v-if="copiedCode" class="h-3 w-3 text-emerald-600" />
        <Copy v-else class="h-3 w-3" />
        {{ copiedCode ? 'Đã copy' : 'Copy' }}
      </button>
      <button
        v-else-if="activeTab === 'events' && props.eventLogs.length > 0"
        type="button"
        class="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        @click="emit('clearEvents')"
      >
        <Trash2 class="h-3 w-3" />
        Xoá
      </button>
    </div>

    <!-- Tab 1: Props & Presets (v-show keeps controls mounted for live reactivity) -->
    <div v-show="activeTab === 'props'" class="flex-1 space-y-4 overflow-y-auto p-4">
      <!-- Presets -->
      <div v-if="props.componentEntry.presets.length > 0" class="space-y-2">
        <div class="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
          <Sparkles class="h-3.5 w-3.5 text-amber-500" />
          Kịch bản mẫu (Presets)
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="preset in props.componentEntry.presets"
            :key="preset.id"
            type="button"
            class="rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition"
            :class="
              props.activePresetId === preset.id
                ? 'border-cyan-500 bg-cyan-50 text-cyan-800 dark:border-cyan-400 dark:bg-cyan-500/20 dark:text-cyan-200'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800'
            "
            @click="emit('applyPreset', preset.id)"
          >
            {{ preset.label }}
          </button>
        </div>
      </div>

      <!-- Dynamic Controls (2-column grid on wide screens) -->
      <div v-if="props.componentEntry.controls.length > 0" class="grid grid-cols-1 gap-3 2xl:grid-cols-2">
        <div
          v-for="ctrl in props.componentEntry.controls"
          :key="ctrl.key"
          class="space-y-1.5 rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/50"
          :class="(ctrl.type === 'textarea' || ctrl.type === 'color') ? '2xl:col-span-2' : ''"
        >
          <div class="flex items-center justify-between gap-2">
            <label
              :for="`ctrl-${props.componentEntry.id}-${ctrl.key}`"
              class="text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              {{ ctrl.label }}
            </label>
            <code class="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
              {{ ctrl.key }}
            </code>
          </div>

          <!-- Text -->
          <input
            v-if="ctrl.type === 'text'"
            :id="`ctrl-${props.componentEntry.id}-${ctrl.key}`"
            type="text"
            :value="String(props.modelValue[ctrl.key] ?? '')"
            :placeholder="ctrl.placeholder"
            class="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            @input="emit('updateProp', ctrl.key, ($event.target as HTMLInputElement).value)"
          />

          <!-- Textarea -->
          <textarea
            v-else-if="ctrl.type === 'textarea'"
            :id="`ctrl-${props.componentEntry.id}-${ctrl.key}`"
            rows="2"
            :value="String(props.modelValue[ctrl.key] ?? '')"
            class="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            @input="emit('updateProp', ctrl.key, ($event.target as HTMLTextAreaElement).value)"
          />

          <!-- Boolean -->
          <label
            v-else-if="ctrl.type === 'boolean'"
            :for="`ctrl-${props.componentEntry.id}-${ctrl.key}`"
            class="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
          >
            <span class="text-xs text-slate-600 dark:text-slate-300">
              {{ Boolean(props.modelValue[ctrl.key]) ? 'Đang bật (true)' : 'Đang tắt (false)' }}
            </span>
            <input
              :id="`ctrl-${props.componentEntry.id}-${ctrl.key}`"
              type="checkbox"
              :checked="Boolean(props.modelValue[ctrl.key])"
              class="h-4 w-4 accent-cyan-600"
              @change="emit('updateProp', ctrl.key, ($event.target as HTMLInputElement).checked)"
            />
          </label>

          <!-- Select -->
          <select
            v-else-if="ctrl.type === 'select'"
            :id="`ctrl-${props.componentEntry.id}-${ctrl.key}`"
            :value="String(props.modelValue[ctrl.key] ?? '')"
            class="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            @change="
              (() => {
                const rawVal = ($event.target as HTMLSelectElement).value;
                const matched = ctrl.options?.find((o) => String(o.value) === rawVal);
                emit('updateProp', ctrl.key, matched ? matched.value : rawVal);
              })()
            "
          >
            <option
              v-for="opt in ctrl.options ?? []"
              :key="String(opt.value)"
              :value="String(opt.value)"
            >
              {{ opt.label }}
            </option>
          </select>

          <!-- Number -->
          <div v-else-if="ctrl.type === 'number'" class="flex items-center gap-2">
            <input
              :id="`ctrl-${props.componentEntry.id}-${ctrl.key}`"
              type="range"
              :min="ctrl.min ?? 0"
              :max="ctrl.max ?? 100"
              :step="ctrl.step ?? 1"
              :value="Number(props.modelValue[ctrl.key] ?? 0)"
              class="flex-1 accent-cyan-600"
              @input="emit('updateProp', ctrl.key, Number(($event.target as HTMLInputElement).value))"
            />
            <input
              type="number"
              :min="ctrl.min ?? 0"
              :max="ctrl.max ?? 100"
              :step="ctrl.step ?? 1"
              :value="Number(props.modelValue[ctrl.key] ?? 0)"
              class="w-16 rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              @input="emit('updateProp', ctrl.key, Number(($event.target as HTMLInputElement).value))"
            />
          </div>

          <!-- Color -->
          <div v-else-if="ctrl.type === 'color'" class="space-y-2">
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="opt in ctrl.options ?? []"
                :key="String(opt.value)"
                type="button"
                class="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition"
                :class="
                  String(props.modelValue[ctrl.key] ?? '') === String(opt.value)
                    ? 'border-cyan-500 bg-cyan-50 text-cyan-800 dark:border-cyan-400 dark:bg-cyan-500/20 dark:text-cyan-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                "
                @click="emit('updateProp', ctrl.key, opt.value)"
              >
                <span
                  v-if="opt.value !== ''"
                  class="h-2.5 w-2.5 rounded-full border border-black/15"
                  :style="{ backgroundColor: getSwatchColor(opt.value) }"
                />
                {{ opt.label }}
              </button>
            </div>
            <div class="flex items-center gap-2">
              <input
                type="color"
                :value="
                  String(props.modelValue[ctrl.key] ?? '').startsWith('#')
                    ? String(props.modelValue[ctrl.key])
                    : '#10b981'
                "
                class="h-7 w-9 cursor-pointer rounded border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950"
                @input="emit('updateProp', ctrl.key, ($event.target as HTMLInputElement).value)"
              />
              <input
                type="text"
                :value="String(props.modelValue[ctrl.key] ?? '')"
                placeholder="#10b981 hoặc tên màu"
                class="flex-1 rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                @input="emit('updateProp', ctrl.key, ($event.target as HTMLInputElement).value)"
              />
            </div>
          </div>

          <p
            v-if="ctrl.description"
            class="text-[11px] leading-snug text-slate-500 dark:text-slate-400"
          >
            {{ ctrl.description }}
          </p>
        </div>
      </div>

      <div
        v-else
        class="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400"
      >
        Component này là khối composable (trình diễn bằng cấu trúc con ở khung bên trái). Hãy tương tác trực tiếp trên giao diện thật hoặc xem code Svelte 5 ở tab Code.
      </div>
    </div>

    <!-- Tab 2: Live Code (v-show keeps live code mounted for instant copy/tests) -->
    <div v-show="activeTab === 'code'" class="flex-1 space-y-3 overflow-y-auto p-3.5">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-bold text-slate-800 dark:text-slate-200">
          Code sử dụng (Live)
        </span>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          @click="copyUsageCode"
        >
          <Check v-if="copiedCode" class="h-3.5 w-3.5 text-emerald-600" />
          <Copy v-else class="h-3.5 w-3.5" />
          {{ copiedCode ? 'Đã copy' : 'Copy Svelte code' }}
        </button>
      </div>

      <pre class="overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-100"><code>{{ liveUsageCode }}</code></pre>

      <div v-if="props.importStatement" class="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-900/50">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Quick Import</span>
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            @click="copyImportCode"
          >
            <Check v-if="copiedImport" class="h-3 w-3 text-emerald-600" />
            <Copy v-else class="h-3 w-3" />
            {{ copiedImport ? 'Đã copy' : 'Copy import' }}
          </button>
        </div>
        <div class="overflow-x-auto rounded bg-slate-950 px-2.5 py-2">
          <code class="font-mono text-[11px] text-cyan-300">{{ props.importStatement }}</code>
        </div>
      </div>
    </div>

    <!-- Tab 3: Bảng Props & Exports (Wide 4-column table) -->
    <div v-show="activeTab === 'api'" class="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
      <div v-if="props.componentEntry.propsTable.length > 0" class="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
        <table class="w-full text-left text-xs">
          <thead class="bg-slate-50 text-[11px] font-bold text-slate-600 dark:bg-slate-800/80 dark:text-slate-300">
            <tr>
              <th class="px-3 py-2">Prop</th>
              <th class="px-3 py-2">Type</th>
              <th class="px-3 py-2">Default</th>
              <th class="px-3 py-2">Mô tả</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
            <tr v-for="prop in props.componentEntry.propsTable" :key="prop.name">
              <td class="px-3 py-2 font-mono font-semibold text-slate-900 dark:text-slate-100">
                {{ prop.name }}
                <span v-if="prop.bindable" class="ml-1 rounded bg-cyan-100 px-1 text-[9px] text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300">bind</span>
                <span v-if="prop.required" class="ml-1 rounded bg-rose-100 px-1 text-[9px] text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">req</span>
              </td>
              <td class="px-3 py-2 font-mono text-[11px] text-indigo-700 dark:text-indigo-300">
                {{ prop.type }}
              </td>
              <td class="px-3 py-2 font-mono text-[11px] text-slate-500">
                {{ prop.defaultValue ?? '—' }}
              </td>
              <td class="px-3 py-2 leading-relaxed text-slate-600 dark:text-slate-300">
                {{ prop.description }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div
        v-else
        class="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400"
      >
        Component này chủ yếu sử dụng nội dung con (children snippet) hoặc props HTML chuẩn.
      </div>
    </div>

    <!-- Tab 4: Realtime Event Log -->
    <div v-show="activeTab === 'events'" class="flex-1 space-y-2 overflow-y-auto p-4">
      <div
        v-if="props.eventLogs.length === 0"
        class="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400"
      >
        Hãy bấm/nhập/chọn trực tiếp trên màn hình điện thoại bên trái để xem sự kiện realtime tại đây.
      </div>
      <div v-else class="space-y-1.5">
        <div
          v-for="ev in props.eventLogs"
          :key="ev.id"
          class="flex items-start justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] dark:border-slate-800 dark:bg-slate-950"
        >
          <div class="min-w-0">
            <span class="font-bold text-cyan-700 dark:text-cyan-400">{{ ev.source }}</span>
            <span class="mx-1 text-slate-400">→</span>
            <span class="font-semibold text-emerald-700 dark:text-emerald-400">{{ ev.eventName }}</span>
            <span v-if="ev.detailText" class="ml-2 break-all text-slate-600 dark:text-slate-300">
              {{ ev.detailText }}
            </span>
          </div>
          <span class="shrink-0 text-[10px] text-slate-400">{{ ev.timestamp }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

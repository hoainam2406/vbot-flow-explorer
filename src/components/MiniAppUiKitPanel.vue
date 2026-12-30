<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Check, Copy, Info, Package, Ruler, Search } from 'lucide-vue-next';
import { miniAppUiCatalog } from 'virtual:miniapp-ui-catalog';
import { useToast } from '../composables/useToast';
import { copyTextToClipboard } from '../core/downloadHelper';
import { buildImportStatement } from '../core/miniAppUiCodegen';
import {
  applyPresetProps,
  buildDefaultPropsMap,
  computeMiniAppUiStats,
  filterMiniAppUiComponents,
  groupMiniAppUiComponents,
  MA_UI_ORIGIN_LABELS,
} from '../core/miniAppUiEngine';
import type {
  MiniAppUiCatalogFile,
  MiniAppUiComponentEntry,
  MiniAppUiOrigin,
} from '../data/miniAppUiSchema';
import MiniAppUiGuidelinesPanel from './MiniAppUiGuidelinesPanel.vue';
import MiniAppUiPreviewStage, { type MiniAppUiEventLogEntry } from './MiniAppUiPreviewStage.vue';
import MiniAppUiPropsInspector from './MiniAppUiPropsInspector.vue';

const props = defineProps<{
  initialComponentId?: string;
}>();

const emit = defineEmits<{
  selectComponent: [componentId: string];
}>();

const { pushToast } = useToast();

const catalog = miniAppUiCatalog as MiniAppUiCatalogFile | null;
const activeSubTab = ref<'components' | 'guidelines'>('components');
const searchQuery = ref('');
const originFilter = ref<'all' | MiniAppUiOrigin>('all');
const showSetupBox = ref(false);
const copiedImport = ref(false);
let copyImportTimer: ReturnType<typeof setTimeout> | null = null;

const selectedId = ref<string>(
  props.initialComponentId &&
    catalog?.components.some((c) => c.id === props.initialComponentId)
    ? props.initialComponentId
    : catalog?.components[0]?.id ?? 'header',
);

const selectComponent = (id: string) => {
  selectedId.value = id;
  if (id) {
    emit('selectComponent', id);
  }
};

watch(
  () => props.initialComponentId,
  (nextId) => {
    if (nextId && nextId !== selectedId.value && catalog?.components.some((c) => c.id === nextId)) {
      selectedId.value = nextId;
    }
  },
);

const stats = computed(() => (catalog ? computeMiniAppUiStats(catalog) : null));

const filteredComponents = computed(() => {
  if (!catalog) return [];
  return filterMiniAppUiComponents(catalog.components, {
    query: searchQuery.value,
    origin: originFilter.value,
  });
});

const groupedComponents = computed(() => {
  if (!catalog) return [];
  return groupMiniAppUiComponents(filteredComponents.value, catalog.categories);
});

const selectedComponent = computed<MiniAppUiComponentEntry | null>(() => {
  if (!catalog) return null;
  return (
    catalog.components.find((c) => c.id === selectedId.value) ??
    filteredComponents.value[0] ??
    catalog.components[0] ??
    null
  );
});

const currentProps = ref<Record<string, unknown>>({});
const activePresetId = ref<string | null>(null);
const eventLogs = ref<MiniAppUiEventLogEntry[]>([]);

const handleEventReceived = (entry: MiniAppUiEventLogEntry) => {
  eventLogs.value = [entry, ...eventLogs.value.slice(0, 49)];
};

const handleClearEvents = () => {
  eventLogs.value = [];
};

watch(
  selectedComponent,
  (comp) => {
    if (!comp) {
      currentProps.value = {};
      activePresetId.value = null;
      return;
    }
    currentProps.value = buildDefaultPropsMap(comp);
    activePresetId.value = null;
  },
  { immediate: true },
);

const importStatement = computed(() =>
  selectedComponent.value ? buildImportStatement(selectedComponent.value) : '',
);

const selectedCategoryLabel = computed(() => {
  if (!catalog || !selectedComponent.value) return '';
  return (
    catalog.categories.find((c) => c.id === selectedComponent.value?.category)
      ?.label ?? selectedComponent.value.category
  );
});

const handleUpdateProp = (key: string, value: unknown) => {
  activePresetId.value = null;
  currentProps.value = {
    ...currentProps.value,
    [key]: value,
  };
};

const handleApplyPreset = (presetId: string) => {
  if (!selectedComponent.value) return;
  currentProps.value = applyPresetProps(selectedComponent.value, presetId);
  activePresetId.value = presetId;
};

const handleResetProps = () => {
  if (!selectedComponent.value) return;
  currentProps.value = buildDefaultPropsMap(selectedComponent.value);
  activePresetId.value = null;
};

const handleSyncFromSandbox = (
  componentId: string,
  propsPatch: Record<string, unknown>,
) => {
  if (selectedComponent.value?.id !== componentId) return;
  currentProps.value = {
    ...currentProps.value,
    ...propsPatch,
  };
};

const copyImport = async () => {
  if (!importStatement.value) return;
  const ok = await copyTextToClipboard(importStatement.value);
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

const ORIGIN_BADGE_CLS: Record<MiniAppUiOrigin, string> = {
  vbot_core: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300',
  vbot_custom: 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-300',
  shadcn_primitive: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const ORIGIN_ACTIVE_FILTER_CLS: Record<'all' | MiniAppUiOrigin, string> = {
  all: 'bg-cyan-600 text-white dark:bg-cyan-500 dark:text-slate-950',
  vbot_core: 'bg-cyan-600 text-white dark:bg-cyan-500 dark:text-slate-950',
  vbot_custom: 'bg-violet-600 text-white dark:bg-violet-500 dark:text-white',
  shadcn_primitive: 'bg-slate-700 text-white dark:bg-slate-200 dark:text-slate-950',
};
</script>

<template>
  <div
    v-if="!catalog || !selectedComponent"
    class="flex flex-1 items-center justify-center p-8 text-sm text-slate-500 dark:text-slate-400"
  >
    Chưa có dữ liệu <code>data/miniapp-ui-catalog.json</code>. Chạy <code>pnpm sync:ma-ui</code> để đồng bộ từ repo <code>vb-ma-ui</code>.
  </div>

  <div
    v-else
    class="flex min-h-0 flex-1 flex-col overflow-hidden"
  >
    <!-- Compact Sub-tab Bar: Components Playground vs UI Guidelines -->
    <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-4 py-2 dark:border-slate-800 dark:bg-slate-900/70">
      <div class="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition"
          :class="
            activeSubTab === 'components'
              ? 'bg-cyan-600 text-white'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          "
          @click="activeSubTab = 'components'"
        >
          <Package class="h-3.5 w-3.5" />
          Components ({{ catalog.components.length }})
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition"
          :class="
            activeSubTab === 'guidelines'
              ? 'bg-cyan-600 text-white'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          "
          @click="activeSubTab = 'guidelines'"
        >
          <Ruler class="h-3.5 w-3.5" />
          Quy chuẩn UI (Design System)
        </button>
      </div>
      <span class="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
        {{ catalog.packageName }} v{{ catalog.version }} · Lưới 4px · Radius 10px
      </span>
    </div>

    <MiniAppUiGuidelinesPanel v-if="activeSubTab === 'guidelines'" />

    <div
      v-else
      class="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[220px_368px_minmax(0,1fr)] lg:overflow-hidden 2xl:grid-cols-[240px_404px_minmax(0,1fr)]"
    >
    <!-- Column 1: Component Catalog Sidebar -->
    <aside class="flex min-h-0 flex-col border-b border-slate-200 bg-slate-50/70 lg:border-r lg:border-b-0 dark:border-slate-800 dark:bg-slate-900/40">
      <div class="space-y-2.5 border-b border-slate-200 p-3 dark:border-slate-800">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
            <Package class="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            <span>{{ catalog.packageName }}</span>
          </div>
          <span class="rounded-full bg-cyan-100 px-2 py-0.5 font-mono text-[10px] font-bold text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300">
            v{{ catalog.version }} · {{ stats?.total ?? catalog.components.length }}
          </span>
        </div>

        <div class="relative">
          <Search class="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Tìm component, export..."
            class="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <div class="flex flex-wrap gap-1">
          <button
            v-for="opt in [
              { id: 'all', label: `Tất cả (${catalog.components.length})` },
              { id: 'vbot_core', label: `Core (${stats?.byOrigin.vbot_core ?? 0})` },
              { id: 'vbot_custom', label: `VBot (${stats?.byOrigin.vbot_custom ?? 0})` },
              { id: 'shadcn_primitive', label: `UI (${stats?.byOrigin.shadcn_primitive ?? 0})` },
            ] as const"
            :key="opt.id"
            type="button"
            class="rounded-md px-2 py-0.5 text-[10.5px] font-semibold transition"
            :class="
              originFilter === opt.id
                ? ORIGIN_ACTIVE_FILTER_CLS[opt.id]
                : 'bg-white text-slate-600 hover:bg-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
            "
            @click="originFilter = opt.id"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <div class="max-h-56 flex-1 space-y-3 overflow-y-auto p-2.5 lg:max-h-none">
        <div
          v-if="groupedComponents.length === 0"
          class="py-8 text-center text-xs text-slate-500 dark:text-slate-400"
        >
          Không tìm thấy component phù hợp.
        </div>

        <div v-for="group in groupedComponents" :key="group.category.id" class="space-y-1">
          <div class="px-2 text-[10.5px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
            {{ group.category.label }} ({{ group.items.length }})
          </div>
          <button
            v-for="item in group.items"
            :key="item.id"
            type="button"
            class="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition"
            :class="
              selectedComponent.id === item.id
                ? 'bg-cyan-50 font-semibold text-cyan-900 ring-1 ring-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-200 dark:ring-cyan-500/35'
                : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/70'
            "
            @click="selectComponent(item.id)"
          >
            <span class="truncate">{{ item.name }}</span>
            <span
              class="shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-semibold"
              :class="ORIGIN_BADGE_CLS[item.origin]"
            >
              {{ item.origin === 'vbot_core' ? 'Core' : item.origin === 'vbot_custom' ? 'VBot' : 'UI' }}
            </span>
          </button>
        </div>
      </div>
    </aside>

    <!-- Column 2: Snug Mobile-Only Live Preview Stage -->
    <section class="flex min-h-0 min-w-0 flex-col overflow-hidden border-b border-slate-200 bg-white lg:border-r lg:border-b-0 dark:border-slate-800 dark:bg-[#0f172a]">
      <MiniAppUiPreviewStage
        :component-entry="selectedComponent"
        :current-props="currentProps"
        :sdk-version="catalog.version"
        @reset-props="handleResetProps"
        @sync-state-from-sandbox="handleSyncFromSandbox"
        @event-received="handleEventReceived"
      />
    </section>

    <!-- Column 3: Component Details & Unified Workbench -->
    <section class="flex min-h-0 min-w-0 flex-col overflow-hidden bg-white dark:bg-[#0b1120]">
      <!-- Component Information Header -->
      <div class="shrink-0 space-y-2.5 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div class="min-w-0 space-y-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <h3 class="text-base font-bold text-slate-900 dark:text-slate-100">
                {{ selectedComponent.name }}
              </h3>
              <span
                class="rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                :class="ORIGIN_BADGE_CLS[selectedComponent.origin]"
              >
                {{ MA_UI_ORIGIN_LABELS[selectedComponent.origin] }}
              </span>
              <span
                v-if="selectedCategoryLabel"
                class="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10.5px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                {{ selectedCategoryLabel }}
              </span>
            </div>
            <p class="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {{ selectedComponent.description }}
            </p>
          </div>

          <button
            type="button"
            class="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
            @click="showSetupBox = !showSetupBox"
          >
            <Info class="h-3.5 w-3.5 text-cyan-600" />
            Cách cài đặt @vbotma/ui
          </button>
        </div>

        <!-- Setup Guide Drawer -->
        <div
          v-if="showSetupBox"
          class="space-y-2 rounded-lg border border-cyan-200 bg-cyan-50/50 p-3 text-xs dark:border-cyan-500/30 dark:bg-cyan-500/10"
        >
          <div class="font-bold text-cyan-900 dark:text-cyan-200">
            Cài đặt &amp; cấu hình Tailwind v4 cho Mini App mới
          </div>
          <pre class="overflow-x-auto rounded bg-slate-950 p-2.5 font-mono text-[11px] text-slate-100"><code>{{ catalog.installSnippet }}</code></pre>
          <pre class="overflow-x-auto rounded bg-slate-950 p-2.5 font-mono text-[11px] text-slate-100"><code>{{ catalog.cssSetupSnippet }}</code></pre>
        </div>

        <!-- Quick Import Bar -->
        <div class="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-950 px-3 py-1.5 text-slate-100 dark:border-slate-800">
          <code class="truncate font-mono text-xs text-cyan-300" :title="importStatement">
            {{ importStatement }}
          </code>
          <button
            type="button"
            class="inline-flex shrink-0 items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-100 hover:bg-slate-700"
            @click="copyImport"
          >
            <Check v-if="copiedImport" class="h-3.5 w-3.5 text-emerald-400" />
            <Copy v-else class="h-3.5 w-3.5" />
            {{ copiedImport ? 'Đã copy' : 'Copy import' }}
          </button>
        </div>

        <!-- Component Notes -->
        <div
          v-if="selectedComponent.notes?.length"
          class="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11.5px] leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <div v-for="note in selectedComponent.notes" :key="note">• {{ note }}</div>
        </div>
      </div>

      <!-- Unified 4-Tab Workbench (Chỉnh Props | Code | Bảng Props | Event Log) -->
      <MiniAppUiPropsInspector
        :component-entry="selectedComponent"
        :model-value="currentProps"
        :active-preset-id="activePresetId"
        :import-statement="importStatement"
        :event-logs="eventLogs"
        @update-prop="handleUpdateProp"
        @apply-preset="handleApplyPreset"
        @reset-props="handleResetProps"
        @clear-events="handleClearEvents"
      />
    </section>
    </div>
  </div>
</template>

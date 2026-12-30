<script setup lang="ts">
import { computed } from 'vue';
import {
  ArrowLeftRight,
  PanelLeftClose,
  PanelLeftOpen,
  PhoneCall,
  Search,
} from 'lucide-vue-next';
import { SDK_GROUP_LABELS, SDK_PLATFORM_LABELS } from '../../core/sdkEngine';
import type { SdkGroup, SdkPackage, SdkVisibility } from '../../data/sdkSchema';

const props = defineProps<{
  sdks: SdkPackage[];
  totalCount: number;
  selectedSdkId: string;
  collapsed: boolean;
  groupFilter: 'all' | SdkGroup;
  visibilityFilter: 'all' | SdkVisibility;
  query: string;
}>();

const emit = defineEmits<{
  'update:selectedSdkId': [sdkId: string];
  'update:collapsed': [value: boolean];
  'update:groupFilter': [value: 'all' | SdkGroup];
  'update:visibilityFilter': [value: 'all' | SdkVisibility];
  'update:query': [value: string];
}>();

const callSdks = computed(() => props.sdks.filter((s) => s.group === 'call'));
const miniAppSdks = computed(() => props.sdks.filter((s) => s.group === 'miniapp'));

const sidebarGroupSections = computed(() =>
  [
    {
      id: 'call' as const,
      label: SDK_GROUP_LABELS.call,
      icon: PhoneCall,
      headingCls: 'text-indigo-700 dark:text-indigo-300',
      activeCls:
        'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500/30 dark:border-indigo-400 dark:bg-indigo-500/15',
      sdks: callSdks.value,
    },
    {
      id: 'miniapp' as const,
      label: SDK_GROUP_LABELS.miniapp,
      icon: ArrowLeftRight,
      headingCls: 'text-cyan-700 dark:text-cyan-300',
      activeCls:
        'border-cyan-500 bg-cyan-50/70 ring-1 ring-cyan-500/30 dark:border-cyan-400 dark:bg-cyan-500/15',
      sdks: miniAppSdks.value,
    },
  ].filter((section) => section.sdks.length > 0),
);

const hasVersionDrift = (sdk: SdkPackage): boolean =>
  Boolean(sdk.publishedVersion && sdk.publishedVersion !== sdk.currentVersion);

const shortPlatformTag = (platform: SdkPackage['platform']): string => {
  if (platform === 'ios') return 'iOS';
  if (platform === 'android') return 'AND';
  if (platform === 'web') return 'WEB';
  if (platform === 'flutter') return 'FLT';
  if (platform === 'react_native') return 'RN';
  return 'DSK';
};
</script>

<template>
  <aside
    class="flex shrink-0 flex-col border-b border-slate-200 bg-white transition-all duration-200 lg:border-r lg:border-b-0 dark:border-slate-800 dark:bg-[#0b1120]"
    :class="props.collapsed ? 'lg:w-14' : 'lg:w-[340px] xl:w-[360px]'"
  >
    <!-- Sidebar Top Toggle Bar -->
    <div
      class="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 px-3 py-2 dark:border-slate-800/80"
      :class="props.collapsed ? 'lg:justify-center lg:px-2' : ''"
    >
      <span
        v-if="!props.collapsed"
        class="text-xs font-bold text-slate-800 dark:text-slate-100"
      >
        Danh sách SDK ({{ props.sdks.length }}/{{ props.totalCount }})
      </span>
      <button
        type="button"
        :title="props.collapsed ? 'Mở rộng danh sách SDK' : 'Thu gọn danh sách SDK'"
        :aria-label="props.collapsed ? 'Mở rộng danh sách SDK' : 'Thu gọn danh sách SDK'"
        class="hidden rounded-lg p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 lg:inline-flex dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        @click="emit('update:collapsed', !props.collapsed)"
      >
        <PanelLeftOpen v-if="props.collapsed" class="h-4 w-4" />
        <PanelLeftClose v-else class="h-4 w-4" />
      </button>
    </div>

    <!-- Collapsed Icon Rail (Desktop lg+) -->
    <div
      v-if="props.collapsed"
      class="hidden min-h-0 flex-1 flex-col items-center gap-2 overflow-y-auto px-1.5 py-3 lg:flex"
    >
      <button
        v-for="sdk in props.sdks"
        :key="sdk.id"
        type="button"
        :title="`${sdk.name} — v${sdk.currentVersion} (${sdk.flows.length} luồng)`"
        class="flex h-9 w-10 shrink-0 flex-col items-center justify-center rounded-lg border text-[10px] font-bold transition"
        :class="
          props.selectedSdkId === sdk.id
            ? sdk.group === 'call'
              ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-500/30 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200'
              : 'border-cyan-500 bg-cyan-50 text-cyan-700 ring-1 ring-cyan-500/30 dark:border-cyan-400 dark:bg-cyan-500/20 dark:text-cyan-200'
            : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
        "
        @click="emit('update:selectedSdkId', sdk.id)"
      >
        <span>{{ shortPlatformTag(sdk.platform) }}</span>
        <span class="text-[8px] font-medium opacity-75">
          {{ sdk.group === 'call' ? 'CALL' : 'MINI' }}
        </span>
      </button>
    </div>

    <!-- Expanded Filters + Scrollable SDK List -->
    <template v-else>
      <div class="shrink-0 space-y-2 border-b border-slate-200/80 p-3 dark:border-slate-800/80">
        <div class="relative">
          <Search class="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            :value="props.query"
            type="text"
            placeholder="Tìm tên SDK, package, repo, OS..."
            class="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            @input="emit('update:query', ($event.target as HTMLInputElement).value)"
          />
        </div>

        <div class="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            class="whitespace-nowrap rounded-md px-2 py-1 text-center transition"
            :class="
              props.groupFilter === 'all'
                ? 'bg-slate-900 text-white dark:bg-slate-700'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            "
            @click="emit('update:groupFilter', 'all')"
          >
            Tất cả ({{ props.totalCount }})
          </button>
          <button
            type="button"
            class="inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 py-1 transition"
            :class="
              props.groupFilter === 'call'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            "
            @click="emit('update:groupFilter', 'call')"
          >
            <PhoneCall class="h-3 w-3 shrink-0" />
            <span>SDK Call (OS)</span>
          </button>
          <button
            type="button"
            class="inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 py-1 transition"
            :class="
              props.groupFilter === 'miniapp'
                ? 'bg-cyan-600 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            "
            @click="emit('update:groupFilter', 'miniapp')"
          >
            <ArrowLeftRight class="h-3 w-3 shrink-0" />
            <span>SDK Mini App</span>
          </button>
        </div>

        <div class="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10.5px] font-semibold dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            class="whitespace-nowrap rounded-md px-2 py-1 text-center transition"
            :class="
              props.visibilityFilter === 'all'
                ? 'bg-slate-900 text-white dark:bg-slate-700'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            "
            @click="emit('update:visibilityFilter', 'all')"
          >
            Mọi phạm vi
          </button>
          <button
            type="button"
            class="whitespace-nowrap rounded-md px-2 py-1 text-center transition"
            :class="
              props.visibilityFilter === 'private'
                ? 'bg-slate-900 text-white dark:bg-slate-700'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            "
            @click="emit('update:visibilityFilter', 'private')"
          >
            Nội bộ
          </button>
          <button
            type="button"
            class="whitespace-nowrap rounded-md px-2 py-1 text-center transition"
            :class="
              props.visibilityFilter === 'public'
                ? 'bg-amber-600 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            "
            @click="emit('update:visibilityFilter', 'public')"
          >
            Public
          </button>
        </div>
      </div>

      <div class="max-h-72 min-h-0 flex-1 space-y-3 overflow-y-auto p-3 lg:max-h-none">
        <div v-for="section in sidebarGroupSections" :key="section.id" class="space-y-1.5">
          <div
            class="flex items-center gap-1.5 px-1 text-[10.5px] font-bold tracking-wider uppercase"
            :class="section.headingCls"
          >
            <component :is="section.icon" class="h-3.5 w-3.5" />
            <span>{{ section.label }}</span>
          </div>
          <div class="space-y-1.5">
            <button
              v-for="sdk in section.sdks"
              :key="sdk.id"
              type="button"
              class="w-full min-w-0 rounded-lg border p-2.5 text-left transition"
              :class="
                props.selectedSdkId === sdk.id
                  ? section.activeCls
                  : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-slate-700'
              "
              @click="emit('update:selectedSdkId', sdk.id)"
            >
              <!-- Row 1: SDK Name + Version Pill -->
              <div class="flex items-center justify-between gap-2">
                <span
                  class="min-w-0 flex-1 truncate text-xs font-bold text-slate-900 dark:text-slate-100"
                  :title="sdk.name"
                >
                  {{ sdk.name }}
                </span>
                <span
                  class="max-w-[120px] shrink-0 truncate rounded-md bg-emerald-100 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300"
                  :title="sdk.currentVersion"
                >
                  v{{ sdk.currentVersion }}
                </span>
              </div>

              <!-- Row 2: Platform + Visibility + Flows/Snapshots Counts -->
              <div class="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                <span class="rounded bg-slate-200/80 px-1.5 py-0.5 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {{ SDK_PLATFORM_LABELS[sdk.platform] }}
                </span>
                <span
                  class="rounded px-1.5 py-0.5 font-semibold"
                  :class="
                    sdk.visibility === 'public'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  "
                >
                  {{ sdk.visibility === 'public' ? 'Public' : 'Nội bộ' }}
                </span>
                <span class="ml-auto text-slate-500 dark:text-slate-400">
                  {{ sdk.flows.length }} luồng · {{ sdk.versionSnapshots.length }} mốc
                </span>
              </div>

              <!-- Row 3: Package Name -->
              <div
                class="mt-1 truncate font-mono text-[10.5px] text-slate-500 dark:text-slate-400"
                :title="sdk.packageName"
              >
                {{ sdk.packageName }}
              </div>

              <!-- Row 4: Full-width Published Drift Badge (no horizontal squeeze) -->
              <span
                v-if="hasVersionDrift(sdk)"
                :title="`Đã publish: ${sdk.publishedVersion}`"
                class="mt-1.5 block max-w-full truncate rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
              >
                Pub: {{ sdk.publishedVersion }}
              </span>
            </button>
          </div>
        </div>

        <div
          v-if="props.sdks.length === 0"
          class="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400"
        >
          Không tìm thấy SDK nào khớp bộ lọc.
        </div>
      </div>
    </template>
  </aside>
</template>

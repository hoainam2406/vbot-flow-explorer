<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  Check,
  Copy,
  ExternalLink,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Terminal,
} from 'lucide-vue-next';
import {
  MINI_APP_SIMULATOR_FLOWS,
  resolveActionFlowTarget,
  type MiniAppCatalogEntry,
} from '../../data/miniAppBridgeCatalog';
import type {
  MiniAppLocalScanReport,
  MiniAppRegistryRecord,
} from '../../data/miniAppRegistrySchema';
import type { PlatformViewMode } from '../../data/schema';

const props = defineProps<{
  registryApps: MiniAppRegistryRecord[];
  activeCatalog: MiniAppCatalogEntry[];
  registryById: Map<string, MiniAppRegistryRecord>;
  activeBranchId: string;
  platformMode: PlatformViewMode;
  standaloneMode?: boolean;
  scanningLocal: boolean;
  scanReport: MiniAppLocalScanReport | null;
  copiedKey: string | null;
  query: string;
}>();

const emit = defineEmits<{
  'update:query': [value: string];
  copyValue: [key: string, value: string];
  scanLocal: [];
  createApp: [];
  editApp: [app: MiniAppRegistryRecord];
  openDevStudio: [appId: string];
  runFlow: [flowId: string, subFlowId?: string];
  openPermissions: [appId: string];
  jumpNode: [nodeId: string];
}>();

const selectedPlacement = ref<'all' | MiniAppCatalogEntry['placement']>('all');
const selectedBridgeTier = ref<'all' | MiniAppCatalogEntry['bridgeTier']>('all');

const PLACEMENT_OPTIONS = computed<Array<{
  id: 'all' | MiniAppCatalogEntry['placement'];
  label: string;
}>>(() => [
  { id: 'all', label: `Tất cả vị trí (${props.activeCatalog.length})` },
  { id: 'features_hub', label: 'Trang Tính năng' },
  { id: 'inline_tab', label: 'Tab chính' },
  { id: 'in_call', label: 'Trong cuộc gọi' },
  { id: 'child_app', label: 'Mini App con' },
  { id: 'hidden_setting', label: 'Cài đặt ẩn' },
]);

const PLACEMENT_BADGE: Record<MiniAppCatalogEntry['placement'], { label: string; cls: string }> = {
  inline_tab: {
    label: 'Tab chính',
    cls: 'border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-300',
  },
  features_hub: {
    label: 'Trang Tính năng',
    cls: 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300',
  },
  in_call: {
    label: 'Trong cuộc gọi',
    cls: 'border-blue-200 bg-blue-50 text-blue-800 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-300',
  },
  child_app: {
    label: 'Mini App con',
    cls: 'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-300',
  },
  hidden_setting: {
    label: 'Cài đặt ẩn',
    cls: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
};

const ACCESS_BADGE: Record<MiniAppCatalogEntry['accessLevel'], { label: string; cls: string }> = {
  everyone: {
    label: 'Mọi tài khoản',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  member_perm: {
    label: 'Theo quyền Member',
    cls: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-300',
  },
  admin_only: {
    label: 'Chỉ Admin',
    cls: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300',
  },
};

const filteredCatalog = computed<MiniAppRegistryRecord[]>(() => {
  const q = props.query.trim().toLowerCase();
  return props.registryApps.filter((app) => {
    if (selectedPlacement.value !== 'all' && app.placement !== selectedPlacement.value) {
      return false;
    }
    if (selectedBridgeTier.value !== 'all' && app.bridgeTier !== selectedBridgeTier.value) {
      return false;
    }
    if (!q) return true;
    const hay = [
      app.id,
      app.nameVi,
      app.nameEn,
      app.category,
      app.lifecycle,
      app.version,
      app.iosPermissionRule,
      app.androidPermissionRule,
      (app.customActions ?? []).join(' '),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
});

const getFlowSubCount = (flowId?: string): number => {
  if (!flowId) return 0;
  return MINI_APP_SIMULATOR_FLOWS.find((f) => f.id === flowId)?.subFlows?.length ?? 0;
};

const runActionChip = (action: string, app: MiniAppRegistryRecord) => {
  const target = resolveActionFlowTarget(action, app.id);
  if (target) {
    emit('runFlow', target.flowId, target.subFlowId);
    return;
  }
  if (app.simulatorFlowId) {
    emit('runFlow', app.simulatorFlowId);
  }
};
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
    <div class="space-y-2 border-b border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/60">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="relative min-w-64 flex-1">
          <Search class="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            :value="props.query"
            type="text"
            placeholder="Tìm theo appId (vb-ma-...), tên tiếng Việt/Anh, nhóm hoặc quyền..."
            class="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
            @input="emit('update:query', ($event.target as HTMLInputElement).value)"
          />
        </div>

        <div class="flex flex-wrap items-center gap-1">
          <button
            v-for="opt in PLACEMENT_OPTIONS"
            :key="opt.id"
            type="button"
            class="rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition"
            :class="
              selectedPlacement === opt.id
                ? 'border-cyan-600 bg-cyan-600 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            "
            @click="selectedPlacement = opt.id"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
        <button
          type="button"
          class="rounded-md border px-2.5 py-0.5 font-semibold transition"
          :class="
            selectedBridgeTier === 'all'
              ? 'border-slate-800 bg-slate-800 text-white dark:border-cyan-500/40 dark:bg-cyan-500/20 dark:text-cyan-300'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
          "
          @click="selectedBridgeTier = 'all'"
        >
          Mọi loại Bridge
        </button>
        <button
          type="button"
          class="rounded-md border px-2.5 py-0.5 font-semibold transition"
          :class="
            selectedBridgeTier === 'custom_bridge'
              ? 'border-indigo-600 bg-indigo-600 text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
          "
          @click="selectedBridgeTier = 'custom_bridge'"
        >
          Có Custom Host Action / Event riêng
        </button>
        <button
          type="button"
          class="rounded-md border px-2.5 py-0.5 font-semibold transition"
          :class="
            selectedBridgeTier === 'core_sdk'
              ? 'border-slate-700 bg-slate-700 text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
          "
          @click="selectedBridgeTier = 'core_sdk'"
        >
          Dùng chuẩn Core SDK
        </button>
        <span class="ml-auto font-mono font-medium text-slate-500 dark:text-slate-400">
          {{ filteredCatalog.length }} / {{ props.registryApps.length }} Mini App · Nhánh: {{ props.activeBranchId }}
        </span>
        <button
          v-if="!props.standaloneMode"
          type="button"
          :disabled="props.scanningLocal"
          class="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25 dark:hover:text-indigo-100"
          @click="emit('scanLocal')"
        >
          <RefreshCw class="h-3 w-3" :class="props.scanningLocal ? 'animate-spin' : ''" />
          Quét vb-ma-* (Drift)
        </button>
        <button
          v-if="!props.standaloneMode"
          type="button"
          class="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500"
          @click="emit('createApp')"
        >
          <Plus class="h-3 w-3" />
          Thêm Mini App
        </button>
      </div>

      <!-- Local Repo Drift Radar Panel -->
      <div
        v-if="props.scanReport"
        class="rounded-xl border border-indigo-200 bg-indigo-50/50 p-2.5 text-[11px] dark:border-indigo-500/30 dark:bg-indigo-500/10"
      >
        <div class="flex flex-wrap items-center justify-between gap-2 font-semibold text-indigo-900 dark:text-indigo-200">
          <span>
            Drift Radar: {{ props.scanReport.items.length }} repo local · Target SDK {{ props.scanReport.targetWebSdk }} / UI {{ props.scanReport.targetUiKit }}
          </span>
          <span class="font-mono">
            {{ props.scanReport.issueCount }} cảnh báo
          </span>
        </div>
        <div class="mt-1.5 grid grid-cols-1 gap-1.5 md:grid-cols-2 xl:grid-cols-3">
          <div
            v-for="item in props.scanReport.items"
            :key="item.repoName"
            class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900/80"
          >
            <div class="flex items-center justify-between gap-1">
              <span class="font-mono font-bold text-slate-900 dark:text-cyan-300">{{ item.repoName }}</span>
              <span class="font-mono text-[10px] text-slate-500">v{{ item.manifestVersion ?? item.packageVersion ?? 'n/a' }}</span>
            </div>
            <div class="text-[10px] text-slate-500 dark:text-slate-400">
              sdk {{ item.webSdkVersion ?? 'n/a' }} · ui {{ item.uiKitVersion ?? 'n/a' }}
            </div>
            <div v-if="item.driftIssues.length" class="mt-1 text-[10px] font-medium text-amber-700 dark:text-amber-300">
              ⚠️ {{ item.driftIssues.join(' · ') }}
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto bg-slate-50/40 p-5 dark:bg-[#090d16]">
      <p v-if="filteredCatalog.length === 0" class="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
        Không tìm thấy Mini App nào phù hợp với bộ lọc.
      </p>

      <div v-else class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        <div
          v-for="app in filteredCatalog"
          :key="app.id"
          class="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs transition hover:border-cyan-300 dark:border-slate-800 dark:bg-slate-900/80 dark:hover:border-cyan-500/50"
        >
          <div class="space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-1.5">
              <span
                class="rounded border px-2 py-0.5 text-[10px] font-bold"
                :class="PLACEMENT_BADGE[app.placement].cls"
              >
                {{ PLACEMENT_BADGE[app.placement].label }}
              </span>
              <div class="flex flex-wrap items-center gap-1">
                <span
                  class="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  v{{ app.version }}
                </span>
                <span
                  class="rounded border px-1.5 py-0.5 text-[9.5px] font-semibold"
                  :class="
                    app.lifecycle === 'active'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : app.lifecycle === 'beta'
                        ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300'
                        : app.lifecycle === 'deprecated'
                          ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300'
                          : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  "
                >
                  {{ app.lifecycle }}
                </span>
                <span
                  class="rounded border px-1.5 py-0.5 text-[9.5px] font-semibold"
                  :class="
                    app.signatureStatus === 'signed'
                      ? 'border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-300'
                      : app.signatureStatus === 'unsigned'
                        ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300'
                        : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                  "
                >
                  {{ app.signatureStatus }}
                </span>
                <span
                  class="rounded border px-2 py-0.5 text-[10px] font-semibold"
                  :class="ACCESS_BADGE[app.accessLevel].cls"
                >
                  {{ ACCESS_BADGE[app.accessLevel].label }}
                </span>
              </div>
            </div>

            <div>
              <div class="text-sm font-bold text-slate-900 dark:text-slate-100">
                {{ app.nameVi }}
              </div>
              <div class="mt-0.5 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800 transition hover:border-cyan-300 hover:bg-cyan-50 dark:border-slate-700 dark:bg-slate-800 dark:text-cyan-300 dark:hover:border-cyan-500/40 dark:hover:bg-slate-700 dark:hover:text-cyan-200"
                  title="Copy Mini App ID"
                  @click="emit('copyValue', `app-id-${app.id}`, app.id)"
                >
                  {{ app.id }}
                  <Check
                    v-if="props.copiedKey === `app-id-${app.id}`"
                    class="h-2.5 w-2.5 text-emerald-600 dark:text-emerald-400"
                  />
                  <Copy v-else class="h-2.5 w-2.5 text-slate-400" />
                </button>
                <span class="text-[11px] text-slate-500 dark:text-slate-400">
                  {{ app.nameEn }} · {{ app.category }}
                </span>
              </div>
            </div>

            <div class="space-y-1 rounded-lg bg-slate-50 p-2 text-[11px] text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
              <div v-if="props.platformMode !== 'android'">
                <span class="font-bold text-indigo-700 dark:text-indigo-300">iOS: </span>{{ app.iosPermissionRule }}
              </div>
              <div v-if="props.platformMode !== 'ios'">
                <span class="font-bold text-emerald-700 dark:text-emerald-300">Android: </span>{{ app.androidPermissionRule }}
              </div>
            </div>

            <div v-if="app.customActions?.length" class="space-y-1">
              <div class="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                Bấm từng sự kiện để mở sơ đồ riêng:
              </div>
              <div class="flex flex-wrap gap-1">
                <button
                  v-for="act in app.customActions"
                  :key="act"
                  type="button"
                  title="Mở sơ đồ chạy thử cho sự kiện này"
                  class="inline-flex cursor-pointer items-center gap-1 rounded border border-indigo-200 bg-indigo-50/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-indigo-800 transition hover:border-indigo-400 hover:bg-indigo-100 hover:text-indigo-900 dark:border-cyan-500/30 dark:bg-cyan-500/12 dark:text-cyan-300 dark:hover:bg-cyan-500/20"
                  @click="runActionChip(act, app)"
                >
                  <PlayCircle class="h-2.5 w-2.5 shrink-0 opacity-70" />
                  <span>{{ act }}</span>
                </button>
              </div>
            </div>

            <p
              v-if="props.registryById.get(app.id)?.branchNotes?.[props.activeBranchId]"
              class="rounded border border-indigo-200 bg-indigo-50/70 px-2 py-1 text-[10px] leading-snug text-indigo-900 dark:border-indigo-500/35 dark:bg-indigo-500/10 dark:text-indigo-200"
            >
              <strong>[{{ props.activeBranchId }}]</strong>
              {{ props.registryById.get(app.id)?.branchNotes?.[props.activeBranchId] }}
            </p>
            <p
              v-if="app.parityNote"
              class="rounded border border-amber-200 bg-amber-50/70 px-2 py-1 text-[10px] leading-snug text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200"
            >
              {{ app.parityNote }}
            </p>
          </div>

          <div class="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
            <button
              v-if="!props.standaloneMode"
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              @click="emit('editApp', app)"
            >
              <Pencil class="h-3 w-3" />
              Sửa
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-cyan-200 bg-cyan-50 px-2.5 py-1 text-[11px] font-semibold text-cyan-800 transition hover:bg-cyan-100 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25"
              @click="emit('openDevStudio', app.id)"
            >
              <Terminal class="h-3 w-3" />
              Mở Dev Studio
            </button>
            <button
              v-if="app.simulatorFlowId"
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
              @click="emit('runFlow', app.simulatorFlowId)"
            >
              <PlayCircle class="h-3 w-3" />
              {{
                getFlowSubCount(app.simulatorFlowId) > 0
                  ? `Chạy thử (${getFlowSubCount(app.simulatorFlowId)} sơ đồ)`
                  : 'Chạy thử luồng'
              }}
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
              @click="emit('openPermissions', app.id)"
            >
              <ShieldCheck class="h-3 w-3" />
              Quyền RBAC
            </button>
            <button
              v-if="app.relatedNodeId && !props.standaloneMode"
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              @click="emit('jumpNode', app.relatedNodeId)"
            >
              Xem trên sơ đồ
              <ExternalLink class="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

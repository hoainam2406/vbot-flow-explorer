<script setup lang="ts">
import { Pencil, Plus, Trash2 } from 'lucide-vue-next';
import { SDK_COMPAT_STATUS_LABELS } from '../../core/sdkEngine';
import type { SdkCompatibilityRow, SdkCompatibilityStatus } from '../../data/sdkSchema';

const props = defineProps<{
  rows: SdkCompatibilityRow[];
  totalCount: number;
  statusFilter: 'all' | SdkCompatibilityStatus;
}>();

const emit = defineEmits<{
  'update:statusFilter': [value: 'all' | SdkCompatibilityStatus];
  createRow: [];
  editRow: [row: SdkCompatibilityRow];
  deleteRow: [row: SdkCompatibilityRow];
}>();

const compatBadgeClass = (status: SdkCompatibilityStatus) => {
  if (status === 'verified') {
    return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30';
  }
  if (status === 'testing') {
    return 'bg-sky-50 text-sky-700 ring-1 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/30';
  }
  if (status === 'warning') {
    return 'bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30';
  }
  return 'bg-rose-50 text-rose-700 ring-1 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30';
};
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
    <div class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-[#0d1424]">
      <div class="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-semibold dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          class="rounded-md px-2.5 py-1.5 transition"
          :class="props.statusFilter === 'all' ? 'bg-slate-900 text-white dark:bg-slate-700' : 'text-slate-600 dark:text-slate-400'"
          @click="emit('update:statusFilter', 'all')"
        >
          Tất cả ({{ props.totalCount }})
        </button>
        <button
          v-for="(label, statusKey) in SDK_COMPAT_STATUS_LABELS"
          :key="statusKey"
          type="button"
          class="rounded-md px-2.5 py-1.5 transition"
          :class="props.statusFilter === statusKey ? 'bg-slate-900 text-white dark:bg-slate-700' : 'text-slate-600 dark:text-slate-400'"
          @click="emit('update:statusFilter', statusKey)"
        >
          {{ label }}
        </button>
      </div>

      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
        @click="emit('createRow')"
      >
        <Plus class="h-3.5 w-3.5" />
        Thêm dòng tương thích
      </button>
    </div>

    <div class="min-h-0 flex-1 overflow-auto p-5">
      <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
        <table class="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
          <thead class="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase dark:bg-slate-950/60 dark:text-slate-400">
            <tr>
              <th class="px-3 py-2.5">Host Release</th>
              <th class="px-3 py-2.5">Trạng thái</th>
              <th class="px-3 py-2.5">Call iOS</th>
              <th class="px-3 py-2.5">Call Android</th>
              <th class="px-3 py-2.5">VbMaSDK iOS</th>
              <th class="px-3 py-2.5">vb-ma-android-sdk</th>
              <th class="px-3 py-2.5">@vbotma/sdk</th>
              <th class="px-3 py-2.5">Min OS</th>
              <th class="px-3 py-2.5">Ghi chú</th>
              <th class="px-3 py-2.5 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
            <tr
              v-for="row in props.rows"
              :key="row.id"
              class="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
            >
              <td class="px-3 py-2.5 align-top">
                <div class="font-bold text-slate-900 dark:text-slate-100">{{ row.hostRelease }}</div>
                <div v-if="row.branch" class="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                  {{ row.branch }}
                </div>
              </td>
              <td class="px-3 py-2.5 align-top">
                <span
                  class="inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                  :class="compatBadgeClass(row.status)"
                >
                  {{ SDK_COMPAT_STATUS_LABELS[row.status] }}
                </span>
                <div v-if="row.verifiedAt" class="mt-1 font-mono text-[10px] text-slate-400">
                  {{ row.verifiedAt }}
                </div>
              </td>
              <td class="px-3 py-2.5 align-top font-mono text-[11px] text-slate-800 dark:text-slate-200">
                {{ row.callIosVersion }}
              </td>
              <td class="px-3 py-2.5 align-top font-mono text-[11px] text-slate-800 dark:text-slate-200">
                {{ row.callAndroidVersion }}
              </td>
              <td class="px-3 py-2.5 align-top font-mono text-[11px] text-slate-800 dark:text-slate-200">
                {{ row.miniAppHostIosVersion }}
              </td>
              <td class="px-3 py-2.5 align-top font-mono text-[11px] text-slate-800 dark:text-slate-200">
                {{ row.miniAppHostAndroidVersion }}
              </td>
              <td class="px-3 py-2.5 align-top font-mono text-[11px] text-cyan-700 dark:text-cyan-300">
                {{ row.miniAppWebSdkRange }}
              </td>
              <td class="px-3 py-2.5 align-top text-[11px] text-slate-600 dark:text-slate-300">
                <div>{{ row.minIosOs }}</div>
                <div>{{ row.minAndroidApi }}</div>
              </td>
              <td class="max-w-xs px-3 py-2.5 align-top text-[11px] text-slate-600 dark:text-slate-300">
                {{ row.notes ?? '-' }}
              </td>
              <td class="px-3 py-2.5 align-top text-right">
                <div class="inline-flex items-center gap-1">
                  <button
                    type="button"
                    title="Sửa dòng"
                    class="rounded p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                    @click="emit('editRow', row)"
                  >
                    <Pencil class="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Xóa dòng"
                    class="rounded p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/20"
                    @click="emit('deleteRow', row)"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ExternalLink, Pencil, Plus, Search, Trash2 } from 'lucide-vue-next';
import {
  SDK_RELEASE_CHANNEL_LABELS,
  type flattenSdkReleases,
} from '../../core/sdkEngine';
import type { SdkPackage, SdkReleaseChannel, SdkReleaseEntry } from '../../data/sdkSchema';

const props = defineProps<{
  sdks: SdkPackage[];
  releases: ReturnType<typeof flattenSdkReleases>;
  sdkFilter: string;
  channelFilter: 'all' | SdkReleaseChannel;
  breakingOnly: boolean;
  query: string;
  hasReleaseTarget: boolean;
}>();

const emit = defineEmits<{
  'update:sdkFilter': [value: string];
  'update:channelFilter': [value: 'all' | SdkReleaseChannel];
  'update:breakingOnly': [value: boolean];
  'update:query': [value: string];
  createRelease: [];
  editRelease: [sdk: SdkPackage, release: SdkReleaseEntry];
  deleteRelease: [sdk: SdkPackage, version: string];
}>();
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
    <div class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-[#0d1424]">
      <div class="flex flex-wrap items-center gap-2">
        <select
          :value="props.sdkFilter"
          class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          @change="emit('update:sdkFilter', ($event.target as HTMLSelectElement).value)"
        >
          <option value="all">Tất cả SDK</option>
          <option v-for="sdk in props.sdks" :key="sdk.id" :value="sdk.id">
            {{ sdk.name }}
          </option>
        </select>

        <select
          :value="props.channelFilter"
          class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          @change="
            emit(
              'update:channelFilter',
              ($event.target as HTMLSelectElement).value as 'all' | SdkReleaseChannel,
            )
          "
        >
          <option value="all">Mọi kênh</option>
          <option v-for="(label, key) in SDK_RELEASE_CHANNEL_LABELS" :key="key" :value="key">
            {{ label }}
          </option>
        </select>

        <label class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-xs font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
          <input
            :checked="props.breakingOnly"
            type="checkbox"
            class="rounded"
            @change="emit('update:breakingOnly', ($event.target as HTMLInputElement).checked)"
          />
          <span>Chỉ bản có Breaking Changes</span>
        </label>
      </div>

      <div class="flex items-center gap-2">
        <div class="relative w-56">
          <Search class="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            :value="props.query"
            type="text"
            placeholder="Lọc changelog, version..."
            class="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            @input="emit('update:query', ($event.target as HTMLInputElement).value)"
          />
        </div>
        <button
          v-if="props.hasReleaseTarget"
          type="button"
          class="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
          @click="emit('createRelease')"
        >
          <Plus class="h-3.5 w-3.5" />
          Thêm Release
        </button>
      </div>
    </div>

    <div class="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
      <div
        v-for="item in props.releases"
        :key="`${item.sdk.id}-${item.release.version}`"
        class="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70"
      >
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span
              class="rounded px-2 py-0.5 text-[10.5px] font-bold"
              :class="
                item.sdk.group === 'call'
                  ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300'
                  : 'bg-cyan-100 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300'
              "
            >
              {{ item.sdk.group === 'call' ? 'SDK Call' : 'SDK Mini App' }}
            </span>
            <span class="text-xs font-bold text-slate-900 dark:text-white">{{ item.sdk.name }}</span>
            <span class="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">
              v{{ item.release.version }}
            </span>
            <span class="text-[11px] text-slate-500 dark:text-slate-400">
              {{ item.release.releaseDate }}
            </span>
            <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {{ SDK_RELEASE_CHANNEL_LABELS[item.release.channel] }}
            </span>
            <span
              v-if="item.release.breakingChanges.length > 0"
              class="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
            >
              Breaking Change
            </span>
          </div>

          <div class="flex items-center gap-1">
            <a
              v-if="item.release.workTaskUrl"
              :href="item.release.workTaskUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-indigo-600 hover:bg-slate-50 dark:border-slate-700 dark:text-cyan-400 dark:hover:bg-slate-800 dark:hover:text-cyan-300"
            >
              Task <ExternalLink class="h-3 w-3" />
            </a>
            <button
              type="button"
              class="rounded p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              @click="emit('editRelease', item.sdk, item.release)"
            >
              <Pencil class="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              class="rounded p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/20"
              @click="emit('deleteRelease', item.sdk, item.release.version)"
            >
              <Trash2 class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <p class="mt-2 text-xs text-slate-700 dark:text-slate-300">
          {{ item.release.summary }}
        </p>

        <div class="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div v-if="item.release.highlights.length > 0" class="text-[11px]">
            <div class="font-bold text-slate-600 dark:text-slate-300">Điểm mới:</div>
            <ul class="mt-0.5 list-disc space-y-0.5 pl-4 text-slate-600 dark:text-slate-400">
              <li v-for="h in item.release.highlights" :key="h">{{ h }}</li>
            </ul>
          </div>
          <div v-if="item.release.fixes.length > 0" class="text-[11px]">
            <div class="font-bold text-slate-600 dark:text-slate-300">Sửa lỗi:</div>
            <ul class="mt-0.5 list-disc space-y-0.5 pl-4 text-slate-600 dark:text-slate-400">
              <li v-for="f in item.release.fixes" :key="f">{{ f }}</li>
            </ul>
          </div>
        </div>

        <div
          v-if="item.release.breakingChanges.length > 0"
          class="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/12 dark:text-rose-200"
        >
          <div class="font-bold">Breaking Changes:</div>
          <ul class="mt-0.5 list-disc space-y-0.5 pl-4">
            <li v-for="b in item.release.breakingChanges" :key="b">{{ b }}</li>
          </ul>
          <p v-if="item.release.migrationNotes" class="mt-1 font-medium">
            Hướng dẫn nâng cấp: {{ item.release.migrationNotes }}
          </p>
        </div>
      </div>

      <div
        v-if="props.releases.length === 0"
        class="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400"
      >
        Không có bản release nào khớp điều kiện lọc.
      </div>
    </div>
  </div>
</template>

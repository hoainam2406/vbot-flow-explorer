<script setup lang="ts">
import { computed } from 'vue';
import { ExternalLink, Pencil, Trash2 } from 'lucide-vue-next';
import {
  SDK_RELEASE_CHANNEL_LABELS,
  SDK_RELEASE_STATUS_LABELS,
  sortSdkReleasesDesc,
} from '../../core/sdkEngine';
import type { SdkPackage, SdkReleaseEntry } from '../../data/sdkSchema';

const props = defineProps<{
  sdk: SdkPackage;
}>();

const emit = defineEmits<{
  jumpNode: [nodeId: string];
  editRelease: [release: SdkReleaseEntry];
  deleteRelease: [version: string];
}>();

const hasVersionDrift = computed(() =>
  Boolean(props.sdk.publishedVersion && props.sdk.publishedVersion !== props.sdk.currentVersion),
);

const sortedReleases = computed<SdkReleaseEntry[]>(() =>
  sortSdkReleasesDesc(props.sdk.releases),
);
</script>

<template>
  <div class="space-y-4">
    <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      <div class="rounded-lg border border-slate-200/70 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
        <div class="text-[10px] font-semibold text-slate-500 uppercase">Source / Hiện tại</div>
        <div class="mt-0.5 font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">
          v{{ props.sdk.currentVersion }}
        </div>
      </div>
      <div class="rounded-lg border border-slate-200/70 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
        <div class="text-[10px] font-semibold text-slate-500 uppercase">Đã Publish</div>
        <div
          class="mt-0.5 font-mono text-xs font-bold"
          :class="
            hasVersionDrift
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-slate-800 dark:text-slate-200'
          "
        >
          {{ props.sdk.publishedVersion || '-' }}
        </div>
      </div>
      <div class="rounded-lg border border-slate-200/70 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
        <div class="text-[10px] font-semibold text-slate-500 uppercase">Tối thiểu hỗ trợ</div>
        <div class="mt-0.5 font-mono text-sm font-bold text-slate-800 dark:text-slate-200">
          v{{ props.sdk.minSupportedVersion }}
        </div>
      </div>
      <div class="rounded-lg border border-slate-200/70 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
        <div class="text-[10px] font-semibold text-slate-500 uppercase">Yêu cầu OS</div>
        <div class="mt-0.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
          {{ props.sdk.minOsVersion }}
        </div>
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
      <span><strong>Phụ trách:</strong> {{ props.sdk.owner }}</span>
      <span v-if="props.sdk.trackingBranch">
        <strong>Nhánh:</strong>
        <code class="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800">{{ props.sdk.trackingBranch }}</code>
      </span>
      <span v-if="props.sdk.sourceRepo">
        <strong>Source:</strong>
        <code class="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800">{{ props.sdk.sourceRepo }}</code>
      </span>
      <span v-if="props.sdk.publishRepo">
        <strong>Publish:</strong>
        <code class="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800">{{ props.sdk.publishRepo }}</code>
      </span>
      <a
        v-if="props.sdk.repoUrl"
        :href="props.sdk.repoUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline dark:text-cyan-400"
      >
        Repository <ExternalLink class="h-3 w-3" />
      </a>
    </div>

    <div v-if="props.sdk.coreDependencies.length > 0">
      <div class="mb-1.5 text-[11px] font-bold text-slate-500 uppercase">
        Thành phần lõi / Dependencies
      </div>
      <div class="flex flex-wrap gap-1.5">
        <span
          v-for="dep in props.sdk.coreDependencies"
          :key="dep"
          class="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        >
          {{ dep }}
        </span>
      </div>
    </div>

    <div v-if="props.sdk.relatedNodeIds.length > 0">
      <div class="mb-1.5 text-[11px] font-bold text-slate-500 uppercase">
        Luồng liên quan trên Sơ đồ
      </div>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="nodeId in props.sdk.relatedNodeIds"
          :key="nodeId"
          type="button"
          class="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25 dark:hover:text-cyan-200"
          @click="emit('jumpNode', nodeId)"
        >
          {{ nodeId }}
        </button>
      </div>
    </div>

    <!-- Release list for selected SDK -->
    <div class="border-t border-slate-200 pt-4 dark:border-slate-800">
      <div class="mb-2.5 flex items-center justify-between">
        <h3 class="text-xs font-bold tracking-wider text-slate-500 uppercase">
          Lịch sử phát hành ({{ props.sdk.releases.length }})
        </h3>
      </div>

      <div class="space-y-2.5">
        <div
          v-for="rel in sortedReleases"
          :key="rel.version"
          class="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-mono text-xs font-bold text-slate-900 dark:text-white">
                v{{ rel.version }}
              </span>
              <span class="text-[11px] text-slate-500 dark:text-slate-400">
                {{ rel.releaseDate }}
              </span>
              <span class="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {{ SDK_RELEASE_CHANNEL_LABELS[rel.channel] }}
              </span>
              <span class="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                {{ SDK_RELEASE_STATUS_LABELS[rel.status] }}
              </span>
              <span
                v-if="rel.breakingChanges.length > 0"
                class="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
              >
                {{ rel.breakingChanges.length }} Breaking
              </span>
            </div>

            <div class="flex items-center gap-1">
              <button
                type="button"
                title="Sửa release"
                class="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                @click="emit('editRelease', rel)"
              >
                <Pencil class="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Xóa release"
                class="rounded p-1 text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-500/20"
                @click="emit('deleteRelease', rel.version)"
              >
                <Trash2 class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <p class="mt-1.5 text-xs text-slate-700 dark:text-slate-300">
            {{ rel.summary }}
          </p>

          <ul v-if="rel.highlights.length > 0" class="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-slate-600 dark:text-slate-400">
            <li v-for="h in rel.highlights" :key="h">{{ h }}</li>
          </ul>

          <div
            v-if="rel.breakingChanges.length > 0"
            class="mt-2 rounded-md border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/12 dark:text-rose-200"
          >
            <div class="font-bold">Breaking Changes:</div>
            <ul class="mt-0.5 list-disc space-y-0.5 pl-4">
              <li v-for="b in rel.breakingChanges" :key="b">{{ b }}</li>
            </ul>
            <p v-if="rel.migrationNotes" class="mt-1 font-medium">
              Nâng cấp: {{ rel.migrationNotes }}
            </p>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

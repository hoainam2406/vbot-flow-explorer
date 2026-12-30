<script setup lang="ts">
import { ref, watch } from 'vue';
import {
  SDK_RELEASE_CHANNEL_LABELS,
  SDK_RELEASE_STATUS_LABELS,
} from '../../core/sdkEngine';
import {
  SdkReleaseEntrySchema,
  type SdkReleaseChannel,
  type SdkReleaseEntry,
  type SdkReleaseStatus,
} from '../../data/sdkSchema';
import {
  parseLines,
  todayStr,
  type SdkEditorBuildResult,
} from './sdkEditorUtils';

const props = defineProps<{
  initialRelease?: SdkReleaseEntry | null;
  targetSdkId?: string;
}>();

const relVersion = ref('');
const relDate = ref(todayStr());
const relChannel = ref<SdkReleaseChannel>('stable');
const relStatus = ref<SdkReleaseStatus>('recommended');
const relMinOsVersion = ref('');
const relProtocolVersion = ref('');
const relSummary = ref('');
const relHighlightsText = ref('');
const relFixesText = ref('');
const relBreakingText = ref('');
const relMigrationNotes = ref('');
const relWorkTaskUrl = ref('');
const relSyncCurrentVersion = ref(true);

watch(
  () => props.initialRelease,
  (r) => {
    relVersion.value = r?.version ?? '';
    relDate.value = r?.releaseDate ?? todayStr();
    relChannel.value = r?.channel ?? 'stable';
    relStatus.value = r?.status ?? 'recommended';
    relMinOsVersion.value = r?.minOsVersion ?? '';
    relProtocolVersion.value = r?.protocolVersion ?? '';
    relSummary.value = r?.summary ?? '';
    relHighlightsText.value = (r?.highlights ?? []).join('\n');
    relFixesText.value = (r?.fixes ?? []).join('\n');
    relBreakingText.value = (r?.breakingChanges ?? []).join('\n');
    relMigrationNotes.value = r?.migrationNotes ?? '';
    relWorkTaskUrl.value = r?.workTaskUrl ?? '';
    relSyncCurrentVersion.value = r ? r.status === 'recommended' : true;
  },
  { immediate: true },
);

const build = (): SdkEditorBuildResult<{
  sdkId: string;
  release: SdkReleaseEntry;
  syncCurrentVersion: boolean;
  originalVersion?: string;
}> => {
  if (!props.targetSdkId) {
    return { ok: false, error: 'Chưa xác định SDK đích cho bản phát hành.' };
  }
  const candidate: SdkReleaseEntry = {
    version: relVersion.value.trim(),
    releaseDate: relDate.value.trim(),
    channel: relChannel.value,
    status: relStatus.value,
    ...(relMinOsVersion.value.trim() ? { minOsVersion: relMinOsVersion.value.trim() } : {}),
    ...(relProtocolVersion.value.trim()
      ? { protocolVersion: relProtocolVersion.value.trim() }
      : {}),
    summary: relSummary.value.trim(),
    highlights: parseLines(relHighlightsText.value),
    fixes: parseLines(relFixesText.value),
    breakingChanges: parseLines(relBreakingText.value),
    ...(relMigrationNotes.value.trim() ? { migrationNotes: relMigrationNotes.value.trim() } : {}),
    ...(relWorkTaskUrl.value.trim() ? { workTaskUrl: relWorkTaskUrl.value.trim() } : {}),
  };
  const parsed = SdkReleaseEntrySchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Thông tin Release chưa hợp lệ.' };
  }
  return {
    ok: true,
    data: {
      sdkId: props.targetSdkId,
      release: parsed.data,
      syncCurrentVersion: relSyncCurrentVersion.value,
      originalVersion: props.initialRelease?.version,
    },
  };
};

defineExpose({ build });
</script>

<template>
  <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Phiên bản *</span>
      <input
        v-model="relVersion"
        type="text"
        placeholder="vd: 2.2.0"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Ngày phát hành *</span>
      <input
        v-model="relDate"
        type="text"
        placeholder="YYYY-MM-DD"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Kênh</span>
      <select
        v-model="relChannel"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <option v-for="(label, key) in SDK_RELEASE_CHANNEL_LABELS" :key="key" :value="key">
          {{ label }}
        </option>
      </select>
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Trạng thái</span>
      <select
        v-model="relStatus"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <option v-for="(label, key) in SDK_RELEASE_STATUS_LABELS" :key="key" :value="key">
          {{ label }}
        </option>
      </select>
    </label>
  </div>

  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Min OS (nếu thay đổi)</span>
      <input
        v-model="relMinOsVersion"
        type="text"
        placeholder="vd: iOS 15.0+"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Protocol Version</span>
      <input
        v-model="relProtocolVersion"
        type="text"
        placeholder="vd: 2.0"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
  </div>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">Tóm tắt Release *</span>
    <textarea
      v-model="relSummary"
      rows="2"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">Điểm mới / Highlights (mỗi dòng 1 mục)</span>
    <textarea
      v-model="relHighlightsText"
      rows="3"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">Sửa lỗi / Fixes (mỗi dòng 1 mục)</span>
    <textarea
      v-model="relFixesText"
      rows="2"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>

  <label class="block text-xs">
    <span class="font-semibold text-rose-700 dark:text-rose-300">Breaking Changes (mỗi dòng 1 mục)</span>
    <textarea
      v-model="relBreakingText"
      rows="2"
      class="mt-1 w-full rounded-lg border border-rose-200 bg-rose-50/40 px-2.5 py-1.5 text-xs text-slate-900 dark:border-rose-500/30 dark:bg-rose-950/20 dark:text-slate-100"
    />
  </label>

  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Hướng dẫn nâng cấp (Migration)</span>
      <input
        v-model="relMigrationNotes"
        type="text"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Link Task (http/https)</span>
      <input
        v-model="relWorkTaskUrl"
        type="url"
        placeholder="https://work.vpmedia.vn/..."
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
  </div>

  <label class="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
    <input v-model="relSyncCurrentVersion" type="checkbox" class="rounded" />
    <span>Cập nhật phiên bản hiện tại (currentVersion) của SDK thành bản này</span>
  </label>
</template>

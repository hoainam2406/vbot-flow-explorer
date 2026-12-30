<script setup lang="ts">
import { ref, watch } from 'vue';
import { SDK_COMPAT_STATUS_LABELS } from '../../core/sdkEngine';
import {
  SdkCompatibilityRowSchema,
  type SdkCompatibilityRow,
  type SdkCompatibilityStatus,
} from '../../data/sdkSchema';
import { todayStr, type SdkEditorBuildResult } from './sdkEditorUtils';

const props = defineProps<{
  initialCompatibility?: SdkCompatibilityRow | null;
}>();

const compatId = ref('');
const compatHostRelease = ref('');
const compatBranch = ref('');
const compatStatus = ref<SdkCompatibilityStatus>('verified');
const compatCallIos = ref('');
const compatCallAndroid = ref('');
const compatMiniAppIos = ref('');
const compatMiniAppAndroid = ref('');
const compatMiniAppWeb = ref('');
const compatMinIosOs = ref('');
const compatMinAndroidApi = ref('');
const compatVerifiedAt = ref(todayStr());
const compatNotes = ref('');

watch(
  () => props.initialCompatibility,
  (c) => {
    compatId.value = c?.id ?? `compat-${Date.now().toString(36)}`;
    compatHostRelease.value = c?.hostRelease ?? '';
    compatBranch.value = c?.branch ?? '';
    compatStatus.value = c?.status ?? 'testing';
    compatCallIos.value = c?.callIosVersion ?? '2.1.0';
    compatCallAndroid.value = c?.callAndroidVersion ?? '2.1.0';
    compatMiniAppIos.value = c?.miniAppHostIosVersion ?? '2.0.3';
    compatMiniAppAndroid.value = c?.miniAppHostAndroidVersion ?? '2.0.2';
    compatMiniAppWeb.value = c?.miniAppWebSdkRange ?? '^1.4.2';
    compatMinIosOs.value = c?.minIosOs ?? 'iOS 14.0+';
    compatMinAndroidApi.value = c?.minAndroidApi ?? 'API 26';
    compatVerifiedAt.value = c?.verifiedAt ?? todayStr();
    compatNotes.value = c?.notes ?? '';
  },
  { immediate: true },
);

const build = (): SdkEditorBuildResult<{
  row: SdkCompatibilityRow;
  originalId?: string;
}> => {
  const candidateRow: SdkCompatibilityRow = {
    id: compatId.value.trim(),
    hostRelease: compatHostRelease.value.trim(),
    ...(compatBranch.value.trim() ? { branch: compatBranch.value.trim() } : {}),
    status: compatStatus.value,
    callIosVersion: compatCallIos.value.trim(),
    callAndroidVersion: compatCallAndroid.value.trim(),
    miniAppHostIosVersion: compatMiniAppIos.value.trim(),
    miniAppHostAndroidVersion: compatMiniAppAndroid.value.trim(),
    miniAppWebSdkRange: compatMiniAppWeb.value.trim(),
    minIosOs: compatMinIosOs.value.trim(),
    minAndroidApi: compatMinAndroidApi.value.trim(),
    ...(compatVerifiedAt.value.trim() ? { verifiedAt: compatVerifiedAt.value.trim() } : {}),
    ...(compatNotes.value.trim() ? { notes: compatNotes.value.trim() } : {}),
  };
  const parsedRow = SdkCompatibilityRowSchema.safeParse(candidateRow);
  if (!parsedRow.success) {
    return {
      ok: false,
      error: parsedRow.error.issues[0]?.message ?? 'Thông tin ma trận tương thích chưa hợp lệ.',
    };
  }
  return {
    ok: true,
    data: {
      row: parsedRow.data,
      originalId: props.initialCompatibility?.id,
    },
  };
};

defineExpose({ build });
</script>

<template>
  <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">ID dòng *</span>
      <input
        v-model="compatId"
        type="text"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs sm:col-span-2">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Bản phát hành Host App *</span>
      <input
        v-model="compatHostRelease"
        type="text"
        placeholder="vd: VBot App 2.1"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
  </div>

  <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Nhánh đối soát</span>
      <input
        v-model="compatBranch"
        type="text"
        placeholder="Nam-dev"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Trạng thái</span>
      <select
        v-model="compatStatus"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <option v-for="(label, key) in SDK_COMPAT_STATUS_LABELS" :key="key" :value="key">
          {{ label }}
        </option>
      </select>
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Ngày kiểm duyệt</span>
      <input
        v-model="compatVerifiedAt"
        type="text"
        placeholder="YYYY-MM-DD"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
  </div>

  <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">SDK Call iOS *</span>
      <input
        v-model="compatCallIos"
        type="text"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">SDK Call Android *</span>
      <input
        v-model="compatCallAndroid"
        type="text"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">@vbotma/sdk *</span>
      <input
        v-model="compatMiniAppWeb"
        type="text"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">VbMaSDK iOS *</span>
      <input
        v-model="compatMiniAppIos"
        type="text"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">vb-ma-android-sdk *</span>
      <input
        v-model="compatMiniAppAndroid"
        type="text"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Min iOS *</span>
      <input
        v-model="compatMinIosOs"
        type="text"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
  </div>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">Min Android API *</span>
    <input
      v-model="compatMinAndroidApi"
      type="text"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">Ghi chú kiểm thử / tương thích</span>
    <textarea
      v-model="compatNotes"
      rows="3"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>
</template>

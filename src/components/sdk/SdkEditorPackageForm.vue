<script setup lang="ts">
import { ref, watch } from 'vue';
import {
  SDK_DISTRIBUTION_LABELS,
  SDK_GROUP_LABELS,
  SDK_LIFECYCLE_LABELS,
  SDK_PLATFORM_LABELS,
  SDK_ROLE_LABELS,
  SDK_VISIBILITY_LABELS,
} from '../../core/sdkEngine';
import {
  SdkPackageSchema,
  type SdkDistribution,
  type SdkGroup,
  type SdkLifecycleStatus,
  type SdkPackage,
  type SdkPlatform,
  type SdkRole,
  type SdkVisibility,
} from '../../data/sdkSchema';
import {
  parseCommaOrLines,
  parseLines,
  todayStr,
  type SdkEditorBuildResult,
} from './sdkEditorUtils';

const props = defineProps<{
  initialSdk?: SdkPackage | null;
}>();

const sdkId = ref('');
const sdkGroup = ref<SdkGroup>('call');
const sdkVisibility = ref<SdkVisibility>('private');
const sdkPlatform = ref<SdkPlatform>('ios');
const sdkRole = ref<SdkRole>('voip_core');
const sdkName = ref('');
const sdkPackageName = ref('');
const sdkDistribution = ref<SdkDistribution>('cocoapods_local');
const sdkLifecycleStatus = ref<SdkLifecycleStatus>('active');
const sdkCurrentVersion = ref('');
const sdkPublishedVersion = ref('');
const sdkMinSupportedVersion = ref('');
const sdkMinOsVersion = ref('');
const sdkProtocolVersion = ref('');
const sdkOwner = ref('');
const sdkRepoUrl = ref('');
const sdkSourceRepo = ref('');
const sdkPublishRepo = ref('');
const sdkTrackingBranch = ref('');
const sdkSummary = ref('');
const sdkDependenciesText = ref('');
const sdkRelatedNodesText = ref('');

watch(
  () => props.initialSdk,
  (s) => {
    sdkId.value = s?.id ?? '';
    sdkGroup.value = s?.group ?? 'call';
    sdkVisibility.value = s?.visibility ?? 'private';
    sdkPlatform.value = s?.platform ?? 'ios';
    sdkRole.value = s?.role ?? (sdkGroup.value === 'call' ? 'voip_core' : 'miniapp_client');
    sdkName.value = s?.name ?? '';
    sdkPackageName.value = s?.packageName ?? '';
    sdkDistribution.value = s?.distribution ?? 'cocoapods_local';
    sdkLifecycleStatus.value = s?.lifecycleStatus ?? 'active';
    sdkCurrentVersion.value = s?.currentVersion ?? '1.0.0';
    sdkPublishedVersion.value = s?.publishedVersion ?? '';
    sdkMinSupportedVersion.value = s?.minSupportedVersion ?? '1.0.0';
    sdkMinOsVersion.value = s?.minOsVersion ?? 'iOS 15.0+';
    sdkProtocolVersion.value = s?.protocolVersion ?? '';
    sdkOwner.value = s?.owner ?? 'Mobile Team';
    sdkRepoUrl.value = s?.repoUrl ?? '';
    sdkSourceRepo.value = s?.sourceRepo ?? '';
    sdkPublishRepo.value = s?.publishRepo ?? '';
    sdkTrackingBranch.value = s?.trackingBranch ?? '';
    sdkSummary.value = s?.summary ?? '';
    sdkDependenciesText.value = (s?.coreDependencies ?? []).join('\n');
    sdkRelatedNodesText.value = (s?.relatedNodeIds ?? []).join(', ');
  },
  { immediate: true },
);

watch(
  () => sdkGroup.value,
  (nextGroup) => {
    if (!props.initialSdk) {
      sdkRole.value = nextGroup === 'call' ? 'voip_core' : 'miniapp_client';
    }
  },
);

const build = (): SdkEditorBuildResult<{
  pkg: SdkPackage;
  originalId?: string;
}> => {
  const existingReleases = props.initialSdk?.releases;
  const candidate: SdkPackage = {
    id: sdkId.value.trim(),
    group: sdkGroup.value,
    visibility: sdkVisibility.value,
    platform: sdkPlatform.value,
    role: sdkRole.value,
    name: sdkName.value.trim(),
    packageName: sdkPackageName.value.trim(),
    distribution: sdkDistribution.value,
    lifecycleStatus: sdkLifecycleStatus.value,
    currentVersion: sdkCurrentVersion.value.trim(),
    ...(sdkPublishedVersion.value.trim()
      ? { publishedVersion: sdkPublishedVersion.value.trim() }
      : {}),
    minSupportedVersion: sdkMinSupportedVersion.value.trim(),
    minOsVersion: sdkMinOsVersion.value.trim(),
    ...(sdkProtocolVersion.value.trim() ? { protocolVersion: sdkProtocolVersion.value.trim() } : {}),
    owner: sdkOwner.value.trim(),
    ...(sdkRepoUrl.value.trim() ? { repoUrl: sdkRepoUrl.value.trim() } : {}),
    ...(sdkSourceRepo.value.trim() ? { sourceRepo: sdkSourceRepo.value.trim() } : {}),
    ...(sdkPublishRepo.value.trim() ? { publishRepo: sdkPublishRepo.value.trim() } : {}),
    ...(sdkTrackingBranch.value.trim() ? { trackingBranch: sdkTrackingBranch.value.trim() } : {}),
    summary: sdkSummary.value.trim(),
    coreDependencies: parseLines(sdkDependenciesText.value),
    relatedNodeIds: parseCommaOrLines(sdkRelatedNodesText.value),
    releases:
      existingReleases && existingReleases.length > 0
        ? existingReleases
        : [
            {
              version: sdkCurrentVersion.value.trim() || '1.0.0',
              releaseDate: todayStr(),
              channel: 'stable',
              status: 'recommended',
              ...(sdkMinOsVersion.value.trim()
                ? { minOsVersion: sdkMinOsVersion.value.trim() }
                : {}),
              ...(sdkProtocolVersion.value.trim()
                ? { protocolVersion: sdkProtocolVersion.value.trim() }
                : {}),
              summary: sdkSummary.value.trim() || 'Phiên bản khởi tạo SDK.',
              highlights: [],
              fixes: [],
              breakingChanges: [],
            },
          ],
    flows: props.initialSdk?.flows ?? [],
    versionSnapshots: props.initialSdk?.versionSnapshots ?? [],
    capabilities: props.initialSdk?.capabilities ?? [],
    mergeDecisions: props.initialSdk?.mergeDecisions ?? [],
  };
  const parsed = SdkPackageSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Thông tin SDK chưa hợp lệ.' };
  }
  return {
    ok: true,
    data: {
      pkg: parsed.data,
      originalId: props.initialSdk?.id,
    },
  };
};

defineExpose({ build });
</script>

<template>
  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">ID SDK *</span>
      <input
        v-model="sdkId"
        type="text"
        placeholder="vd: call-flutter"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Tên hiển thị *</span>
      <input
        v-model="sdkName"
        type="text"
        placeholder="vd: VBot Call SDK (Flutter)"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
  </div>

  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Nhóm SDK</span>
      <select
        v-model="sdkGroup"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <option v-for="(label, key) in SDK_GROUP_LABELS" :key="key" :value="key">
          {{ label }}
        </option>
      </select>
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Phạm vi</span>
      <select
        v-model="sdkVisibility"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <option v-for="(label, key) in SDK_VISIBILITY_LABELS" :key="key" :value="key">
          {{ label }}
        </option>
      </select>
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Nền tảng</span>
      <select
        v-model="sdkPlatform"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <option v-for="(label, key) in SDK_PLATFORM_LABELS" :key="key" :value="key">
          {{ label }}
        </option>
      </select>
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Vai trò</span>
      <select
        v-model="sdkRole"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <option v-for="(label, key) in SDK_ROLE_LABELS" :key="key" :value="key">
          {{ label }}
        </option>
      </select>
    </label>
  </div>

  <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
    <label class="block text-xs sm:col-span-2">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Tên gói / Artifact *</span>
      <input
        v-model="sdkPackageName"
        type="text"
        placeholder="vd: @vbotma/sdk hoặc TelephoneSDK"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Phân phối</span>
      <select
        v-model="sdkDistribution"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <option v-for="(label, key) in SDK_DISTRIBUTION_LABELS" :key="key" :value="key">
          {{ label }}
        </option>
      </select>
    </label>
  </div>

  <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Version source / hiện tại *</span>
      <input
        v-model="sdkCurrentVersion"
        type="text"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Version đã publish</span>
      <input
        v-model="sdkPublishedVersion"
        type="text"
        placeholder="vd: 1.1.10"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Min hỗ trợ *</span>
      <input
        v-model="sdkMinSupportedVersion"
        type="text"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs col-span-2">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Min OS *</span>
      <input
        v-model="sdkMinOsVersion"
        type="text"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Trạng thái</span>
      <select
        v-model="sdkLifecycleStatus"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <option v-for="(label, key) in SDK_LIFECYCLE_LABELS" :key="key" :value="key">
          {{ label }}
        </option>
      </select>
    </label>
  </div>

  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Nhánh theo dõi</span>
      <input
        v-model="sdkTrackingBranch"
        type="text"
        placeholder="vd: main / Nam-dev"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Protocol</span>
      <input
        v-model="sdkProtocolVersion"
        type="text"
        placeholder="vd: 2.0"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Team phụ trách *</span>
      <input
        v-model="sdkOwner"
        type="text"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Repo URL</span>
      <input
        v-model="sdkRepoUrl"
        type="url"
        placeholder="https://..."
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
  </div>

  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Source Repo / Module</span>
      <input
        v-model="sdkSourceRepo"
        type="text"
        placeholder="vd: VBotDevTeam/VBotPhone-iOS-Public"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Publish Repo / Artifact</span>
      <input
        v-model="sdkPublishRepo"
        type="text"
        placeholder="vd: VBotDevTeam/VBotPhoneSDKiOS-Public"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
  </div>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">Mô tả SDK *</span>
    <textarea
      v-model="sdkSummary"
      rows="3"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>

  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Thành phần lõi (mỗi dòng 1 mục)</span>
      <textarea
        v-model="sdkDependenciesText"
        rows="3"
        placeholder="PJSIP&#10;CallKit&#10;PushKit"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Node sơ đồ liên kết (phẩy)</span>
      <textarea
        v-model="sdkRelatedNodesText"
        rows="3"
        placeholder="mod-calling, call-incoming"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
  </div>
</template>

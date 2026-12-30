<script setup lang="ts">
import { ref, watch } from 'vue';
import {
  SDK_CAPABILITY_DOMAIN_LABELS,
  SDK_CAPABILITY_STATUS_LABELS,
} from '../../core/sdkEngine';
import {
  SdkCapabilitySchema,
  type SdkCapability,
  type SdkCapabilityDomain,
  type SdkCapabilityStatus,
  type SdkLogicFlow,
} from '../../data/sdkSchema';
import { parseLines, type SdkEditorBuildResult } from './sdkEditorUtils';

const props = defineProps<{
  initialCapability?: SdkCapability | null;
  targetSdkId?: string;
  targetSdkFlows?: SdkLogicFlow[];
}>();

const capId = ref('');
const capTitle = ref('');
const capDomain = ref<SdkCapabilityDomain>('call_core');
const capStatus = ref<SdkCapabilityStatus>('stable');
const capPlainSummary = ref('');
const capHowToUse = ref('');
const capApiCallsText = ref('');
const capEventsText = ref('');
const capHostRefsText = ref('');
const capKnownLimitsText = ref('');
const capLinkedFlowIds = ref<string[]>([]);

const toggleCapLinkedFlow = (flowId: string) => {
  if (capLinkedFlowIds.value.includes(flowId)) {
    capLinkedFlowIds.value = capLinkedFlowIds.value.filter((id) => id !== flowId);
  } else {
    capLinkedFlowIds.value = [...capLinkedFlowIds.value, flowId];
  }
};

watch(
  () => props.initialCapability,
  (cap) => {
    capId.value = cap?.id ?? '';
    capTitle.value = cap?.title ?? '';
    capDomain.value = cap?.domain ?? 'call_core';
    capStatus.value = cap?.status ?? 'stable';
    capPlainSummary.value = cap?.plainSummary ?? '';
    capHowToUse.value = cap?.howToUse ?? '';
    capApiCallsText.value = (cap?.apiCalls ?? []).join('\n');
    capEventsText.value = (cap?.events ?? []).join('\n');
    capHostRefsText.value = (cap?.hostUsageRefs ?? []).join('\n');
    capKnownLimitsText.value = (cap?.knownLimits ?? []).join('\n');
    capLinkedFlowIds.value = [...(cap?.linkedFlowIds ?? [])];
  },
  { immediate: true },
);

const build = (): SdkEditorBuildResult<{
  sdkId: string;
  capability: SdkCapability;
  originalCapabilityId?: string;
}> => {
  if (!props.targetSdkId) {
    return { ok: false, error: 'Chưa xác định SDK đích cho chức năng.' };
  }
  const candidateCap: SdkCapability = {
    id: capId.value.trim(),
    title: capTitle.value.trim(),
    domain: capDomain.value,
    status: capStatus.value,
    plainSummary: capPlainSummary.value.trim(),
    howToUse: capHowToUse.value.trim(),
    apiCalls: parseLines(capApiCallsText.value),
    events: parseLines(capEventsText.value),
    hostUsageRefs: parseLines(capHostRefsText.value),
    knownLimits: parseLines(capKnownLimitsText.value),
    linkedFlowIds: capLinkedFlowIds.value,
  };
  const parsedCap = SdkCapabilitySchema.safeParse(candidateCap);
  if (!parsedCap.success) {
    return {
      ok: false,
      error: parsedCap.error.issues[0]?.message ?? 'Thông tin chức năng SDK chưa hợp lệ.',
    };
  }
  return {
    ok: true,
    data: {
      sdkId: props.targetSdkId,
      capability: parsedCap.data,
      originalCapabilityId: props.initialCapability?.id,
    },
  };
};

defineExpose({ build });
</script>

<template>
  <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">ID chức năng *</span>
      <input
        v-model="capId"
        type="text"
        placeholder="vd: cap-ios-incoming"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Nhóm chức năng *</span>
      <select
        v-model="capDomain"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <option
          v-for="(label, key) in SDK_CAPABILITY_DOMAIN_LABELS"
          :key="key"
          :value="key"
        >
          {{ label }}
        </option>
      </select>
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Trạng thái *</span>
      <select
        v-model="capStatus"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <option
          v-for="(label, key) in SDK_CAPABILITY_STATUS_LABELS"
          :key="key"
          :value="key"
        >
          {{ label }}
        </option>
      </select>
    </label>
  </div>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">Tên chức năng *</span>
    <input
      v-model="capTitle"
      type="text"
      placeholder="vd: Nhận cuộc gọi đến qua PushKit & CallKit"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">Giải thích dễ hiểu cho người dùng SDK *</span>
    <textarea
      v-model="capPlainSummary"
      rows="2"
      placeholder="SDK giúp làm việc gì trên app, giải quyết nghiệp vụ gì?"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">Cách Host App gọi &amp; sử dụng *</span>
    <textarea
      v-model="capHowToUse"
      rows="2"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>

  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Hàm API gọi (mỗi dòng 1 hàm)</span>
      <textarea
        v-model="capApiCallsText"
        rows="2"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Sự kiện SDK trả về (mỗi dòng 1 mục)</span>
      <textarea
        v-model="capEventsText"
        rows="2"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
  </div>

  <label class="block text-xs">
    <span class="font-semibold text-amber-700 dark:text-amber-300">Lưu ý / Rủi ro (mỗi dòng 1 mục)</span>
    <textarea
      v-model="capKnownLimitsText"
      rows="2"
      class="mt-1 w-full rounded-lg border border-amber-200 bg-amber-50/40 px-2.5 py-1.5 text-xs text-slate-900 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-slate-100"
    />
  </label>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">File Host App đang dùng (mỗi dòng 1 path)</span>
    <textarea
      v-model="capHostRefsText"
      rows="2"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>

  <div
    v-if="(props.targetSdkFlows ?? []).length > 0"
    class="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/50"
  >
    <div class="text-xs font-bold text-slate-800 dark:text-slate-200">
      Liên kết với Luồng &amp; Logic kỹ thuật
    </div>
    <div class="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
      <label
        v-for="fl in props.targetSdkFlows"
        :key="fl.id"
        class="flex items-center gap-2 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950/50"
      >
        <input
          type="checkbox"
          :checked="capLinkedFlowIds.includes(fl.id)"
          @change="toggleCapLinkedFlow(fl.id)"
        />
        <span class="truncate text-slate-800 dark:text-slate-200">{{ fl.title }}</span>
      </label>
    </div>
  </div>
</template>

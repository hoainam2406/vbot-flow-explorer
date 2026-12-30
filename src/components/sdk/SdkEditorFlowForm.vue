<script setup lang="ts">
import { ref, watch } from 'vue';
import { Plus, Trash2 } from 'lucide-vue-next';
import { SDK_FLOW_CATEGORY_LABELS } from '../../core/sdkEngine';
import {
  SdkLogicFlowSchema,
  type SdkFlowCategory,
  type SdkLogicFlow,
} from '../../data/sdkSchema';
import { parseLines, type SdkEditorBuildResult } from './sdkEditorUtils';

interface FlowStepFormItem {
  order: number;
  title: string;
  layer: string;
  method: string;
  detail: string;
  guardCondition: string;
  codeRef: string;
  symbolQuery: string;
}

const createEmptyStep = (order: number): FlowStepFormItem => ({
  order,
  title: '',
  layer: '',
  method: '',
  detail: '',
  guardCondition: '',
  codeRef: '',
  symbolQuery: '',
});

const props = defineProps<{
  initialFlow?: SdkLogicFlow | null;
  targetSdkId?: string;
}>();

const flowId = ref('');
const flowTitle = ref('');
const flowCategory = ref<SdkFlowCategory>('lifecycle');
const flowTrigger = ref('');
const flowSummary = ref('');
const flowSteps = ref<FlowStepFormItem[]>([createEmptyStep(1)]);
const flowApiMethodsText = ref('');
const flowCallbacksText = ref('');
const flowGuardsText = ref('');
const flowEdgeCasesText = ref('');
const flowCodeRefsText = ref('');

const addFlowStep = () => {
  flowSteps.value.push(createEmptyStep(flowSteps.value.length + 1));
};

const removeFlowStep = (idx: number) => {
  if (flowSteps.value.length <= 1) return;
  flowSteps.value.splice(idx, 1);
  flowSteps.value.forEach((step, index) => {
    step.order = index + 1;
  });
};

watch(
  () => props.initialFlow,
  (f) => {
    flowId.value = f?.id ?? '';
    flowTitle.value = f?.title ?? '';
    flowCategory.value = f?.category ?? 'lifecycle';
    flowTrigger.value = f?.trigger ?? '';
    flowSummary.value = f?.summary ?? '';
    flowSteps.value =
      f && f.steps.length > 0
        ? f.steps.map((s, idx) => ({
            order: s.order || idx + 1,
            title: s.title,
            layer: s.layer,
            method: s.method ?? '',
            detail: s.detail,
            guardCondition: s.guardCondition ?? '',
            codeRef: s.codeRef ?? '',
            symbolQuery: s.symbolQuery ?? '',
          }))
        : [createEmptyStep(1)];
    flowApiMethodsText.value = (f?.apiMethods ?? []).join('\n');
    flowCallbacksText.value = (f?.callbacks ?? []).join('\n');
    flowGuardsText.value = (f?.guards ?? []).join('\n');
    flowEdgeCasesText.value = (f?.edgeCases ?? []).join('\n');
    flowCodeRefsText.value = (f?.codeRefs ?? []).join('\n');
  },
  { immediate: true },
);

const build = (): SdkEditorBuildResult<{
  sdkId: string;
  flow: SdkLogicFlow;
  originalFlowId?: string;
}> => {
  if (!props.targetSdkId) {
    return { ok: false, error: 'Chưa xác định SDK đích cho luồng logic.' };
  }
  const candidateFlow: SdkLogicFlow = {
    id: flowId.value.trim(),
    title: flowTitle.value.trim(),
    category: flowCategory.value,
    trigger: flowTrigger.value.trim(),
    summary: flowSummary.value.trim(),
    steps: flowSteps.value.map((step, idx) => ({
      order: Number(step.order) > 0 ? Number(step.order) : idx + 1,
      title: step.title.trim(),
      layer: step.layer.trim(),
      ...(step.method.trim() ? { method: step.method.trim() } : {}),
      detail: step.detail.trim(),
      ...(step.guardCondition.trim() ? { guardCondition: step.guardCondition.trim() } : {}),
      ...(step.codeRef.trim() ? { codeRef: step.codeRef.trim() } : {}),
      ...(step.symbolQuery.trim() ? { symbolQuery: step.symbolQuery.trim() } : {}),
    })),
    apiMethods: parseLines(flowApiMethodsText.value),
    callbacks: parseLines(flowCallbacksText.value),
    guards: parseLines(flowGuardsText.value),
    edgeCases: parseLines(flowEdgeCasesText.value),
    codeRefs: parseLines(flowCodeRefsText.value),
  };
  const parsedFlow = SdkLogicFlowSchema.safeParse(candidateFlow);
  if (!parsedFlow.success) {
    return {
      ok: false,
      error: parsedFlow.error.issues[0]?.message ?? 'Thông tin luồng logic chưa hợp lệ.',
    };
  }
  return {
    ok: true,
    data: {
      sdkId: props.targetSdkId,
      flow: parsedFlow.data,
      originalFlowId: props.initialFlow?.id,
    },
  };
};

defineExpose({ build });
</script>

<template>
  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">ID luồng *</span>
      <input
        v-model="flowId"
        type="text"
        placeholder="vd: outgoing-call-pjsip"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Phân loại *</span>
      <select
        v-model="flowCategory"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <option
          v-for="(label, key) in SDK_FLOW_CATEGORY_LABELS"
          :key="key"
          :value="key"
        >
          {{ label }}
        </option>
      </select>
    </label>
  </div>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">Tên luồng logic *</span>
    <input
      v-model="flowTitle"
      type="text"
      placeholder="vd: Cuộc gọi đi (CallKit / Outgoing SIP INVITE)"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">Điểm kích hoạt (Trigger) *</span>
    <input
      v-model="flowTrigger"
      type="text"
      placeholder="vd: App gọi TelephoneManager.shared.startCall(...)"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">Tóm tắt luồng *</span>
    <textarea
      v-model="flowSummary"
      rows="2"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>

  <div class="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/50">
    <div class="flex items-center justify-between">
      <span class="text-xs font-bold text-slate-800 dark:text-slate-200">
        Các bước thực thi ({{ flowSteps.length }}) *
      </span>
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-200 dark:hover:bg-cyan-500/25 dark:hover:text-cyan-100"
        @click="addFlowStep"
      >
        <Plus class="h-3 w-3" /> Thêm bước
      </button>
    </div>

    <div
      v-for="(step, idx) in flowSteps"
      :key="idx"
      class="space-y-2 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-950/60"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-bold text-slate-600 dark:text-slate-300">
          Bước #{{ idx + 1 }}
        </span>
        <button
          v-if="flowSteps.length > 1"
          type="button"
          aria-label="Xóa bước"
          class="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/15"
          @click="removeFlowStep(idx)"
        >
          <Trash2 class="h-3 w-3" /> Xóa
        </button>
      </div>
      <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input
          v-model="step.title"
          type="text"
          placeholder="Tên bước *"
          class="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        <input
          v-model="step.layer"
          type="text"
          placeholder="Layer / Module *"
          class="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
      </div>
      <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input
          v-model="step.method"
          type="text"
          placeholder="Method / API"
          class="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        <input
          v-model="step.guardCondition"
          type="text"
          placeholder="Guard / Điều kiện chặn (nếu có)"
          class="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
      </div>
      <textarea
        v-model="step.detail"
        rows="2"
        placeholder="Mô tả chi tiết xử lý của bước này *"
        class="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
      <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input
          v-model="step.codeRef"
          type="text"
          placeholder="codeRef (vd: VBot-iOS/TelephoneSDK/CallManager.swift:120)"
          class="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        <input
          v-model="step.symbolQuery"
          type="text"
          placeholder="symbolQuery cho Source Peek"
          class="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
      </div>
    </div>
  </div>

  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">API / Methods (mỗi dòng 1 mục)</span>
      <textarea
        v-model="flowApiMethodsText"
        rows="2"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Callbacks / Events (mỗi dòng 1 mục)</span>
      <textarea
        v-model="flowCallbacksText"
        rows="2"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
  </div>

  <label class="block text-xs">
    <span class="font-semibold text-amber-700 dark:text-amber-300">Điều kiện chặn / Guards (mỗi dòng 1 mục)</span>
    <textarea
      v-model="flowGuardsText"
      rows="2"
      class="mt-1 w-full rounded-lg border border-amber-200 bg-amber-50/40 px-2.5 py-1.5 text-xs text-slate-900 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-slate-100"
    />
  </label>

  <label class="block text-xs">
    <span class="font-semibold text-rose-700 dark:text-rose-300">Edge cases & Lưu ý (mỗi dòng 1 mục)</span>
    <textarea
      v-model="flowEdgeCasesText"
      rows="2"
      class="mt-1 w-full rounded-lg border border-rose-200 bg-rose-50/40 px-2.5 py-1.5 text-xs text-slate-900 dark:border-rose-500/30 dark:bg-rose-950/20 dark:text-slate-100"
    />
  </label>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">Source Code Refs (mỗi dòng 1 path:line)</span>
    <textarea
      v-model="flowCodeRefsText"
      rows="2"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { AlertCircle, Save, X } from 'lucide-vue-next';
import type {
  SdkCapability,
  SdkCompatibilityRow,
  SdkLogicFlow,
  SdkPackage,
  SdkReleaseEntry,
  SdkVersionSnapshot,
} from '../data/sdkSchema';
import SdkEditorCapabilityForm from './sdk/SdkEditorCapabilityForm.vue';
import SdkEditorCompatForm from './sdk/SdkEditorCompatForm.vue';
import SdkEditorFlowForm from './sdk/SdkEditorFlowForm.vue';
import SdkEditorPackageForm from './sdk/SdkEditorPackageForm.vue';
import SdkEditorReleaseForm from './sdk/SdkEditorReleaseForm.vue';
import SdkEditorSnapshotForm from './sdk/SdkEditorSnapshotForm.vue';

export type SdkEditorMode =
  | 'sdk'
  | 'release'
  | 'compatibility'
  | 'flow'
  | 'snapshot'
  | 'capability';

export type SdkEditorPayload =
  | { mode: 'sdk'; pkg: SdkPackage; originalId?: string }
  | {
      mode: 'release';
      sdkId: string;
      release: SdkReleaseEntry;
      syncCurrentVersion: boolean;
      originalVersion?: string;
    }
  | { mode: 'compatibility'; row: SdkCompatibilityRow; originalId?: string }
  | { mode: 'flow'; sdkId: string; flow: SdkLogicFlow; originalFlowId?: string }
  | {
      mode: 'snapshot';
      sdkId: string;
      snapshot: SdkVersionSnapshot;
      originalSnapshotId?: string;
    }
  | {
      mode: 'capability';
      sdkId: string;
      capability: SdkCapability;
      originalCapabilityId?: string;
    };

const props = defineProps<{
  open: boolean;
  mode: SdkEditorMode;
  initialSdk?: SdkPackage | null;
  initialRelease?: SdkReleaseEntry | null;
  targetSdkId?: string;
  targetSdkName?: string;
  targetSdkFlows?: SdkLogicFlow[];
  initialCompatibility?: SdkCompatibilityRow | null;
  initialFlow?: SdkLogicFlow | null;
  initialSnapshot?: SdkVersionSnapshot | null;
  initialCapability?: SdkCapability | null;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  submit: [payload: SdkEditorPayload];
}>();

const errorMsg = ref('');

const packageFormRef = ref<InstanceType<typeof SdkEditorPackageForm> | null>(null);
const releaseFormRef = ref<InstanceType<typeof SdkEditorReleaseForm> | null>(null);
const flowFormRef = ref<InstanceType<typeof SdkEditorFlowForm> | null>(null);
const snapshotFormRef = ref<InstanceType<typeof SdkEditorSnapshotForm> | null>(null);
const capabilityFormRef = ref<InstanceType<typeof SdkEditorCapabilityForm> | null>(null);
const compatFormRef = ref<InstanceType<typeof SdkEditorCompatForm> | null>(null);

const isEditing = computed(() => {
  if (props.mode === 'sdk') return Boolean(props.initialSdk);
  if (props.mode === 'release') return Boolean(props.initialRelease);
  if (props.mode === 'flow') return Boolean(props.initialFlow);
  if (props.mode === 'snapshot') return Boolean(props.initialSnapshot);
  if (props.mode === 'capability') return Boolean(props.initialCapability);
  return Boolean(props.initialCompatibility);
});

const drawerTitle = computed(() => {
  if (props.mode === 'sdk') {
    return props.initialSdk ? `Chỉnh sửa SDK: ${props.initialSdk.name}` : 'Thêm gói SDK mới';
  }
  if (props.mode === 'release') {
    return props.initialRelease
      ? `Chỉnh sửa Release v${props.initialRelease.version}`
      : `Thêm Release mới${props.targetSdkName ? ` — ${props.targetSdkName}` : ''}`;
  }
  if (props.mode === 'flow') {
    return props.initialFlow
      ? `Chỉnh sửa luồng: ${props.initialFlow.title}`
      : `Thêm luồng & logic mới${props.targetSdkName ? ` — ${props.targetSdkName}` : ''}`;
  }
  if (props.mode === 'snapshot') {
    return props.initialSnapshot
      ? `Chỉnh sửa mốc SDK: ${props.initialSnapshot.label}`
      : `Thêm mốc phiên bản SDK${props.targetSdkName ? ` — ${props.targetSdkName}` : ''}`;
  }
  if (props.mode === 'capability') {
    return props.initialCapability
      ? `Chỉnh sửa chức năng: ${props.initialCapability.title}`
      : `Thêm chức năng SDK mới${props.targetSdkName ? ` — ${props.targetSdkName}` : ''}`;
  }
  return props.initialCompatibility
    ? `Chỉnh sửa ma trận: ${props.initialCompatibility.hostRelease}`
    : 'Thêm dòng Ma trận tương thích';
});

watch(
  () => [props.open, props.mode] as const,
  ([isOpen]) => {
    if (isOpen) {
      errorMsg.value = '';
    }
  },
);

const close = () => {
  emit('update:open', false);
};

const handleSubmit = () => {
  errorMsg.value = '';

  if (props.mode === 'sdk') {
    const res = packageFormRef.value?.build();
    if (!res) return;
    if (!res.ok) {
      errorMsg.value = res.error;
      return;
    }
    emit('submit', { mode: 'sdk', ...res.data });
    return;
  }

  if (props.mode === 'capability') {
    const res = capabilityFormRef.value?.build();
    if (!res) return;
    if (!res.ok) {
      errorMsg.value = res.error;
      return;
    }
    emit('submit', { mode: 'capability', ...res.data });
    return;
  }

  if (props.mode === 'flow') {
    const res = flowFormRef.value?.build();
    if (!res) return;
    if (!res.ok) {
      errorMsg.value = res.error;
      return;
    }
    emit('submit', { mode: 'flow', ...res.data });
    return;
  }

  if (props.mode === 'snapshot') {
    const res = snapshotFormRef.value?.build();
    if (!res) return;
    if (!res.ok) {
      errorMsg.value = res.error;
      return;
    }
    emit('submit', { mode: 'snapshot', ...res.data });
    return;
  }

  if (props.mode === 'release') {
    const res = releaseFormRef.value?.build();
    if (!res) return;
    if (!res.ok) {
      errorMsg.value = res.error;
      return;
    }
    emit('submit', { mode: 'release', ...res.data });
    return;
  }

  const res = compatFormRef.value?.build();
  if (!res) return;
  if (!res.ok) {
    errorMsg.value = res.error;
    return;
  }
  emit('submit', { mode: 'compatibility', ...res.data });
};
</script>

<template>
  <Teleport to="body">
    <div
      v-if="props.open"
      role="dialog"
      aria-modal="true"
      :aria-label="drawerTitle"
      class="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-xs"
      @mousedown.self="close"
    >
      <div class="flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-white shadow-2xl lg:max-w-3xl dark:border-slate-800 dark:bg-[#0d1424]">
        <header class="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h2 class="text-sm font-bold text-slate-900 dark:text-slate-100">
              {{ drawerTitle }}
            </h2>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">
              Thay đổi được lưu nháp tức thì và có thể ghi xuống data/sdks.json.
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng trình chỉnh sửa"
            class="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            @click="close"
          >
            <X class="h-4 w-4" />
          </button>
        </header>

        <form class="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4" @submit.prevent="handleSubmit">
          <div
            v-if="errorMsg"
            class="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
          >
            <AlertCircle class="mt-0.5 h-4 w-4 shrink-0" />
            <span>{{ errorMsg }}</span>
          </div>

          <SdkEditorPackageForm
            v-if="props.mode === 'sdk'"
            ref="packageFormRef"
            :initial-sdk="props.initialSdk"
          />

          <SdkEditorReleaseForm
            v-else-if="props.mode === 'release'"
            ref="releaseFormRef"
            :initial-release="props.initialRelease"
            :target-sdk-id="props.targetSdkId"
          />

          <SdkEditorFlowForm
            v-else-if="props.mode === 'flow'"
            ref="flowFormRef"
            :initial-flow="props.initialFlow"
            :target-sdk-id="props.targetSdkId"
          />

          <SdkEditorSnapshotForm
            v-else-if="props.mode === 'snapshot'"
            ref="snapshotFormRef"
            :initial-snapshot="props.initialSnapshot"
            :target-sdk-id="props.targetSdkId"
            :target-sdk-flows="props.targetSdkFlows"
          />

          <SdkEditorCapabilityForm
            v-else-if="props.mode === 'capability'"
            ref="capabilityFormRef"
            :initial-capability="props.initialCapability"
            :target-sdk-id="props.targetSdkId"
            :target-sdk-flows="props.targetSdkFlows"
          />

          <SdkEditorCompatForm
            v-else
            ref="compatFormRef"
            :initial-compatibility="props.initialCompatibility"
          />

          <div class="flex items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              @click="close"
            >
              Hủy
            </button>
            <button
              type="submit"
              class="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
            >
              <Save class="h-3.5 w-3.5" />
              {{ isEditing ? 'Cập nhật nháp' : 'Thêm vào nháp' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>

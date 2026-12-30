<script setup lang="ts">
import { ref, watch } from 'vue';
import {
  SDK_SNAPSHOT_ERA_LABELS,
  SDK_SNAPSHOT_FLOW_STATUS_LABELS,
} from '../../core/sdkEngine';
import {
  SdkVersionSnapshotSchema,
  type SdkFlowSnapshotEntry,
  type SdkLogicFlow,
  type SdkSnapshotEra,
  type SdkSnapshotFlowStatus,
  type SdkVersionSnapshot,
} from '../../data/sdkSchema';
import {
  parseCommaOrLines,
  parseLines,
  todayStr,
  type SdkEditorBuildResult,
} from './sdkEditorUtils';

interface SnapshotFlowSpecFormItem {
  included: boolean;
  flowId: string;
  flowTitle: string;
  status: SdkSnapshotFlowStatus;
  mechanism: string;
  stepsText: string;
  methodsText: string;
  guardsText: string;
  limitationsText: string;
  codeRefsText: string;
}

const props = defineProps<{
  initialSnapshot?: SdkVersionSnapshot | null;
  targetSdkId?: string;
  targetSdkFlows?: SdkLogicFlow[];
}>();

const snapId = ref('');
const snapVersion = ref('');
const snapLabel = ref('');
const snapEra = ref<SdkSnapshotEra>('current');
const snapReleaseDate = ref(todayStr());
const snapEngine = ref('');
const snapSummary = ref('');
const snapArchitectureNotesText = ref('');
const snapFlowSpecs = ref<SnapshotFlowSpecFormItem[]>([]);

watch(
  () => [props.initialSnapshot, props.targetSdkFlows] as const,
  ([sn, flowsList]) => {
    snapId.value = sn?.id ?? '';
    snapVersion.value = sn?.version ?? '';
    snapLabel.value = sn?.label ?? '';
    snapEra.value = sn?.era ?? 'current';
    snapReleaseDate.value = sn?.releaseDate ?? todayStr();
    snapEngine.value = sn?.engine ?? '';
    snapSummary.value = sn?.summary ?? '';
    snapArchitectureNotesText.value = (sn?.architectureNotes ?? []).join('\n');

    const flows = flowsList ?? [];
    const specMap = sn?.flowSpecs ?? {};
    const seen = new Set<string>();
    const rows: SnapshotFlowSpecFormItem[] = [];
    for (const flow of flows) {
      seen.add(flow.id);
      const existing = specMap[flow.id];
      rows.push({
        included: Boolean(existing),
        flowId: flow.id,
        flowTitle: flow.title,
        status: existing?.status ?? 'supported',
        mechanism: existing?.mechanism ?? '',
        stepsText: (existing?.steps ?? []).join('\n'),
        methodsText: (existing?.methods ?? []).join('\n'),
        guardsText: (existing?.guards ?? []).join('\n'),
        limitationsText: (existing?.limitations ?? []).join('\n'),
        codeRefsText: (existing?.codeRefs ?? []).join('\n'),
      });
    }
    for (const [k, existing] of Object.entries(specMap)) {
      if (seen.has(k)) continue;
      rows.push({
        included: true,
        flowId: k,
        flowTitle: k,
        status: existing.status,
        mechanism: existing.mechanism,
        stepsText: (existing.steps ?? []).join('\n'),
        methodsText: (existing.methods ?? []).join('\n'),
        guardsText: (existing.guards ?? []).join('\n'),
        limitationsText: (existing.limitations ?? []).join('\n'),
        codeRefsText: (existing.codeRefs ?? []).join('\n'),
      });
    }
    snapFlowSpecs.value = rows;
  },
  { immediate: true },
);

const build = (): SdkEditorBuildResult<{
  sdkId: string;
  snapshot: SdkVersionSnapshot;
  originalSnapshotId?: string;
}> => {
  if (!props.targetSdkId) {
    return { ok: false, error: 'Chưa xác định SDK đích cho mốc phiên bản.' };
  }
  const flowSpecs: Record<string, SdkFlowSnapshotEntry> = {};
  for (const item of snapFlowSpecs.value) {
    if (!item.included) continue;
    flowSpecs[item.flowId] = {
      status: item.status,
      mechanism: item.mechanism.trim(),
      steps: parseLines(item.stepsText),
      methods: parseLines(item.methodsText),
      guards: parseLines(item.guardsText),
      limitations: parseLines(item.limitationsText),
      codeRefs: parseCommaOrLines(item.codeRefsText),
    };
  }
  const candidateSnapshot: SdkVersionSnapshot = {
    id: snapId.value.trim(),
    version: snapVersion.value.trim(),
    label: snapLabel.value.trim(),
    era: snapEra.value,
    releaseDate: snapReleaseDate.value.trim(),
    engine: snapEngine.value.trim(),
    summary: snapSummary.value.trim(),
    architectureNotes: parseLines(snapArchitectureNotesText.value),
    flowSpecs,
  };
  const parsedSnapshot = SdkVersionSnapshotSchema.safeParse(candidateSnapshot);
  if (!parsedSnapshot.success) {
    return {
      ok: false,
      error: parsedSnapshot.error.issues[0]?.message ?? 'Thông tin mốc phiên bản SDK chưa hợp lệ.',
    };
  }
  return {
    ok: true,
    data: {
      sdkId: props.targetSdkId,
      snapshot: parsedSnapshot.data,
      originalSnapshotId: props.initialSnapshot?.id,
    },
  };
};

defineExpose({ build });
</script>

<template>
  <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">ID mốc *</span>
      <input
        v-model="snapId"
        type="text"
        placeholder="vd: ios-host-pjsip-v3"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Phiên bản *</span>
      <input
        v-model="snapVersion"
        type="text"
        placeholder="vd: 2.2.0"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Nhóm thế hệ (Era) *</span>
      <select
        v-model="snapEra"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <option
          v-for="(label, key) in SDK_SNAPSHOT_ERA_LABELS"
          :key="key"
          :value="key"
        >
          {{ label }}
        </option>
      </select>
    </label>
  </div>

  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Nhãn hiển thị *</span>
      <input
        v-model="snapLabel"
        type="text"
        placeholder="vd: Host SDK Hiện tại (PJSIP Custom)"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
    <label class="block text-xs">
      <span class="font-semibold text-slate-700 dark:text-slate-200">Ngày mốc (YYYY-MM-DD) *</span>
      <input
        v-model="snapReleaseDate"
        type="text"
        placeholder="2026-12-01"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
    </label>
  </div>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">Engine lõi *</span>
    <input
      v-model="snapEngine"
      type="text"
      placeholder="vd: PJSIP 2.x + VBotSIPRuntimePatcher"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">Tóm tắt kiến trúc mốc *</span>
    <textarea
      v-model="snapSummary"
      rows="2"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>

  <label class="block text-xs">
    <span class="font-semibold text-slate-700 dark:text-slate-200">Ghi chú kiến trúc (mỗi dòng 1 mục)</span>
    <textarea
      v-model="snapArchitectureNotesText"
      rows="2"
      class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    />
  </label>

  <div class="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/50">
    <div class="text-xs font-bold text-slate-800 dark:text-slate-200">
      Đặc tả hành vi theo từng luồng ({{ snapFlowSpecs.filter((s) => s.included).length }}/{{ snapFlowSpecs.length }} luồng)
    </div>
    <div
      v-if="snapFlowSpecs.length === 0"
      class="text-xs text-slate-500 dark:text-slate-400"
    >
      SDK chưa có luồng nào được khai báo. Hãy thêm luồng ở tab "Luồng & Logic" trước.
    </div>
    <div
      v-for="item in snapFlowSpecs"
      :key="item.flowId"
      class="space-y-2 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-950/60"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <label class="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
          <input v-model="item.included" type="checkbox" class="rounded" />
          <span>{{ item.flowTitle }}</span>
          <span class="font-mono text-[10px] text-slate-400">({{ item.flowId }})</span>
        </label>
        <select
          v-if="item.included"
          v-model="item.status"
          class="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option
            v-for="(label, key) in SDK_SNAPSHOT_FLOW_STATUS_LABELS"
            :key="key"
            :value="key"
          >
            {{ label }}
          </option>
        </select>
      </div>
      <template v-if="item.included">
        <input
          v-model="item.mechanism"
          type="text"
          placeholder="Cơ chế xử lý ở mốc này *"
          class="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <textarea
            v-model="item.stepsText"
            rows="2"
            placeholder="Các bước ở mốc này (mỗi dòng 1 bước)"
            class="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <textarea
            v-model="item.methodsText"
            rows="2"
            placeholder="Methods / Symbols (mỗi dòng 1 mục)"
            class="w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <textarea
            v-model="item.guardsText"
            rows="2"
            placeholder="Guards / Điều kiện chặn (mỗi dòng 1 mục)"
            class="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <textarea
            v-model="item.limitationsText"
            rows="2"
            placeholder="Giới hạn / Rủi ro ở mốc này (mỗi dòng 1 mục)"
            class="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
        <input
          v-model="item.codeRefsText"
          type="text"
          placeholder="codeRefs (cách nhau bằng dấu phẩy, vd: VBot-iOS/TelephoneSDK/File.swift:10)"
          class="w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
      </template>
    </div>
  </div>
</template>

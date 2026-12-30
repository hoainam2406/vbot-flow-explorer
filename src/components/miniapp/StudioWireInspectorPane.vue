<script setup lang="ts">
import { ref } from 'vue';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Copy,
  Cpu,
  Download,
  HelpCircle,
  PlaySquare,
  Trash2,
  Upload,
  Webhook,
  X,
} from 'lucide-vue-next';
import type { ContractCommandSpec } from '../../core/miniAppContractBuilder';
import type { HostFetchMockRule } from '../../core/miniAppHostFetchMock';
import type {
  SandboxCommandResult,
  SandboxWireLogEntry,
} from '../../core/miniAppSandboxEngine';
import type {
  WireReplaySummary,
  WireSessionFile,
} from '../../core/miniAppWireSession';
import JsonCodeBlock from '../JsonCodeBlock.vue';

export type InspectorTab = 'response' | 'sdk' | 'native';

const props = defineProps<{
  wireLogs: SandboxWireLogEntry[];
  selectedLogId: string | null;
  selectedWireFrame: SandboxWireLogEntry | null;
  inspectorTab: InspectorTab;
  activeCommandSpec: ContractCommandSpec;
  lastResult: SandboxCommandResult | null;
  inspectedJsonString: string;
  inspectedSdkSnippet: string;
  canRecordSelectedWireMock: boolean;
  exportBundleOpen: boolean;
  exportBundleRedact: boolean;
  exportUnredactedConfirmed: boolean;
  pendingImportedMockRules: { appId: string; rules: HostFetchMockRule[] } | null;
  replaySession: WireSessionFile | null;
  replaySummary: WireReplaySummary | null;
  replayStepIndex: number;
}>();

const emit = defineEmits<{
  'update:selectedLogId': [id: string | null];
  'update:inspectorTab': [tab: InspectorTab];
  'update:exportBundleRedact': [value: boolean];
  'update:exportUnredactedConfirmed': [value: boolean];
  importWireSession: [file: File];
  importReproBundle: [file: File];
  toggleExportReproBundle: [];
  downloadReproBundle: [];
  copyWireSession: [];
  copyBugReport: [];
  exportWireSession: [];
  clearWireLogs: [];
  confirmApplyImportedMockRules: [];
  dismissImportedMockRules: [];
  stepReplayFrame: [delta: number];
  runReplayEngineComparison: [];
  exitReplayMode: [];
  recordMockRule: [];
  copyValue: [key: string, text: string, label: string];
}>();

const importFileRef = ref<HTMLInputElement | null>(null);
const importReproFileRef = ref<HTMLInputElement | null>(null);

const triggerImportWireSession = () => {
  importFileRef.value?.click();
};

const triggerImportReproBundle = () => {
  importReproFileRef.value?.click();
};

const onWireFileChange = (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) emit('importWireSession', file);
};

const onReproFileChange = (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) emit('importReproBundle', file);
};

const WIRE_BADGE: Record<SandboxWireLogEntry['direction'], { label: string; cls: string }> = {
  miniapp_to_host: {
    label: 'TX JS → Host',
    cls: 'border-cyan-300 bg-cyan-50 text-cyan-800 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-300',
  },
  native_process: {
    label: 'NATIVE',
    cls: 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300',
  },
  host_to_miniapp: {
    label: 'RX Host → JS',
    cls: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  system: {
    label: 'SYSTEM',
    cls: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300',
  },
};
</script>

<template>
  <div data-studio-tour="console-col" class="flex min-h-0 flex-col gap-3 xl:col-span-4">
    <!-- Wire Console Log -->
    <div class="flex min-h-[180px] flex-1 flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/75">
      <div class="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
        <span class="inline-flex items-center gap-1 text-xs font-bold text-slate-900 dark:text-slate-100">
          Live Wire ({{ props.wireLogs.length }})
          <span
            title="Bấm bất kỳ dòng TX / NATIVE / RX nào để soi payload JSON, xuất/nhập phiên JSON hoặc replay"
            class="inline-flex cursor-help items-center text-slate-400 hover:text-cyan-500 dark:text-slate-500 dark:hover:text-cyan-300"
          >
            <HelpCircle class="h-3 w-3" />
          </span>
        </span>
        <div class="flex flex-wrap items-center gap-1.5">
          <input
            ref="importFileRef"
            type="file"
            accept="application/json,.json"
            class="hidden"
            @change="onWireFileChange"
          />
          <input
            ref="importReproFileRef"
            type="file"
            accept="application/json,.json"
            class="hidden"
            @change="onReproFileChange"
          />
          <button
            type="button"
            title="Nhập file phiên Wire Log (.json) để xem & Replay"
            class="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            @click="triggerImportWireSession"
          >
            <Upload class="h-2.5 w-2.5" />
            Nhập
          </button>
          <button
            type="button"
            title="Nhập & Replay Repro Bundle (vbot-miniapp-repro/v1)"
            class="inline-flex items-center gap-1 rounded border border-cyan-200 bg-cyan-50 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-300"
            @click="triggerImportReproBundle"
          >
            <Upload class="h-2.5 w-2.5" />
            Nhập Repro
          </button>
          <button
            type="button"
            title="Xuất 1-Click Repro Bundle (.json)"
            class="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800 hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300"
            @click="emit('toggleExportReproBundle')"
          >
            <Download class="h-2.5 w-2.5" />
            Xuất Repro Bundle
          </button>
          <button
            type="button"
            :disabled="props.wireLogs.length === 0"
            title="Copy phiên JSON (đã che token)"
            class="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            @click="emit('copyWireSession')"
          >
            <Copy class="h-2.5 w-2.5" />
            Copy
          </button>
          <button
            type="button"
            :disabled="props.wireLogs.length === 0"
            title="Copy Bug Report Markdown gửi VBot Work"
            class="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-40 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25 dark:hover:text-amber-100"
            @click="emit('copyBugReport')"
          >
            <Copy class="h-2.5 w-2.5" />
            Bug MD
          </button>
          <button
            type="button"
            :disabled="props.wireLogs.length === 0"
            title="Tải file phiên Wire Log (.json)"
            class="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            @click="emit('exportWireSession')"
          >
            <Download class="h-2.5 w-2.5" />
            .json
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-rose-500 dark:text-slate-400"
            @click="emit('clearWireLogs')"
          >
            <Trash2 class="h-3 w-3" />
            Xoá
          </button>
        </div>
      </div>

      <div
        v-if="props.exportBundleOpen"
        class="space-y-2 border-b border-indigo-200 bg-indigo-50/80 px-3 py-2.5 text-[11px] text-slate-800 dark:border-indigo-500/35 dark:bg-indigo-950/35 dark:text-slate-100"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="font-bold text-indigo-900 dark:text-indigo-200">
            Xuất Repro Bundle (vbot-miniapp-repro/v1)
          </span>
          <button
            type="button"
            class="rounded p-0.5 text-slate-500 hover:bg-indigo-100 dark:hover:bg-slate-800"
            @click="emit('toggleExportReproBundle')"
          >
            <X class="h-3.5 w-3.5" />
          </button>
        </div>
        <label class="flex cursor-pointer items-center gap-2 font-medium">
          <input
            :checked="props.exportBundleRedact"
            type="checkbox"
            class="rounded border-slate-300"
            @change="emit('update:exportBundleRedact', ($event.target as HTMLInputElement).checked)"
          />
          <span>Tự động che token, secret, cookie &amp; OTP (Khuyến nghị)</span>
        </label>
        <div
          v-if="!props.exportBundleRedact"
          class="space-y-1.5 rounded-lg border border-rose-400 bg-rose-50 p-2 text-[10.5px] text-rose-900 dark:border-rose-500/60 dark:bg-rose-950/50 dark:text-rose-100"
        >
          <div class="flex items-start gap-1.5 font-bold">
            <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>
              Cảnh báo: File xuất ra có thể chứa access token, Authorization header, cookie hoặc dữ liệu nhạy cảm thật!
            </span>
          </div>
          <label class="flex cursor-pointer items-center gap-1.5 font-semibold">
            <input
              :checked="props.exportUnredactedConfirmed"
              type="checkbox"
              class="rounded border-rose-400"
              @change="
                emit(
                  'update:exportUnredactedConfirmed',
                  ($event.target as HTMLInputElement).checked,
                )
              "
            />
            <span>Tôi hiểu rủi ro và xác nhận tải xuống bản chưa che dữ liệu</span>
          </label>
        </div>
        <div class="flex items-center justify-end gap-1.5">
          <button
            type="button"
            class="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            @click="emit('toggleExportReproBundle')"
          >
            Huỷ
          </button>
          <button
            type="button"
            :disabled="!props.exportBundleRedact && !props.exportUnredactedConfirmed"
            class="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[10.5px] font-bold text-white transition disabled:cursor-not-allowed disabled:opacity-45"
            :class="
              props.exportBundleRedact
                ? 'bg-indigo-600 hover:bg-indigo-500'
                : 'bg-rose-600 hover:bg-rose-500'
            "
            @click="emit('downloadReproBundle')"
          >
            <Download class="h-3 w-3" />
            {{ props.exportBundleRedact ? 'Tải Repro Bundle (An toàn)' : 'Xác nhận tải bản chưa che' }}
          </button>
        </div>
      </div>

      <div
        v-if="props.pendingImportedMockRules"
        class="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-[10.5px] text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-100"
      >
        <span class="font-semibold">
          Bundle có {{ props.pendingImportedMockRules.rules.length }} Mock Rules. Bạn có muốn ghi đè Mock Rules hiện tại trong trình duyệt?
        </span>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            class="rounded border border-amber-300 bg-white px-2 py-0.5 font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-slate-900 dark:text-amber-200"
            @click="emit('dismissImportedMockRules')"
          >
            Giữ nguyên cũ
          </button>
          <button
            type="button"
            class="rounded bg-amber-600 px-2 py-0.5 font-bold text-white hover:bg-amber-500"
            @click="emit('confirmApplyImportedMockRules')"
          >
            Xác nhận ghi đè
          </button>
        </div>
      </div>

      <div
        v-if="props.replaySession"
        class="flex flex-wrap items-center justify-between gap-1.5 border-b border-cyan-200 bg-cyan-50/80 px-3 py-1.5 text-[10.5px] text-cyan-950 dark:border-cyan-500/30 dark:bg-cyan-500/10 dark:text-cyan-200"
      >
        <div class="flex items-center gap-1.5">
          <span class="font-bold">Replay: {{ props.replaySession.appId }}</span>
          <button
            type="button"
            class="rounded border border-cyan-300 bg-white p-0.5 dark:border-cyan-500/40 dark:bg-slate-900"
            @click="emit('stepReplayFrame', -1)"
          >
            <ChevronLeft class="h-3 w-3" />
          </button>
          <span class="font-mono">{{ props.replayStepIndex + 1 }}/{{ props.wireLogs.length }}</span>
          <button
            type="button"
            class="rounded border border-cyan-300 bg-white p-0.5 dark:border-cyan-500/40 dark:bg-slate-900"
            @click="emit('stepReplayFrame', 1)"
          >
            <ChevronRight class="h-3 w-3" />
          </button>
        </div>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded bg-cyan-600 px-2 py-0.5 font-semibold text-white hover:bg-cyan-500"
            @click="emit('runReplayEngineComparison')"
          >
            <PlaySquare class="h-3 w-3" />
            Chạy lại Engine
          </button>
          <span v-if="props.replaySummary" class="font-mono font-bold">
            Khớp {{ props.replaySummary.matchedCount }}/{{ props.replaySummary.totalCommands }}
          </span>
          <button
            type="button"
            class="rounded p-0.5 hover:bg-cyan-200/70 dark:hover:bg-cyan-500/30"
            @click="emit('exitReplayMode')"
          >
            <X class="h-3 w-3" />
          </button>
        </div>
      </div>

      <div class="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5">
        <p v-if="props.wireLogs.length === 0" class="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Bấm <strong>Gửi lên Host</strong> hoặc dùng nút trên <strong>Mock Phone</strong> để xem packet chạy qua Bridge.
        </p>

        <button
          v-for="frame in props.wireLogs"
          :key="frame.id"
          type="button"
          class="flex w-full flex-col gap-0.5 rounded-lg border p-2 text-left transition"
          :class="
            props.selectedWireFrame?.id === frame.id
              ? 'border-cyan-400 bg-cyan-50/60 dark:border-cyan-500/60 dark:bg-cyan-500/10'
              : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-slate-700'
          "
          @click="emit('update:selectedLogId', frame.id)"
        >
          <div class="flex items-center justify-between gap-1.5">
            <span class="rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold" :class="WIRE_BADGE[frame.direction].cls">
              {{ WIRE_BADGE[frame.direction].label }}
            </span>
            <span class="font-mono text-[10px] font-bold text-slate-800 dark:text-slate-200">
              {{ frame.methodOrEvent }}
            </span>
            <span
              class="ml-auto rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase"
              :class="
                frame.status === 'ok'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                  : frame.status === 'pending'
                    ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                    : 'bg-rose-500/20 text-rose-600 dark:text-rose-300'
              "
            >
              {{ frame.status }}
            </span>
          </div>
          <div class="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
            <span class="truncate font-mono">{{ frame.channel }}</span>
            <span class="shrink-0 font-mono">{{ frame.timestamp }}</span>
          </div>
        </button>
      </div>
    </div>

    <!-- 3-Tab Frame Inspector -->
    <div class="flex min-h-[210px] flex-1 flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/75">
      <div class="flex items-center gap-1 border-b border-slate-200 px-3 py-1.5 dark:border-slate-800">
        <button
          type="button"
          class="rounded-md px-2 py-1 text-[11px] font-semibold transition"
          :class="
            props.inspectorTab === 'response'
              ? 'bg-slate-900 text-white dark:bg-cyan-500/20 dark:text-cyan-300'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
          "
          @click="emit('update:inspectorTab', 'response')"
        >
          Response &amp; Wire JSON
        </button>
        <button
          type="button"
          class="rounded-md px-2 py-1 text-[11px] font-semibold transition"
          :class="
            props.inspectorTab === 'sdk'
              ? 'bg-slate-900 text-white dark:bg-cyan-500/20 dark:text-cyan-300'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
          "
          @click="emit('update:inspectorTab', 'sdk')"
        >
          Code @vbotma/sdk
        </button>
        <button
          type="button"
          class="rounded-md px-2 py-1 text-[11px] font-semibold transition"
          :class="
            props.inspectorTab === 'native'
              ? 'bg-slate-900 text-white dark:bg-cyan-500/20 dark:text-cyan-300'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
          "
          @click="emit('update:inspectorTab', 'native')"
        >
          Host Native iOS/Android
        </button>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto p-3">
        <!-- Inspector 1: JSON -->
        <div v-if="props.inspectorTab === 'response'" class="space-y-2">
          <div
            v-if="props.lastResult?.parityAlertNote"
            class="flex items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
          >
            <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{{ props.lastResult.parityAlertNote }}</span>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
            <span class="font-mono font-semibold text-slate-500 dark:text-slate-400">
              {{ props.selectedWireFrame ? props.selectedWireFrame.methodOrEvent : props.activeCommandSpec.method }}
            </span>
            <div class="flex items-center gap-1.5">
              <button
                v-if="props.canRecordSelectedWireMock"
                type="button"
                class="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300"
                title="Lưu kết quả host_fetch này thành Mock Rule dùng lại"
                @click="emit('recordMockRule')"
              >
                <Webhook class="h-2.5 w-2.5" />
                + Lưu Mock Rule
              </button>
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                @click="emit('copyValue', 'inspect-json', props.inspectedJsonString, 'Wire JSON')"
              >
                <Copy class="h-2.5 w-2.5" />
                Copy
              </button>
            </div>
          </div>
          <JsonCodeBlock :code="props.inspectedJsonString" />
        </div>

        <!-- Inspector 2: SDK Snippet -->
        <div v-else-if="props.inspectorTab === 'sdk'" class="space-y-2">
          <div class="flex items-center justify-between text-[11px]">
            <span class="font-semibold text-cyan-700 dark:text-cyan-300">Copy vào project Mini App Web:</span>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              @click="emit('copyValue', 'inspect-sdk', props.inspectedSdkSnippet, 'Code SDK')"
            >
              <Copy class="h-2.5 w-2.5" />
              Copy Code
            </button>
          </div>
          <pre class="overflow-x-auto rounded-lg border border-slate-800 bg-[#0b1120] p-2.5 font-mono text-[11px] leading-relaxed text-cyan-100"><code>{{ props.inspectedSdkSnippet }}</code></pre>
        </div>

        <!-- Inspector 3: Native Traces -->
        <div v-else class="space-y-2 text-xs">
          <div class="rounded-lg border border-indigo-200 bg-indigo-50/60 p-2.5 dark:border-indigo-500/30 dark:bg-indigo-500/10">
            <div class="flex items-center gap-1 text-[10px] font-bold text-indigo-700 uppercase dark:text-indigo-300">
              <Cpu class="h-3 w-3" />
              iOS Swift Handler
            </div>
            <code class="mt-1 block font-mono text-[11px] font-bold text-slate-900 dark:text-slate-100">
              {{ props.lastResult?.nativeIosTrace.fn ?? props.activeCommandSpec.iosHandler }}
            </code>
            <p v-if="props.lastResult" class="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
              {{ props.lastResult.nativeIosTrace.detail }}
            </p>
          </div>

          <div class="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <div class="flex items-center gap-1 text-[10px] font-bold text-emerald-700 uppercase dark:text-emerald-300">
              <Cpu class="h-3 w-3" />
              Android Kotlin Handler
            </div>
            <code class="mt-1 block font-mono text-[11px] font-bold text-slate-900 dark:text-slate-100">
              {{ props.lastResult?.nativeAndroidTrace.fn ?? props.activeCommandSpec.androidHandler }}
            </code>
            <p v-if="props.lastResult" class="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
              {{ props.lastResult.nativeAndroidTrace.detail }}
            </p>
          </div>

          <div
            v-if="props.lastResult?.parityAlertNote || props.activeCommandSpec.parityNote"
            class="rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
          >
            <strong>Cảnh báo Parity:</strong> {{ props.lastResult?.parityAlertNote ?? props.activeCommandSpec.parityNote }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

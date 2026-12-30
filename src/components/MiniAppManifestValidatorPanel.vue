<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { AlertTriangle, CheckCircle2, Copy, Download, FileJson, ShieldAlert, Upload } from 'lucide-vue-next';
import { useToast } from '../composables/useToast';
import { copyTextToClipboard, downloadTextFile } from '../core/downloadHelper';
import {
  ACTION_HOST_REQUIREMENTS,
  exportManifestReadinessMarkdown,
  validateMiniAppManifestJson,
} from '../core/miniAppManifestValidator';

const props = defineProps<{
  incomingManifestJson?: string;
}>();

const { pushToast } = useToast();

const SAMPLES: Record<string, string> = {
  'vb-ma-user-status': JSON.stringify(
    {
      schemaVersion: 1,
      appId: 'vb-ma-user-status',
      name: 'Trạng thái tài khoản',
      version: '0.1.11',
      entry: 'index.html',
      hidden: true,
      sdk: { package: '@vbotma/sdk', minVersion: '1.3.0' },
      capabilities: { moduleTokens: [], hostFetch: [], permissions: {} },
    },
    null,
    2,
  ),
  'vb-ma-user-contact': JSON.stringify(
    {
      schemaVersion: 1,
      appId: 'vb-ma-user-contact',
      name: 'Danh bạ cá nhân',
      version: '0.1.13',
      entry: 'index.html',
      hidden: true,
      sdk: { package: '@vbotma/sdk', minVersion: '1.3.0' },
      capabilities: { moduleTokens: [], hostFetch: [], permissions: { CUOC_GOI: [] } },
    },
    null,
    2,
  ),
  'vb-ma-call-transfer': JSON.stringify(
    {
      schemaVersion: 1,
      appId: 'vb-ma-call-transfer',
      name: 'Chuyển tiếp cuộc gọi',
      version: '0.1.16',
      entry: 'index.html',
      sdk: { package: '@vbotma/sdk', minVersion: '1.3.0' },
      capabilities: {
        moduleTokens: ['CRM'],
        hostFetch: [],
        permissions: {
          CUOC_GOI: ['DANG_DIEN_RA', 'LICH_SU'],
          KHACH_HANG: ['XEM'],
          THANH_VIEN: ['XEM'],
        },
      },
    },
    null,
    2,
  ),
};

const manifestText = ref(props.incomingManifestJson || SAMPLES['vb-ma-user-status']);
const selectedActions = ref<string[]>(['user_state_socket_send']);
const fileInputRef = ref<HTMLInputElement | null>(null);

watch(
  () => props.incomingManifestJson,
  (val) => {
    if (val && val.trim()) {
      manifestText.value = val;
    }
  },
);

const report = computed(() =>
  validateMiniAppManifestJson(manifestText.value, {
    usedActions: selectedActions.value,
  }),
);

const loadSample = (key: string) => {
  manifestText.value = SAMPLES[key] ?? '';
  if (key === 'vb-ma-user-status') selectedActions.value = ['user_state_socket_send'];
  else if (key === 'vb-ma-user-contact') selectedActions.value = ['user_contact_get_config', 'make_call'];
  else selectedActions.value = ['make_call'];
};

const handleFileUpload = async (ev: Event) => {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  manifestText.value = await file.text();
  input.value = '';
  pushToast(`Đã nạp ${file.name}`, 'success');
};

const copyReport = async () => {
  const md = exportManifestReadinessMarkdown(report.value);
  const ok = await copyTextToClipboard(md);
  pushToast(ok ? 'Đã copy Readiness Report Markdown' : 'Copy thất bại', ok ? 'success' : 'error');
};

const downloadReport = () => {
  const md = exportManifestReadinessMarkdown(report.value);
  downloadTextFile(md, `${report.value.appId ?? 'miniapp'}-readiness.md`, 'text/markdown;charset=utf-8');
};
</script>

<template>
  <div class="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-12">
    <!-- Left: Input & Capability checks -->
    <div class="flex flex-col gap-3 lg:col-span-6">
      <div class="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/80">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
            <FileJson class="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            manifest.json cần kiểm duyệt
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <input ref="fileInputRef" type="file" accept=".json,application/json" class="hidden" @change="handleFileUpload" />
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              @click="fileInputRef?.click()"
            >
              <Upload class="h-3 w-3" />
              Nạp file
            </button>
            <button
              v-for="key in Object.keys(SAMPLES)"
              :key="key"
              type="button"
              class="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 font-mono text-[10px] font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25 dark:hover:text-indigo-100"
              @click="loadSample(key)"
            >
              {{ key.replace('vb-ma-', '') }}
            </button>
          </div>
        </div>
        <textarea
          v-model="manifestText"
          spellcheck="false"
          rows="14"
          class="mt-2.5 w-full rounded-lg border border-slate-300 bg-[#0b1120] p-3 font-mono text-xs text-cyan-100 focus:border-cyan-500 focus:outline-none dark:border-slate-700"
        />
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/80">
        <div class="text-xs font-bold text-slate-900 dark:text-slate-100">
          Các Host Action / SDK Feature mà Mini App sử dụng
        </div>
        <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
          Chọn để tự động tính Minimum Host Compatibility (iOS / Android / Web SDK).
        </p>
        <div class="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          <label
            v-for="req in ACTION_HOST_REQUIREMENTS"
            :key="req.id"
            class="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2 text-[11px] hover:border-cyan-300 dark:border-slate-700 dark:bg-slate-800/60"
          >
            <input v-model="selectedActions" :value="req.id" type="checkbox" class="mt-0.5 rounded" />
            <span>
              <span class="block font-semibold text-slate-800 dark:text-slate-100">{{ req.label }}</span>
              <span class="block text-[10px] text-slate-500 dark:text-slate-400">{{ req.note }}</span>
            </span>
          </label>
        </div>
      </div>
    </div>

    <!-- Right: Validation Report -->
    <div class="flex flex-col gap-3 lg:col-span-6">
      <div class="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span
              class="rounded-full px-3 py-1 text-xs font-bold uppercase"
              :class="
                report.status === 'ready'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                  : report.status === 'needs_attention'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                    : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
              "
            >
              {{ report.status === 'ready' ? 'Sẵn sàng phát hành' : report.status === 'needs_attention' ? 'Cần lưu ý' : 'Bị chặn (Lỗi)' }}
            </span>
            <span class="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
              {{ report.readinessScore }}/100
            </span>
          </div>
          <div class="flex items-center gap-1.5">
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              @click="copyReport"
            >
              <Copy class="h-3 w-3" />
              Copy MD
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500"
              @click="downloadReport"
            >
              <Download class="h-3 w-3" />
              Tải .md
            </button>
          </div>
        </div>

        <div class="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
          <div class="rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800/70">
            <div class="text-[10px] text-slate-500 dark:text-slate-400">@vbotma/sdk</div>
            <div class="font-mono font-bold text-slate-900 dark:text-cyan-300">&gt;= {{ report.compatibility.minWebSdk }}</div>
          </div>
          <div class="rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800/70">
            <div class="text-[10px] text-slate-500 dark:text-slate-400">VbMaSDK iOS</div>
            <div class="font-mono font-bold text-indigo-700 dark:text-indigo-300">&gt;= {{ report.compatibility.minIosSdk }}</div>
          </div>
          <div class="rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800/70">
            <div class="text-[10px] text-slate-500 dark:text-slate-400">VbMaSDK Android</div>
            <div class="font-mono font-bold text-emerald-700 dark:text-emerald-300">&gt;= {{ report.compatibility.minAndroidSdk }}</div>
          </div>
        </div>

        <p
          v-if="report.compatibility.requiresSupportedActionsCheck"
          class="mt-2 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/12 dark:text-amber-200"
        >
          ⚠️ Bắt buộc kiểm tra <code class="font-mono">get_supported_actions</code> trước khi gọi các tính năng mới để không timeout trên Host cũ.
        </p>
      </div>

      <div class="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80">
        <div class="text-xs font-bold text-slate-900 dark:text-slate-100">
          Kết quả kiểm tra ({{ report.issues.length }})
        </div>
        <div
          v-for="(issue, idx) in report.issues"
          :key="idx"
          class="flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs"
          :class="
            issue.severity === 'error'
              ? 'border-rose-200 bg-rose-50/80 text-rose-900 dark:border-rose-500/35 dark:bg-rose-500/10 dark:text-rose-200'
              : issue.severity === 'warning'
                ? 'border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200'
                : 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-500/10 dark:text-emerald-200'
          "
        >
          <ShieldAlert v-if="issue.severity === 'error'" class="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <AlertTriangle v-else-if="issue.severity === 'warning'" class="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <CheckCircle2 v-else class="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div class="min-w-0">
            <div class="font-mono text-[10px] font-bold opacity-80">{{ issue.field }} · {{ issue.code }}</div>
            <div class="font-medium">{{ issue.message }}</div>
            <div v-if="issue.recommendation" class="mt-0.5 text-[11px] opacity-85">
              → {{ issue.recommendation }}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

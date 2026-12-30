<script setup lang="ts">
import { computed, ref } from 'vue';
import { Download, FileJson, FlaskConical } from 'lucide-vue-next';
import type {
  ContractTestSuiteReport,
  LiveComplianceCheck,
} from '../../core/miniAppContractTestRunner';
import type { SandboxFaultId } from '../../core/miniAppSandboxEngine';

const props = defineProps<{
  appNameVi: string;
  appId: string;
  suiteReport: ContractTestSuiteReport | null;
  liveComplianceChecks: LiveComplianceCheck[];
  wireLogsCount: number;
}>();

const emit = defineEmits<{
  runSuite: [];
  downloadMarkdown: [];
  downloadJson: [];
  triggerQuickLiveFault: [fault: SandboxFaultId];
}>();

const suiteFilter = ref<'all' | 'fail' | 'warning' | 'pass'>('all');

const filteredSuiteResults = computed(() => {
  if (!props.suiteReport) return [];
  if (suiteFilter.value === 'all') return props.suiteReport.results;
  return props.suiteReport.results.filter((r) => r.status === suiteFilter.value);
});
</script>

<template>
  <div class="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
    <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80">
      <div>
        <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">
          Kiểm thử Chuẩn Hợp đồng Bridge — {{ props.appNameVi }} ({{ props.appId }})
        </h3>
        <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Chạy tự động trên cả iOS &amp; Android (Lifecycle, 401 Refresh/Logout, RBAC 2 tầng, Bảo mật &amp; Custom Actions) + Đánh giá Live Iframe.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-500"
          @click="emit('runSuite')"
        >
          <FlaskConical class="h-3.5 w-3.5" />
          Chạy lại Test Suite
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          @click="emit('downloadMarkdown')"
        >
          <Download class="h-3.5 w-3.5" />
          Biên bản (.md)
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          @click="emit('downloadJson')"
        >
          <FileJson class="h-3.5 w-3.5" />
          Kết quả (.json)
        </button>
      </div>
    </div>

    <div v-if="props.suiteReport" class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span class="rounded-full bg-emerald-100 px-3 py-1 font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
            Pass: {{ props.suiteReport.passed }}
          </span>
          <span class="rounded-full bg-amber-100 px-3 py-1 font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
            Cảnh báo Parity: {{ props.suiteReport.warnings }}
          </span>
          <span class="rounded-full bg-rose-100 px-3 py-1 font-bold text-rose-800 dark:bg-rose-500/20 dark:text-rose-300">
            Fail: {{ props.suiteReport.failed }}
          </span>
          <span class="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            ({{ props.suiteReport.durationMs }} ms)
          </span>
        </div>

        <div class="flex flex-wrap gap-1">
          <button
            v-for="tab in [
              { id: 'all', label: `Tất cả (${props.suiteReport.total})` },
              { id: 'fail', label: `Fail (${props.suiteReport.failed})` },
              { id: 'warning', label: `Parity (${props.suiteReport.warnings})` },
              { id: 'pass', label: `Pass (${props.suiteReport.passed})` },
            ] as const"
            :key="tab.id"
            type="button"
            class="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition"
            :class="
              suiteFilter === tab.id
                ? 'border-indigo-600 bg-indigo-600 text-white dark:border-cyan-500 dark:bg-cyan-500 dark:text-slate-950'
                : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            "
            @click="suiteFilter = tab.id"
          >
            {{ tab.label }}
          </button>
        </div>
      </div>

      <ul class="space-y-2">
        <li
          v-for="item in filteredSuiteResults"
          :key="item.id"
          class="rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900/75"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1.5">
              <span
                class="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase"
                :class="
                  item.platform === 'ios'
                    ? 'bg-slate-800 text-white'
                    : 'bg-emerald-600 text-white'
                "
              >
                {{ item.platform }}
              </span>
              <code class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-800 dark:bg-slate-800 dark:text-cyan-300">
                {{ item.method }}
              </code>
              <span class="font-bold text-slate-900 dark:text-slate-100">
                {{ item.title }}
              </span>
            </div>

            <span
              class="rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase"
              :class="
                item.status === 'pass'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                  : item.status === 'warning'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                    : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
              "
            >
              {{ item.status === 'warning' ? 'PARITY WARN' : item.status }}
            </span>
          </div>

          <div class="mt-2 grid gap-2 text-[11px] sm:grid-cols-2">
            <div class="rounded-lg bg-slate-50 px-2.5 py-1.5 text-slate-600 dark:bg-slate-950/60 dark:text-slate-300">
              <strong>Kỳ vọng:</strong> {{ item.expectedSummary }}
            </div>
            <div class="rounded-lg bg-slate-50 px-2.5 py-1.5 text-slate-600 dark:bg-slate-950/60 dark:text-slate-300">
              <strong>Thực tế:</strong> {{ item.actualSummary }}
            </div>
          </div>
          <p
            v-if="item.parityNote"
            class="mt-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300"
          >
            ⚠️ {{ item.parityNote }}
          </p>
        </li>
      </ul>
    </div>

    <!-- Mode 2: Live Iframe Compliance -->
    <div class="space-y-3 rounded-xl border border-cyan-200 bg-cyan-50/40 p-4 dark:border-cyan-500/30 dark:bg-cyan-500/10">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 class="text-xs font-bold text-cyan-950 uppercase dark:text-cyan-200">
            Nghiệm thu Mini App thật đang nhúng qua Iframe (Live Wire Logs)
          </h4>
          <p class="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
            Tự động đối chiếu các lệnh Mini App localhost gửi lên trong tab Sandbox hiện tại ({{ props.wireLogsCount }} frames).
          </p>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button
            type="button"
            class="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200"
            @click="emit('triggerQuickLiveFault', 'token_401_refresh_fail')"
          >
            Thử Fault 401 Logout
          </button>
          <button
            type="button"
            class="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-900 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/20 dark:text-rose-200"
            @click="emit('triggerQuickLiveFault', 'rbac_denied')"
          >
            Thử Fault RBAC 403
          </button>
        </div>
      </div>

      <ul class="grid gap-2 sm:grid-cols-2">
        <li
          v-for="chk in props.liveComplianceChecks"
          :key="chk.id"
          class="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900/90"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-slate-900 dark:text-slate-100">{{ chk.title }}</span>
            <span
              class="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase"
              :class="
                chk.status === 'pass'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                  : chk.status === 'warning'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                    : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
              "
            >
              {{ chk.status }}
            </span>
          </div>
          <p class="mt-1 text-[11px] text-slate-600 dark:text-slate-300">{{ chk.detail }}</p>
        </li>
      </ul>
    </div>
  </div>
</template>

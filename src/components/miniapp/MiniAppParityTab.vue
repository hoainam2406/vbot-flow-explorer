<script setup lang="ts">
import { Check, Download, ExternalLink, FileText, PlayCircle } from 'lucide-vue-next';
import { BRIDGE_PARITY_ALERTS } from '../../data/miniAppBridgeCatalog';

const props = defineProps<{
  standaloneMode?: boolean;
  copiedSpecMd: boolean;
}>();

const emit = defineEmits<{
  copyMarkdown: [];
  downloadMarkdown: [];
  runFlow: [flowId: string];
  jumpNode: [nodeId: string];
}>();
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-amber-50/50 px-5 py-3 dark:border-slate-800 dark:bg-amber-500/10">
      <p class="text-xs text-slate-700 dark:text-slate-200">
        Tổng hợp các điểm lệch giữa Host iOS và Android ảnh hưởng trực tiếp tới logic code Mini App Web (`@vbotma/sdk`).
      </p>
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          @click="emit('copyMarkdown')"
        >
          <Check v-if="props.copiedSpecMd" class="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <FileText v-else class="h-3.5 w-3.5" />
          {{ props.copiedSpecMd ? 'Đã copy Spec MD' : 'Copy Spec Markdown' }}
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
          @click="emit('downloadMarkdown')"
        >
          <Download class="h-3.5 w-3.5" />
          Tải Spec .md
        </button>
      </div>
    </div>

    <div class="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50/40 p-5 dark:bg-[#090d16]">
      <div
        v-for="alert in BRIDGE_PARITY_ALERTS"
        :key="alert.id"
        class="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900/80"
      >
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <span
                class="rounded px-2 py-0.5 text-[10px] font-bold uppercase"
                :class="
                  alert.severity === 'high'
                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                    : 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300'
                "
              >
                {{ alert.severity === 'high' ? 'Cảnh báo cao' : 'Lưu ý' }}
              </span>
              <span class="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {{ alert.scope }}
              </span>
            </div>
            <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">
              {{ alert.title }}
            </h3>
          </div>

          <div class="flex items-center gap-2">
            <button
              v-if="alert.simulatorFlowId"
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
              @click="emit('runFlow', alert.simulatorFlowId)"
            >
              <PlayCircle class="h-3.5 w-3.5" />
              Chạy thử luồng
            </button>
            <button
              v-if="alert.relatedNodeId && !props.standaloneMode"
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              @click="emit('jumpNode', alert.relatedNodeId)"
            >
              Xem node
              <ExternalLink class="h-3 w-3" />
            </button>
          </div>
        </div>

        <div class="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
          <div class="rounded-lg border border-indigo-100 bg-indigo-50/45 p-2.5 text-xs text-slate-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-slate-300">
            <div class="text-[10px] font-bold tracking-wide text-indigo-700 uppercase dark:text-indigo-300">
              Hành vi iOS (Swift)
            </div>
            <p class="mt-1 leading-relaxed">{{ alert.iosBehavior }}</p>
          </div>
          <div class="rounded-lg border border-emerald-200 bg-emerald-50/45 p-2.5 text-xs text-slate-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-slate-300">
            <div class="text-[10px] font-bold tracking-wide text-emerald-700 uppercase dark:text-emerald-300">
              Hành vi Android (Kotlin)
            </div>
            <p class="mt-1 leading-relaxed">{{ alert.androidBehavior }}</p>
          </div>
        </div>

        <div class="mt-2.5 rounded-lg border border-cyan-200 bg-cyan-50/60 px-3 py-2 text-xs text-cyan-950 dark:border-cyan-500/30 dark:bg-cyan-500/10 dark:text-cyan-200">
          <span class="font-bold text-cyan-800 dark:text-cyan-300">Cách xử lý an toàn phía Mini App: </span>
          {{ alert.recommendationForMiniApp }}
        </div>
      </div>
    </div>
  </div>
</template>

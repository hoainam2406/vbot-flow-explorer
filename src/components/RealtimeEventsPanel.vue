<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Check, Code2, Copy, ExternalLink, Radio, Search, X } from 'lucide-vue-next';
import { useToast } from '../composables/useToast';
import { copyTextToClipboard } from '../core/downloadHelper';
import {
  computeRealtimeEventStats,
  exportRealtimeEventsMarkdown,
} from '../core/realtimeEventScanner';
import type { SourcePeekLaunchContext } from '../core/sourcePeekClient';
import { buildIdeFileUrl, loadDevWorkspaceSettings } from '../core/workspaceSettings';
import type {
  RealtimeEventEntry,
  RealtimeEventKind,
  RealtimeEventParityStatus,
  RealtimeEventsRegistryFile,
} from '../data/realtimeEventSchema';

const props = defineProps<{
  activeBranchId: string;
}>();

const emit = defineEmits<{
  openSourcePeek: [context: SourcePeekLaunchContext];
}>();

const { pushToast } = useToast();
const registry = ref<RealtimeEventsRegistryFile | null>(null);
const loading = ref(false);
const query = ref('');
const parityFilter = ref<'all' | RealtimeEventParityStatus>('all');
const kindFilter = ref<'all' | RealtimeEventKind>('all');
const selectedId = ref<string | null>(null);
const copiedMd = ref(false);
let loadSeq = 0;

const loadForBranch = async (branchId: string) => {
  const seq = ++loadSeq;
  loading.value = true;
  selectedId.value = null;
  try {
    const { loadBranchRealtimeEventsRegistry } = await import('virtual:realtime-events');
    const data = await loadBranchRealtimeEventsRegistry(branchId);
    if (seq !== loadSeq) return;
    registry.value = data;
  } catch (err) {
    if (seq !== loadSeq) return;
    registry.value = null;
    pushToast(
      err instanceof Error ? err.message : 'Không thể tải dữ liệu Realtime & Push.',
      'error',
    );
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
};

watch(
  () => props.activeBranchId,
  (branchId) => {
    void loadForBranch(branchId);
  },
  { immediate: true },
);

const entries = computed(() => registry.value?.entries ?? []);
const stats = computed(() => computeRealtimeEventStats(entries.value));

const filteredEntries = computed(() => {
  const q = query.value.trim().toLowerCase();
  return entries.value.filter((e) => {
    if (parityFilter.value !== 'all' && e.parityStatus !== parityFilter.value) return false;
    if (kindFilter.value !== 'all' && e.kind !== kindFilter.value) return false;
    if (!q) return true;
    const hay = [
      e.name,
      e.kind,
      ...(e.ios?.rawNames ?? []),
      ...(e.android?.rawNames ?? []),
      ...(e.ios?.sites.map((s) => `${s.file} ${s.snippet}`) ?? []),
      ...(e.android?.sites.map((s) => `${s.file} ${s.snippet}`) ?? []),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
});

const selectedEntry = computed<RealtimeEventEntry | null>(() => {
  if (!selectedId.value) return null;
  return entries.value.find((e) => e.id === selectedId.value) ?? null;
});

const KIND_LABELS: Record<RealtimeEventKind, string> = {
  socket_event: 'Socket Event',
  push_key: 'Push / VoIP Key',
  miniapp_event: 'Mini App Event',
};

const KIND_CLS: Record<RealtimeEventKind, string> = {
  socket_event:
    'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-200',
  push_key:
    'border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-200',
  miniapp_event:
    'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200',
};

const PARITY_META: Record<RealtimeEventParityStatus, { label: string; cls: string }> = {
  both: {
    label: 'Cả 2',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200',
  },
  ios_only: {
    label: 'Chỉ iOS',
    cls: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200',
  },
  android_only: {
    label: 'Chỉ Android',
    cls: 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200',
  },
};

const copyMd = async () => {
  if (!registry.value) return;
  const ok = await copyTextToClipboard(
    exportRealtimeEventsMarkdown(registry.value, filteredEntries.value),
  );
  if (ok) {
    copiedMd.value = true;
    pushToast('Đã copy báo cáo Parity Realtime & Push (.md)', 'success');
    setTimeout(() => {
      copiedMd.value = false;
    }, 1500);
  }
};

const openSource = (plat: 'ios' | 'android', file: string, line: number, symbol?: string) => {
  emit('openSourcePeek', {
    title: `${file.split('/').pop() ?? file}:${line}`,
    ...(plat === 'ios' ? { iosRef: file, iosLine: line } : { androidRef: file, androidLine: line }),
    ...(symbol ? { symbolQuery: symbol } : {}),
  });
};

const openInIde = (file: string, line: number) => {
  const url = buildIdeFileUrl(file, loadDevWorkspaceSettings(), line);
  if (!url) {
    pushToast('Chưa cấu hình đường dẫn repo local trong Cài đặt Dev.', 'info');
    return;
  }
  window.open(url, '_self');
};
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col overflow-hidden text-xs">
    <div v-if="loading" class="p-10 text-center text-slate-500">Đang tải snapshot Realtime &amp; Push...</div>
    <div v-else-if="!registry" class="p-10 text-center text-slate-500">
      Chưa có snapshot <code>realtime-events.json</code> cho nhánh <code>{{ props.activeBranchId }}</code>. Chạy
      <code>pnpm run sync:realtime-events --branch {{ props.activeBranchId }} --write</code>.
    </div>
    <template v-else>
      <div class="shrink-0 space-y-3 border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900/90">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <Radio class="h-4 w-4 text-violet-600 dark:text-cyan-400" />
            <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">
              Realtime &amp; Push Parity ({{ stats.total }} mục)
            </h3>
            <span class="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {{ registry.branchId }} · {{ registry.scanMeta.mode }}
            </span>
            <span v-if="registry.scanMeta.iosCommit" class="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-white">
              iOS {{ registry.scanMeta.iosCommit.slice(0, 7) }}
            </span>
            <span v-if="registry.scanMeta.androidCommit" class="rounded bg-emerald-600 px-1.5 py-0.5 font-mono text-[10px] text-white">
              Android {{ registry.scanMeta.androidCommit.slice(0, 7) }}
            </span>
          </div>
          <button
            type="button"
            data-testid="realtime-export-md"
            class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            @click="copyMd"
          >
            <Check v-if="copiedMd" class="h-3.5 w-3.5 text-emerald-500" />
            <Copy v-else class="h-3.5 w-3.5" />
            Copy Markdown (.md)
          </button>
        </div>

        <div class="grid grid-cols-2 gap-2 md:grid-cols-4">
          <button
            type="button"
            data-testid="rt-kpi-all"
            class="rounded-xl border border-slate-200 bg-slate-50/70 p-2 text-left dark:border-slate-700 dark:bg-slate-800/50"
            :class="parityFilter === 'all' ? 'ring-2 ring-indigo-500' : ''"
            @click="parityFilter = 'all'"
          >
            <div class="text-base font-extrabold text-slate-900 dark:text-slate-100">{{ stats.total }}</div>
            <div class="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Tổng sự kiện / key</div>
          </button>
          <button
            type="button"
            data-testid="rt-kpi-both"
            class="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2 text-left dark:border-emerald-500/35 dark:bg-emerald-500/10"
            :class="parityFilter === 'both' ? 'ring-2 ring-emerald-500' : ''"
            @click="parityFilter = parityFilter === 'both' ? 'all' : 'both'"
          >
            <div class="text-base font-extrabold text-emerald-800 dark:text-emerald-200">{{ stats.both }}</div>
            <div class="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Cả 2 nền tảng (Both)</div>
          </button>
          <button
            type="button"
            data-testid="rt-kpi-ios_only"
            class="rounded-xl border border-amber-200 bg-amber-50/60 p-2 text-left dark:border-amber-500/35 dark:bg-amber-500/10"
            :class="parityFilter === 'ios_only' ? 'ring-2 ring-amber-500' : ''"
            @click="parityFilter = parityFilter === 'ios_only' ? 'all' : 'ios_only'"
          >
            <div class="text-base font-extrabold text-amber-800 dark:text-amber-200">{{ stats.iosOnly }}</div>
            <div class="text-[11px] font-semibold text-amber-700 dark:text-amber-300">Chỉ iOS</div>
          </button>
          <button
            type="button"
            data-testid="rt-kpi-android_only"
            class="rounded-xl border border-sky-200 bg-sky-50/60 p-2 text-left dark:border-sky-500/35 dark:bg-sky-500/10"
            :class="parityFilter === 'android_only' ? 'ring-2 ring-sky-500' : ''"
            @click="parityFilter = parityFilter === 'android_only' ? 'all' : 'android_only'"
          >
            <div class="text-base font-extrabold text-sky-800 dark:text-sky-200">{{ stats.androidOnly }}</div>
            <div class="text-[11px] font-semibold text-sky-700 dark:text-sky-300">Chỉ Android</div>
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <div class="relative min-w-52 flex-1">
            <Search class="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              v-model="query"
              type="text"
              placeholder="Tìm tên event, payload key, file..."
              class="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs focus:border-indigo-400 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="k in (['all', 'socket_event', 'push_key', 'miniapp_event'] as const)"
              :key="k"
              type="button"
              :data-testid="`rt-kind-${k}`"
              class="rounded-full border px-2.5 py-1 text-[11px] font-semibold transition"
              :class="
                kindFilter === k
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              "
              @click="kindFilter = k"
            >
              {{ k === 'all' ? `Tất cả (${stats.total})` : `${KIND_LABELS[k]} (${stats.byKind[k]})` }}
            </button>
          </div>
        </div>
      </div>

      <div class="flex min-h-0 flex-1 overflow-hidden">
        <div class="min-h-0 overflow-y-auto p-3" :class="selectedEntry ? 'w-[42%] shrink-0' : 'flex-1'">
          <p v-if="filteredEntries.length === 0" class="py-10 text-center text-slate-500">
            Không có sự kiện / key nào khớp bộ lọc.
          </p>
          <ul v-else class="space-y-1.5">
            <li
              v-for="item in filteredEntries"
              :key="item.id"
              data-testid="rt-row"
              class="cursor-pointer rounded-xl border px-3 py-2.5 transition"
              :class="
                selectedId === item.id
                  ? 'border-indigo-500 bg-indigo-50/70 dark:border-cyan-400 dark:bg-cyan-500/10'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70'
              "
              @click="selectedId = item.id"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span class="rounded border px-1.5 py-0.5 text-[10px] font-semibold" :class="KIND_CLS[item.kind]">
                    {{ KIND_LABELS[item.kind] }}
                  </span>
                  <code class="font-mono font-bold text-slate-900 dark:text-slate-100">{{ item.name }}</code>
                  <span class="rounded border px-1.5 py-0.5 text-[10px] font-semibold" :class="PARITY_META[item.parityStatus].cls">
                    {{ PARITY_META[item.parityStatus].label }}
                  </span>
                  <span
                    v-if="item.caseMismatch"
                    data-testid="rt-case-mismatch-badge"
                    class="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800 dark:bg-rose-500/20 dark:text-rose-200"
                  >
                    Lệch hoa/thường
                  </span>
                </div>
                <div class="flex items-center gap-1 font-mono text-[10px]">
                  <span v-if="item.ios" class="rounded bg-slate-800 px-1.5 py-0.5 text-white">iOS: {{ item.ios.count }}</span>
                  <span v-if="item.android" class="rounded bg-emerald-600 px-1.5 py-0.5 text-white">AND: {{ item.android.count }}</span>
                </div>
              </div>
            </li>
          </ul>
        </div>

        <aside
          v-if="selectedEntry"
          class="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto border-l border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div class="flex items-start justify-between gap-2">
            <div>
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="rounded border px-1.5 py-0.5 text-[10px] font-semibold" :class="KIND_CLS[selectedEntry.kind]">
                  {{ KIND_LABELS[selectedEntry.kind] }}
                </span>
                <span class="rounded border px-1.5 py-0.5 text-[10px] font-semibold" :class="PARITY_META[selectedEntry.parityStatus].cls">
                  {{ PARITY_META[selectedEntry.parityStatus].label }}
                </span>
              </div>
              <code class="mt-1.5 block font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                {{ selectedEntry.name }}
              </code>
            </div>
            <button
              type="button"
              class="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              @click="selectedId = null"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <div class="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <div
              v-for="plat in (['ios', 'android'] as const)"
              :key="plat"
              class="space-y-2 rounded-xl border border-slate-200 bg-slate-50/40 p-3 dark:border-slate-800 dark:bg-slate-950/40"
            >
              <div class="flex items-center justify-between gap-2">
                <span
                  class="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white"
                  :class="plat === 'ios' ? 'bg-slate-800' : 'bg-emerald-600'"
                >
                  {{ plat === 'ios' ? 'VBot-iOS' : 'VBot-Android' }}
                </span>
                <span v-if="selectedEntry[plat]" class="font-mono text-[10px] text-slate-600 dark:text-slate-300">
                  {{ selectedEntry[plat]!.rawNames.join(', ') }} ({{ selectedEntry[plat]!.count }})
                </span>
                <span v-else class="text-[10px] text-slate-400">Không có</span>
              </div>

              <div v-if="selectedEntry[plat]" class="space-y-1.5">
                <div
                  v-for="(site, idx) in selectedEntry[plat]!.sites"
                  :key="`${site.file}:${site.line}`"
                  class="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div class="min-w-0 flex-1">
                    <div class="break-all font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                      {{ site.file }}:{{ site.line }}
                    </div>
                    <pre class="mt-0.5 whitespace-pre-wrap break-all font-mono text-[10px] text-slate-500 dark:text-slate-400">{{ site.snippet }}</pre>
                  </div>
                  <div class="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      :data-testid="`rt-peek-${plat}-${idx}`"
                      class="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-cyan-600 dark:hover:bg-slate-800"
                      title="Soi code đúng dòng"
                      @click="openSource(plat, site.file, site.line, selectedEntry!.name)"
                    >
                      <Code2 class="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      class="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800"
                      title="Mở trong IDE"
                      @click="openInIde(site.file, site.line)"
                    >
                      <ExternalLink class="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </template>
  </div>
</template>

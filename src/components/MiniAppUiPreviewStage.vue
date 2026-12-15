<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  Moon,
  RefreshCw,
  RotateCcw,
  Sun,
} from 'lucide-vue-next';
import { resolveMediaUrl } from '../core/mediaUrl';
import {
  isAllowedBridgeOrigin,
  isSandboxToHostMessage,
  MA_UI_BRIDGE_CHANNEL,
  type HostToSandboxMessage,
  type SandboxThemeMode,
} from '../core/miniAppUiBridgeProtocol';
import type { MiniAppUiComponentEntry } from '../data/miniAppUiSchema';

export interface MiniAppUiEventLogEntry {
  id: number;
  timestamp: string;
  source: string;
  eventName: string;
  detailText: string;
}

const props = defineProps<{
  componentEntry: MiniAppUiComponentEntry;
  currentProps: Record<string, unknown>;
  sdkVersion: string;
}>();

const emit = defineEmits<{
  resetProps: [];
  syncStateFromSandbox: [componentId: string, propsPatch: Record<string, unknown>];
  eventReceived: [entry: MiniAppUiEventLogEntry];
}>();

const DEVICE_SCREEN_WIDTH = 390;
const DEVICE_SCREEN_HEIGHT = 844;
const DEVICE_BEZEL = 10;
const DEVICE_OUTER_WIDTH = DEVICE_SCREEN_WIDTH + DEVICE_BEZEL * 2;
const DEVICE_OUTER_HEIGHT = DEVICE_SCREEN_HEIGHT + DEVICE_BEZEL * 2;
const STAGE_PADDING = 28;

const previewTheme = ref<SandboxThemeMode>('light');
const iframeRef = ref<HTMLIFrameElement | null>(null);
const stageCanvasRef = ref<HTMLDivElement | null>(null);
const stageSize = ref({ width: 0, height: 0 });
const iframeKey = ref(0);
const iframeReady = ref(false);
const pendingQueue: HostToSandboxMessage[] = [];

let eventCounter = 0;
let stageObserver: ResizeObserver | null = null;

const syncStageSize = () => {
  const el = stageCanvasRef.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    stageSize.value = { width: rect.width, height: rect.height };
  }
};

const deviceScale = computed(() => {
  const { width, height } = stageSize.value;
  if (width <= 0 || height <= 0) return 1;
  return Math.max(
    0.45,
    Math.min(
      1,
      (width - STAGE_PADDING) / DEVICE_OUTER_WIDTH,
      (height - STAGE_PADDING) / DEVICE_OUTER_HEIGHT,
    ),
  );
});

const scalePercent = computed(() => Math.round(deviceScale.value * 100));

const slotStyle = computed(() => ({
  width: `${Math.round(DEVICE_OUTER_WIDTH * deviceScale.value)}px`,
  height: `${Math.round(DEVICE_OUTER_HEIGHT * deviceScale.value)}px`,
}));

const chassisStyle = computed(() => ({
  width: `${DEVICE_OUTER_WIDTH}px`,
  height: `${DEVICE_OUTER_HEIGHT}px`,
  transform: `scale(${deviceScale.value})`,
  transformOrigin: 'top left',
}));

const sandboxSrc = computed(() => {
  const base = resolveMediaUrl('internal-ma-ui-sandbox/index.html');
  const ver = encodeURIComponent(props.sdkVersion || '1.0.0');
  return `${base}?v=${ver}`;
});

const postToSandbox = (msg: HostToSandboxMessage) => {
  if (!iframeReady.value || !iframeRef.value?.contentWindow) {
    pendingQueue.push(msg);
    return;
  }
  const targetOrigin =
    typeof window !== 'undefined' && window.location.origin !== 'null'
      ? window.location.origin
      : '*';
  iframeRef.value.contentWindow.postMessage(msg, targetOrigin);
};

const sendSelectComponent = () => {
  postToSandbox({
    channel: MA_UI_BRIDGE_CHANNEL,
    type: 'MA_UI_SELECT',
    componentId: props.componentEntry.id,
    props: JSON.parse(JSON.stringify(props.currentProps)) as Record<string, unknown>,
    theme: previewTheme.value,
    stageLayout: props.componentEntry.stageLayout,
  });
};

const flushPendingQueue = () => {
  while (pendingQueue.length > 0) {
    const next = pendingQueue.shift();
    if (next) postToSandbox(next);
  }
};

const onWindowMessage = (event: MessageEvent) => {
  if (typeof window === 'undefined') return;
  if (!isAllowedBridgeOrigin(event.origin, window.location.origin)) return;
  if (!isSandboxToHostMessage(event.data)) return;

  const msg = event.data;
  if (msg.type === 'MA_UI_READY') {
    iframeReady.value = true;
    sendSelectComponent();
    flushPendingQueue();
    return;
  }
  if (msg.type === 'MA_UI_EVENT') {
    eventCounter += 1;
    emit('eventReceived', {
      id: eventCounter,
      timestamp: msg.timestamp,
      source: msg.source,
      eventName: msg.eventName,
      detailText: msg.detail !== undefined ? JSON.stringify(msg.detail) : '',
    });
    return;
  }
  if (msg.type === 'MA_UI_STATE_SYNC') {
    emit('syncStateFromSandbox', msg.componentId, msg.propsPatch);
  }
};

watch(
  () => props.componentEntry.id,
  () => {
    sendSelectComponent();
  },
);

watch(
  () => props.currentProps,
  (nextProps) => {
    postToSandbox({
      channel: MA_UI_BRIDGE_CHANNEL,
      type: 'MA_UI_UPDATE_PROPS',
      props: JSON.parse(JSON.stringify(nextProps)) as Record<string, unknown>,
    });
  },
  { deep: true },
);

watch(previewTheme, (nextTheme) => {
  postToSandbox({
    channel: MA_UI_BRIDGE_CHANNEL,
    type: 'MA_UI_SET_THEME',
    theme: nextTheme,
  });
});

const reloadSandbox = () => {
  iframeReady.value = false;
  pendingQueue.length = 0;
  iframeKey.value += 1;
};

onMounted(() => {
  window.addEventListener('message', onWindowMessage);
  syncStageSize();
  if (typeof ResizeObserver !== 'undefined' && stageCanvasRef.value) {
    stageObserver = new ResizeObserver(() => {
      syncStageSize();
    });
    stageObserver.observe(stageCanvasRef.value);
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('message', onWindowMessage);
  stageObserver?.disconnect();
  stageObserver = null;
});
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-100/60 dark:bg-[#070b14]">
    <!-- Preview Toolbar -->
    <div class="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900/90">
      <div class="flex items-center gap-1.5">
        <span
          class="h-2 w-2 rounded-full"
          :class="iframeReady ? 'bg-emerald-500' : 'bg-amber-400 animate-pulse'"
        />
        <span class="text-xs font-semibold text-slate-700 dark:text-slate-200">
          Live Svelte 5 Preview
        </span>
        <span class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
          390×844 · {{ scalePercent }}%
        </span>
      </div>

      <div class="flex items-center gap-1.5">
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          @click="previewTheme = previewTheme === 'light' ? 'dark' : 'light'"
        >
          <Sun v-if="previewTheme === 'light'" class="h-3.5 w-3.5 text-amber-500" />
          <Moon v-else class="h-3.5 w-3.5 text-indigo-400" />
          {{ previewTheme === 'light' ? 'Light' : 'Dark' }}
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          title="Reset props mặc định"
          @click="emit('resetProps')"
        >
          <RotateCcw class="h-3 w-3" />
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          title="Tải lại iframe sandbox"
          @click="reloadSandbox"
        >
          <RefreshCw class="h-3 w-3" />
        </button>
      </div>
    </div>

    <!-- Stage Canvas (Exact 390×844 iPhone 19.5:9 Simulator Scaled to Fit) -->
    <div
      ref="stageCanvasRef"
      class="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[radial-gradient(rgba(148,163,184,0.22)_1px,transparent_1px)] [background-size:18px_18px] p-3.5 dark:bg-[radial-gradient(rgba(148,163,184,0.12)_1px,transparent_1px)]"
    >
      <div class="relative shrink-0" :style="slotStyle">
        <div class="relative" :style="chassisStyle">
          <!-- Side Hardware Buttons -->
          <div class="pointer-events-none absolute top-[128px] -left-[3px] h-8 w-[3px] rounded-l-sm bg-slate-600/80" />
          <div class="pointer-events-none absolute top-[184px] -left-[3px] h-12 w-[3px] rounded-l-sm bg-slate-600/80" />
          <div class="pointer-events-none absolute top-[248px] -left-[3px] h-12 w-[3px] rounded-l-sm bg-slate-600/80" />
          <div class="pointer-events-none absolute top-[206px] -right-[3px] h-20 w-[3px] rounded-r-sm bg-slate-600/80" />

          <!-- Chassis Frame (410×864 outer, 390×844 inner screen) -->
          <div class="h-full w-full rounded-[52px] border-[10px] border-slate-900 bg-slate-950 shadow-[0_28px_64px_-16px_rgba(0,0,0,0.68)] ring-1 ring-slate-600/60 dark:border-slate-800 dark:ring-slate-500/40">
            <!-- Inner Screen (Exact 390×844) -->
            <div
              class="flex h-full w-full flex-col overflow-hidden rounded-[42px] transition-colors"
              :class="previewTheme === 'dark' ? 'bg-[#09090b] text-white' : 'bg-white text-slate-950'"
            >
              <!-- iOS Status Bar + Dynamic Island -->
              <div class="relative flex shrink-0 select-none items-center justify-between px-6 pt-3 pb-2">
                <span class="text-[13px] font-semibold tracking-tight">9:41</span>
                <div
                  class="pointer-events-none absolute top-2.5 left-1/2 flex h-[26px] w-[112px] -translate-x-1/2 items-center justify-end rounded-full bg-black pr-3 shadow-inner ring-1 ring-white/5"
                >
                  <span class="h-3 w-3 rounded-full bg-slate-900 ring-1 ring-indigo-400/25" />
                </div>
                <div class="flex items-center gap-1.5">
                  <!-- Signal Bars -->
                  <svg class="h-3 w-3.5" viewBox="0 0 16 12" fill="currentColor" aria-hidden="true">
                    <rect x="0.5" y="8" width="2.5" height="3.5" rx="0.75" />
                    <rect x="4.5" y="6" width="2.5" height="5.5" rx="0.75" />
                    <rect x="8.5" y="3.5" width="2.5" height="8" rx="0.75" />
                    <rect x="12.5" y="1" width="2.5" height="10.5" rx="0.75" />
                  </svg>
                  <!-- Wi-Fi -->
                  <svg class="h-3 w-3.5" viewBox="0 0 16 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
                    <path d="M1.5 4.2a9.8 9.8 0 0 1 13 0" />
                    <path d="M4.2 7a6 6 0 0 1 7.6 0" />
                    <circle cx="8" cy="10.2" r="1" fill="currentColor" stroke="none" />
                  </svg>
                  <!-- Battery -->
                  <svg class="h-3 w-5" viewBox="0 0 24 12" fill="none" aria-hidden="true">
                    <rect x="0.75" y="1.25" width="19.5" height="9.5" rx="2.5" stroke="currentColor" stroke-opacity="0.45" stroke-width="1.2" />
                    <rect x="2.5" y="3" width="16" height="6" rx="1.2" fill="currentColor" />
                    <path d="M21.5 4.2v3.6a1.4 1.4 0 0 0 0-3.6Z" fill="currentColor" fill-opacity="0.5" />
                  </svg>
                </div>
              </div>

              <!-- Persistent Live Iframe (Native 390px iOS WebView) -->
              <div class="min-h-0 flex-1 w-full">
                <iframe
                  :key="iframeKey"
                  ref="iframeRef"
                  :src="sandboxSrc"
                  title="Live Preview @vbotma/ui"
                  class="h-full w-full border-0"
                />
              </div>

              <!-- iOS Home Indicator -->
              <div class="flex shrink-0 items-center justify-center py-2">
                <span
                  class="h-[5px] w-36 rounded-full"
                  :class="previewTheme === 'dark' ? 'bg-white/75' : 'bg-slate-900/75'"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

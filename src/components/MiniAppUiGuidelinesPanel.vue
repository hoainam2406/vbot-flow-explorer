<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Layers,
  LayoutTemplate,
  Palette,
  Ruler,
  ShieldAlert,
  Sparkles,
  Type,
  XCircle,
} from 'lucide-vue-next';
import { useToast } from '../composables/useToast';
import { copyTextToClipboard, downloadTextFile } from '../core/downloadHelper';
import {
  ELEVATION_TOKENS,
  exportMiniAppAiUiRules,
  exportMiniAppUiGuidelinesMarkdown,
  ICON_SIZE_TOKENS,
  PADDING_TOKENS,
  RADIUS_TOKENS,
  SCREEN_LAYOUT_PATTERNS,
  SEMANTIC_COLOR_TOKENS,
  SPACING_TOKENS,
  STATE_MATRIX_RULES,
  TYPOGRAPHY_TOKENS,
  UI_GUIDELINES_META,
  UI_REVIEW_CHECKLIST,
  WEBVIEW_DO_DONT_RULES,
  Z_INDEX_LAYERS,
} from '../data/miniAppUiGuidelines';

const { pushToast } = useToast();

const activePatternId = ref(SCREEN_LAYOUT_PATTERNS[0]!.id);
const activePattern = computed(
  () => SCREEN_LAYOUT_PATTERNS.find((p) => p.id === activePatternId.value) ?? SCREEN_LAYOUT_PATTERNS[0]!,
);

const checkedItems = ref<Record<number, boolean>>({});
const copiedKey = ref<string | null>(null);
let copyTimer: ReturnType<typeof setTimeout> | null = null;

const checkedCount = computed(() => Object.values(checkedItems.value).filter(Boolean).length);

const copyText = async (key: string, text: string, label: string) => {
  const ok = await copyTextToClipboard(text);
  if (!ok) {
    pushToast('Không thể sao chép', 'error');
    return;
  }
  copiedKey.value = key;
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copiedKey.value = null;
  }, 1600);
  pushToast(`Đã copy ${label}`, 'success');
};

const downloadGuidelines = () => {
  downloadTextFile(
    exportMiniAppUiGuidelinesMarkdown(),
    'MINIAPP-UI-GUIDELINES.md',
    'text/markdown;charset=utf-8',
  );
  pushToast('Đã tải MINIAPP-UI-GUIDELINES.md', 'success');
};

const radiusPxStyle = (pxHint?: number) => {
  if (!pxHint) return '8px';
  return pxHint >= 9999 ? '9999px' : `${pxHint}px`;
};

const elevationPreviewCls = (level: number) => {
  if (level === 0) return 'border border-slate-200 shadow-none dark:border-slate-700';
  if (level === 1) return 'border border-slate-200/80 shadow-xs dark:border-slate-700';
  if (level === 2) return 'border border-slate-200 shadow-md dark:border-slate-700';
  return 'border border-slate-300 shadow-lg ring-4 ring-black/20 dark:border-slate-600 dark:ring-black/40';
};
</script>

<template>
  <div class="min-h-0 flex-1 overflow-y-auto bg-slate-50/50 p-4 sm:p-5 dark:bg-[#090d16]">
    <div class="w-full space-y-5">
      <!-- Hero / Export Header -->
      <div class="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900/85">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <h2 class="text-base font-bold text-slate-900 dark:text-slate-100">
              Quy chuẩn Giao diện Mini App (@vbotma/ui v{{ UI_GUIDELINES_META.uiKitVersion }})
            </h2>
            <span class="rounded-full bg-cyan-100 px-2 py-0.5 font-mono text-[10.5px] font-bold text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300">
              Lưới {{ UI_GUIDELINES_META.gridUnitPx }}px · Base radius {{ UI_GUIDELINES_META.baseRadiusPx }}px
            </span>
          </div>
          <p class="text-xs text-slate-600 dark:text-slate-300">
            Nguồn chuẩn duy nhất về Padding, Khoảng cách, Bo góc, Shadow, Typography, Màu Semantic, z-index, 5 trạng thái màn hình và lưu ý WebView iOS/Android.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800 transition hover:bg-violet-100 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-500/25 dark:hover:text-violet-100"
            @click="copyText('ai-rules', exportMiniAppAiUiRules(), 'AI UI Rules')"
          >
            <Check v-if="copiedKey === 'ai-rules'" class="h-3.5 w-3.5 text-emerald-600" />
            <Sparkles v-else class="h-3.5 w-3.5" />
            Copy AI UI Rules
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
            @click="copyText('md', exportMiniAppUiGuidelinesMarkdown(), 'Guidelines Markdown')"
          >
            <Check v-if="copiedKey === 'md'" class="h-3.5 w-3.5 text-emerald-600" />
            <Copy v-else class="h-3.5 w-3.5" />
            Copy MD
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-cyan-500"
            @click="downloadGuidelines"
          >
            <Download class="h-3.5 w-3.5" />
            Tải MINIAPP-UI-GUIDELINES.md
          </button>
        </div>
      </div>

      <!-- Visual Box Model + Padding & Spacing -->
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80">
          <div class="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
            <Ruler class="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            Padding (Đệm trong)
          </div>
          <div class="space-y-1.5">
            <div
              v-for="row in PADDING_TOKENS"
              :key="row.id"
              class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50"
            >
              <div class="min-w-0">
                <div class="font-semibold text-slate-800 dark:text-slate-100">{{ row.label }}</div>
                <div class="text-[11px] text-slate-500 dark:text-slate-400">{{ row.usage }}</div>
              </div>
              <div class="flex shrink-0 items-center gap-1.5">
                <span class="font-mono text-[10.5px] font-bold text-slate-700 dark:text-slate-300">{{ row.value }}</span>
                <button
                  type="button"
                  class="rounded border border-cyan-200 bg-cyan-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-800 transition hover:bg-cyan-100 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25 dark:hover:text-cyan-100"
                  @click="copyText(row.id, row.twClass, row.twClass)"
                >
                  {{ copiedKey === row.id ? 'Đã copy' : row.twClass }}
                </button>
              </div>
            </div>
          </div>
        </section>

        <section class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80">
          <div class="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
            <LayoutTemplate class="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Khoảng cách giữa các phần (Spacing)
          </div>
          <!-- Mini visual spacing blueprint -->
          <div class="rounded-xl border border-dashed border-cyan-300 bg-cyan-50/35 px-4 py-3 dark:border-cyan-500/40 dark:bg-cyan-500/5">
            <div class="mb-2 flex items-center justify-between px-1 text-[10px] font-semibold text-cyan-800 dark:text-cyan-300">
              <span>Lề ngang trang: px-4 (16px)</span>
              <span>Section gap: space-y-4 (16px)</span>
            </div>
            <div class="space-y-4">
              <div class="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                <div class="text-[10.5px] font-bold text-slate-700 dark:text-slate-200">Section 1 · Card (p-4, gap-2.5)</div>
              </div>
              <div class="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                <div class="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200">
                  <span class="h-2.5 w-2.5 rounded-full bg-cyan-500" />
                  <span>Icon ↔ Chữ: gap-2 (8px)</span>
                </div>
              </div>
            </div>
          </div>
          <div class="space-y-1.5">
            <div
              v-for="row in SPACING_TOKENS"
              :key="row.id"
              class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50"
            >
              <div class="min-w-0">
                <div class="font-semibold text-slate-800 dark:text-slate-100">{{ row.label }}</div>
                <div class="text-[11px] text-slate-500 dark:text-slate-400">{{ row.usage }}</div>
              </div>
              <div class="flex shrink-0 items-center gap-1.5">
                <span class="font-mono text-[10.5px] font-bold text-slate-700 dark:text-slate-300">{{ row.value }}</span>
                <button
                  type="button"
                  class="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-800 transition hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25 dark:hover:text-indigo-100"
                  @click="copyText(row.id, row.twClass, row.twClass)"
                >
                  {{ copiedKey === row.id ? 'Đã copy' : row.twClass }}
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>

      <!-- Border Radius & Elevation / Shadow -->
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80">
          <div class="text-sm font-bold text-slate-900 dark:text-slate-100">Bo góc (Border Radius)</div>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              v-for="r in RADIUS_TOKENS"
              :key="r.id"
              type="button"
              class="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-left transition hover:border-cyan-400 dark:border-slate-700 dark:bg-slate-800/50"
              :class="r.id === 'rad-full' ? 'sm:col-span-2' : ''"
              @click="copyText(r.id, r.twClass, r.twClass)"
            >
              <div
                class="mt-0.5 h-10 w-10 shrink-0 border-2 border-cyan-500 bg-cyan-500/15"
                :style="{ borderRadius: radiusPxStyle(r.pxHint) }"
              />
              <div class="min-w-0 flex-1 space-y-0.5">
                <div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[11px] font-bold text-slate-900 dark:text-cyan-300">
                  <span>{{ copiedKey === r.id ? 'Đã copy' : r.twClass }}</span>
                  <span class="text-slate-500 dark:text-slate-400">· {{ r.value }}</span>
                </div>
                <div class="text-[10.5px] font-semibold text-slate-700 dark:text-slate-200">
                  {{ r.label }}
                </div>
                <p class="text-[11px] leading-relaxed break-words text-slate-500 dark:text-slate-400">
                  {{ r.usage }}
                </p>
              </div>
            </button>
          </div>
        </section>

        <section class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80">
          <div class="text-sm font-bold text-slate-900 dark:text-slate-100">Đổ bóng & Độ nổi (Shadow / Elevation)</div>
          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div
              v-for="el in ELEVATION_TOKENS"
              :key="el.level"
              class="space-y-1 rounded-xl bg-white p-3 text-xs dark:bg-slate-800"
              :class="elevationPreviewCls(el.level)"
            >
              <div class="flex items-center justify-between">
                <span class="font-bold text-slate-900 dark:text-slate-100">L{{ el.level }} · {{ el.name }}</span>
                <button
                  type="button"
                  class="font-mono text-[10px] font-semibold text-cyan-700 dark:text-cyan-300"
                  @click="copyText(`el-${el.level}`, el.twClass, el.twClass)"
                >
                  {{ copiedKey === `el-${el.level}` ? 'OK' : 'Copy' }}
                </button>
              </div>
              <code class="block font-mono text-[10px] text-slate-600 dark:text-slate-300">{{ el.twClass }}</code>
              <p class="text-[10.5px] text-slate-500 dark:text-slate-400">{{ el.usage }}</p>
            </div>
          </div>
        </section>
      </div>

      <!-- Typography & Semantic Colors -->
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80">
          <div class="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
            <Type class="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            Typography (Thang iOS từ vb-ma-ui)
          </div>
          <div class="space-y-2">
            <div
              v-for="ty in TYPOGRAPHY_TOKENS"
              :key="ty.id"
              class="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/50"
            >
              <div class="flex items-center justify-between text-[10.5px] text-slate-500 dark:text-slate-400">
                <span class="font-semibold text-slate-700 dark:text-slate-200">{{ ty.name }} · {{ ty.sizeLineHeight }}</span>
                <code class="font-mono text-cyan-700 dark:text-cyan-300">{{ ty.twClass }}</code>
              </div>
              <div class="mt-1 text-slate-900 dark:text-slate-100" :class="ty.twClass">{{ ty.sample }}</div>
            </div>
          </div>
        </section>

        <section class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80">
          <div class="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
            <Palette class="h-4 w-4 text-violet-600 dark:text-violet-400" />
            Màu Semantic (Sáng / Tối)
          </div>
          <div class="max-h-72 space-y-1.5 overflow-y-auto pr-1">
            <div
              v-for="c in SEMANTIC_COLOR_TOKENS"
              :key="c.cssVar"
              class="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-1.5 text-[11px] dark:border-slate-800 dark:bg-slate-800/50"
            >
              <div class="flex min-w-0 items-center gap-2">
                <span class="flex shrink-0 overflow-hidden rounded border border-slate-300 dark:border-slate-600">
                  <span class="h-5 w-5" :style="{ backgroundColor: c.lightValue }" title="Light" />
                  <span class="h-5 w-5" :style="{ backgroundColor: c.darkValue }" title="Dark" />
                </span>
                <div class="min-w-0">
                  <code class="block font-mono font-bold text-slate-900 dark:text-cyan-300">{{ c.twClass }}</code>
                  <span class="block text-[10.5px] leading-relaxed break-words text-slate-500 dark:text-slate-400">{{ c.usage }}</span>
                </div>
              </div>
              <button
                type="button"
                class="shrink-0 font-mono text-[10px] text-slate-500 hover:text-cyan-600"
                @click="copyText(c.cssVar, c.twClass, c.twClass)"
              >
                {{ copiedKey === c.cssVar ? 'OK' : 'Copy' }}
              </button>
            </div>
          </div>
        </section>
      </div>

      <!-- Icon Sizes, Z-Index & 5-State Matrix -->
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section class="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80">
          <div class="text-sm font-bold text-slate-900 dark:text-slate-100">Kích thước Icon</div>
          <div
            v-for="ic in ICON_SIZE_TOKENS"
            :key="ic.id"
            class="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-2 text-xs dark:bg-slate-800/60"
          >
            <span class="font-semibold text-slate-800 dark:text-slate-100">{{ ic.label }} ({{ ic.value }})</span>
            <code class="font-mono text-[10.5px] text-cyan-700 dark:text-cyan-300">{{ ic.twClass }}</code>
          </div>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">
            Ưu tiên thống nhất 1 bộ icon chính trong cùng màn hình, không trộn Lucide & Solar cạnh nhau.
          </p>
        </section>

        <section class="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80">
          <div class="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
            <Layers class="h-4 w-4 text-amber-500" />
            Thang z-index
          </div>
          <div
            v-for="z in Z_INDEX_LAYERS"
            :key="z.zClass"
            class="flex items-start gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs dark:bg-slate-800/60"
          >
            <code class="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
              {{ z.zClass }}
            </code>
            <div class="min-w-0">
              <div class="font-semibold text-slate-800 dark:text-slate-100">{{ z.role }}</div>
              <div class="text-[10.5px] text-slate-500 dark:text-slate-400">{{ z.examples }}</div>
            </div>
          </div>
        </section>

        <section class="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80">
          <div class="text-sm font-bold text-slate-900 dark:text-slate-100">5 Trạng thái màn hình</div>
          <div
            v-for="st in STATE_MATRIX_RULES"
            :key="st.id"
            class="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] dark:bg-slate-800/60"
          >
            <div class="font-bold text-slate-900 dark:text-cyan-300">{{ st.state }}</div>
            <div class="text-slate-600 dark:text-slate-300">{{ st.rule }}</div>
          </div>
        </section>
      </div>

      <!-- 4 Screen Layout Patterns -->
      <section class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="text-sm font-bold text-slate-900 dark:text-slate-100">
            4 Mẫu bố cục màn hình chuẩn (Copy 1-click)
          </div>
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
            @click="copyText(`pat-${activePattern.id}`, activePattern.code, activePattern.title)"
          >
            <Check v-if="copiedKey === `pat-${activePattern.id}`" class="h-3.5 w-3.5 text-emerald-600" />
            <Copy v-else class="h-3.5 w-3.5" />
            Copy code mẫu
          </button>
        </div>

        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="pat in SCREEN_LAYOUT_PATTERNS"
            :key="pat.id"
            type="button"
            class="rounded-lg px-2.5 py-1.5 text-xs font-semibold transition"
            :class="
              activePatternId === pat.id
                ? 'bg-cyan-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
            "
            @click="activePatternId = pat.id"
          >
            {{ pat.title }}
          </button>
        </div>

        <p class="text-xs text-slate-600 dark:text-slate-300">
          {{ activePattern.summary }} — <span class="font-mono text-[11px] text-cyan-700 dark:text-cyan-300">{{ activePattern.usedBy }}</span>
        </p>
        <pre class="overflow-x-auto rounded-xl bg-[#0b1120] p-3.5 font-mono text-xs leading-relaxed text-cyan-100"><code>{{ activePattern.code }}</code></pre>
      </section>

      <!-- Do / Don't & Review Checklist -->
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section class="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900/80">
          <div class="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
            <ShieldAlert class="h-4 w-4 text-rose-500" />
            Nên / Không nên (WebView iOS · Android · i18n)
          </div>
          <div class="space-y-2">
            <div
              v-for="rule in WEBVIEW_DO_DONT_RULES"
              :key="rule.id"
              class="grid grid-cols-1 gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-xs sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-800/50"
            >
              <div class="flex items-start gap-1.5 text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 class="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span><strong class="block text-[10px] uppercase opacity-75">{{ rule.scope }}</strong>{{ rule.doText }}</span>
              </div>
              <div class="flex items-start gap-1.5 text-rose-800 dark:text-rose-300">
                <XCircle class="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{{ rule.dontText }}</span>
              </div>
            </div>
          </div>
        </section>

        <section class="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900/80">
          <div class="flex items-center justify-between">
            <span class="text-sm font-bold text-slate-900 dark:text-slate-100">Checklist Review UI</span>
            <span class="rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10.5px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
              {{ checkedCount }}/{{ UI_REVIEW_CHECKLIST.length }}
            </span>
          </div>
          <div class="space-y-1.5">
            <label
              v-for="(item, idx) in UI_REVIEW_CHECKLIST"
              :key="idx"
              class="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2 text-xs text-slate-700 hover:border-cyan-300 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300"
            >
              <input v-model="checkedItems[idx]" type="checkbox" class="mt-0.5 rounded" />
              <span :class="checkedItems[idx] ? 'line-through opacity-60' : ''">{{ item }}</span>
            </label>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

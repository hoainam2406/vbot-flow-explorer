<script setup lang="ts">
import { computed, ref } from 'vue';
import { Copy, Download, ShieldCheck, Sparkles } from 'lucide-vue-next';
import { useToast } from '../composables/useToast';
import { copyTextToClipboard, downloadTextFile } from '../core/downloadHelper';
import {
  exportStarterKitMarkdown,
  generateMiniAppStarterKit,
  type MiniAppStarterPlacement,
} from '../core/miniAppStarterGenerator';

const emit = defineEmits<{
  validateManifest: [manifestJson: string];
}>();

const { pushToast } = useToast();

const appId = ref('vb-ma-sample-tool');
const nameVi = ref('Công cụ mẫu');
const nameEn = ref('Sample Tool');
const category = ref('Tiện ích (utility)');
const placement = ref<MiniAppStarterPlacement>('features_hub');
const version = ref('0.1.0');
const moduleTokensText = ref('CRM');
const includeCalling = ref(true);
const includeFileTransfer = ref(false);
const includeSocketBridge = ref(false);
const includeHostFetch = ref(true);
const includeI18n = ref(true);

const activeFilePath = ref('manifest.json');

const kit = computed(() =>
  generateMiniAppStarterKit({
    appId: appId.value,
    nameVi: nameVi.value,
    nameEn: nameEn.value,
    category: category.value,
    placement: placement.value,
    version: version.value,
    moduleTokens: moduleTokensText.value
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean),
    permissions: includeCalling.value ? { CUOC_GOI: ['DANG_DIEN_RA'] } : {},
    capabilities: {
      calling: includeCalling.value,
      fileTransfer: includeFileTransfer.value,
      socketBridge: includeSocketBridge.value,
      hostFetch: includeHostFetch.value,
      i18n: includeI18n.value,
    },
  }),
);

const activeFile = computed(
  () => kit.value.files.find((f) => f.path === activeFilePath.value) ?? kit.value.files[0],
);

const copyActiveFile = async () => {
  if (!activeFile.value) return;
  const ok = await copyTextToClipboard(activeFile.value.content);
  pushToast(ok ? `Đã copy ${activeFile.value.path}` : 'Copy thất bại', ok ? 'success' : 'error');
};

const downloadActiveFile = () => {
  if (!activeFile.value) return;
  downloadTextFile(activeFile.value.content, activeFile.value.path.split('/').pop() ?? 'file.txt', 'text/plain;charset=utf-8');
};

const downloadBlueprint = () => {
  downloadTextFile(
    exportStarterKitMarkdown(kit.value),
    `${kit.value.appId}-starter-blueprint.md`,
    'text/markdown;charset=utf-8',
  );
};

const sendToValidator = () => {
  const manifestFile = kit.value.files.find((f) => f.path === 'manifest.json');
  if (manifestFile) {
    emit('validateManifest', manifestFile.content);
  }
};
</script>

<template>
  <div class="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-12">
    <!-- Left Config Form -->
    <div class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900/80 lg:col-span-4">
      <div class="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
        <Sparkles class="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
        Khởi tạo Mini App mới
      </div>

      <label class="block space-y-1">
        <span class="font-semibold text-slate-700 dark:text-slate-300">App ID</span>
        <input v-model="appId" type="text" class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
      </label>

      <div class="grid grid-cols-2 gap-2">
        <label class="space-y-1">
          <span class="font-semibold text-slate-700 dark:text-slate-300">Tên (VI)</span>
          <input v-model="nameVi" type="text" class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
        </label>
        <label class="space-y-1">
          <span class="font-semibold text-slate-700 dark:text-slate-300">Version</span>
          <input v-model="version" type="text" class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
        </label>
      </div>

      <label class="block space-y-1">
        <span class="font-semibold text-slate-700 dark:text-slate-300">Vị trí hiển thị</span>
        <select v-model="placement" class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
          <option value="features_hub">Features Hub (Trang Tính năng)</option>
          <option value="inline_tab">Inline Tab (Nhúng cố định)</option>
          <option value="hidden_setting">Hidden Modal / Cài đặt ẩn</option>
          <option value="in_call">In-Call (Trong cuộc gọi)</option>
          <option value="child_app">Child App (Mở từ app cha)</option>
        </select>
      </label>

      <label class="block space-y-1">
        <span class="font-semibold text-slate-700 dark:text-slate-300">Module Tokens (cách dấu phẩy)</span>
        <input v-model="moduleTokensText" type="text" placeholder="CRM, TICKET" class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
      </label>

      <div class="space-y-1.5 pt-1">
        <div class="font-semibold text-slate-700 dark:text-slate-300">Capabilities tích hợp sẵn</div>
        <label class="flex cursor-pointer items-center gap-2"><input v-model="includeCalling" type="checkbox" class="rounded" /> Gọi thoại (`make_call`)</label>
        <label class="flex cursor-pointer items-center gap-2"><input v-model="includeFileTransfer" type="checkbox" class="rounded" /> Truyền tệp Native (`VbMaSDK 1.5.0`)</label>
        <label class="flex cursor-pointer items-center gap-2"><input v-model="includeSocketBridge" type="checkbox" class="rounded" /> Cầu nối WebSocket (`user_state_socket_send`)</label>
        <label class="flex cursor-pointer items-center gap-2"><input v-model="includeHostFetch" type="checkbox" class="rounded" /> Proxy `host_fetch`</label>
        <label class="flex cursor-pointer items-center gap-2"><input v-model="includeI18n" type="checkbox" class="rounded" /> Đa ngôn ngữ `vi / en / my` (Paraglide)</label>
      </div>

      <div class="flex flex-col gap-2 pt-2">
        <button
          type="button"
          class="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-2 text-xs font-bold text-white hover:bg-cyan-500"
          @click="downloadBlueprint"
        >
          <Download class="h-3.5 w-3.5" />
          Tải trọn bộ Blueprint (.md)
        </button>
        <button
          type="button"
          class="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25 dark:hover:text-emerald-100"
          @click="sendToValidator"
        >
          <ShieldCheck class="h-3.5 w-3.5" />
          Kiểm duyệt manifest.json ngay
        </button>
      </div>
    </div>

    <!-- Right Generated File Preview -->
    <div class="flex min-h-[420px] flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/80 lg:col-span-8">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
        <div class="flex flex-wrap gap-1">
          <button
            v-for="f in kit.files"
            :key="f.path"
            type="button"
            class="rounded-lg px-2.5 py-1 font-mono text-[11px] font-semibold transition"
            :class="
              activeFile?.path === f.path
                ? 'bg-cyan-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            "
            @click="activeFilePath = f.path"
          >
            {{ f.path }}
          </button>
        </div>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            @click="copyActiveFile"
          >
            <Copy class="h-3 w-3" />
            Copy
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            @click="downloadActiveFile"
          >
            <Download class="h-3 w-3" />
            Tải file
          </button>
        </div>
      </div>
      <pre class="min-h-0 flex-1 overflow-auto rounded-b-xl bg-[#0b1120] p-4 font-mono text-xs leading-relaxed text-cyan-100"><code>{{ activeFile?.content }}</code></pre>
    </div>
  </div>
</template>

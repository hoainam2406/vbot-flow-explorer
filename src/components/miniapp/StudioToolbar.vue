<script setup lang="ts">
import {
  ArrowLeftRight,
  Check,
  Code2,
  Download,
  FileJson,
  FlaskConical,
  HelpCircle,
  Link2,
  Play,
  RotateCcw,
  Sparkles,
  Terminal,
  Webhook,
  X,
} from 'lucide-vue-next';
import {
  SANDBOX_FAULT_OPTIONS,
  type SandboxFaultId,
  type SandboxHostConfig,
  type SandboxLanguage,
  type SandboxPlatform,
} from '../../core/miniAppSandboxEngine';
import type { MiniAppCatalogEntry } from '../../data/miniAppBridgeCatalog';
import { ROLE_PRESETS, type RolePresetId } from '../../data/miniAppPermissionMatrix';

export type StudioViewMode = 'sandbox' | 'contract' | 'mockapi' | 'testsuite' | 'wirediff';

const props = defineProps<{
  selectedAppId: string;
  featuredApps: MiniAppCatalogEntry[];
  remainingApps: MiniAppCatalogEntry[];
  studioView: StudioViewMode;
  enabledMockRulesCount: number;
  copiedKey: string | null;
  bannerDismissed: boolean;
  hostConfig: SandboxHostConfig;
  breakpointEnabled: boolean;
  breakpointFilter: string;
}>();

const emit = defineEmits<{
  'update:selectedAppId': [appId: string];
  'update:studioView': [view: StudioViewMode];
  openTestSuite: [];
  copyShareLink: [];
  copyStarterCode: [];
  copyAiPrompt: [];
  downloadSpecMd: [];
  startTour: [];
  openGuide: [];
  dismissBanner: [];
  setPlatform: [platform: SandboxPlatform];
  changeRole: [presetId: RolePresetId];
  setFault: [fault: SandboxFaultId];
  toggleTheme: [];
  setLanguage: [lang: SandboxLanguage];
  setCallProjectCode: [code: string];
  'update:breakpointEnabled': [enabled: boolean];
  'update:breakpointFilter': [filter: string];
  resetHost: [];
}>();
</script>

<template>
  <!-- Top Studio Header Bar -->
  <div
    data-studio-tour="studio-header"
    class="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900"
  >
    <div class="flex min-w-0 flex-wrap items-center gap-2">
      <label class="text-[11px] font-bold text-slate-600 dark:text-slate-300" for="studio-app-select">
        Mini App:
      </label>
      <select
        id="studio-app-select"
        :value="props.selectedAppId"
        class="max-w-[300px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        @change="emit('update:selectedAppId', ($event.target as HTMLSelectElement).value)"
      >
        <optgroup label="🔥 Mini App tiêu biểu (Custom Bridge & Push)">
          <option v-for="app in props.featuredApps" :key="app.id" :value="app.id">
            {{ app.nameVi }} [{{ app.id }}]
          </option>
        </optgroup>
        <optgroup label="📦 Toàn bộ Mini App còn lại">
          <option v-for="app in props.remainingApps" :key="app.id" :value="app.id">
            {{ app.nameVi }} [{{ app.id }}]
          </option>
        </optgroup>
      </select>

      <!-- Mode Tabs -->
      <div class="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition"
          :class="
            props.studioView === 'sandbox'
              ? 'bg-white text-cyan-700 shadow-2xs dark:bg-cyan-500/20 dark:text-cyan-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          "
          @click="emit('update:studioView', 'sandbox')"
        >
          <Terminal class="h-3.5 w-3.5" />
          Mô phỏng Tương tác (Sandbox)
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition"
          :class="
            props.studioView === 'contract'
              ? 'bg-white text-indigo-700 shadow-2xs dark:bg-indigo-500/20 dark:text-indigo-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          "
          @click="emit('update:studioView', 'contract')"
        >
          <FileJson class="h-3.5 w-3.5" />
          Hợp đồng 2 Chiều &amp; Starter Code
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition"
          :class="
            props.studioView === 'mockapi'
              ? 'bg-white text-amber-700 shadow-2xs dark:bg-amber-500/20 dark:text-amber-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          "
          @click="emit('update:studioView', 'mockapi')"
        >
          <Webhook class="h-3.5 w-3.5" />
          Mock API ({{ props.enabledMockRulesCount }})
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition"
          :class="
            props.studioView === 'testsuite'
              ? 'bg-white text-emerald-700 shadow-2xs dark:bg-emerald-500/20 dark:text-emerald-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          "
          @click="emit('openTestSuite')"
        >
          <FlaskConical class="h-3.5 w-3.5" />
          Kiểm thử chuẩn
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition"
          :class="
            props.studioView === 'wirediff'
              ? 'bg-white text-violet-700 shadow-2xs dark:bg-violet-500/20 dark:text-violet-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          "
          @click="emit('update:studioView', 'wirediff')"
        >
          <ArrowLeftRight class="h-3.5 w-3.5" />
          So sánh Wire
        </button>
      </div>
    </div>

    <!-- Quick Share & Export Bar -->
    <div class="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-lg border border-cyan-200 bg-cyan-50 px-2.5 py-1 text-[11px] font-semibold text-cyan-800 transition hover:bg-cyan-100 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25"
        @click="emit('copyShareLink')"
      >
        <Check v-if="props.copiedKey === 'share-link'" class="h-3 w-3 text-emerald-500" />
        <Link2 v-else class="h-3 w-3" />
        Copy link gửi Dev
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        @click="emit('copyStarterCode')"
      >
        <Check v-if="props.copiedKey === 'starter-ts'" class="h-3 w-3 text-emerald-500" />
        <Code2 v-else class="h-3 w-3" />
        Copy Starter (.ts)
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200"
        @click="emit('copyAiPrompt')"
      >
        <Check v-if="props.copiedKey === 'ai-prompt'" class="h-3 w-3 text-emerald-500" />
        <Sparkles v-else class="h-3 w-3" />
        Copy AI Prompt
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-slate-800 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
        @click="emit('downloadSpecMd')"
      >
        <Download class="h-3 w-3" />
        Tải Spec (.md)
      </button>
    </div>
  </div>

  <!-- First-visit Dismissible Quick Start Banner (always restorable via ? Hướng dẫn) -->
  <div
    v-if="!props.bannerDismissed"
    class="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-200/80 bg-cyan-50/75 px-4 py-2 text-xs text-cyan-950 dark:border-cyan-500/25 dark:bg-cyan-500/10 dark:text-cyan-100"
  >
    <div class="flex min-w-0 items-center gap-2">
      <Sparkles class="h-3.5 w-3.5 shrink-0 text-cyan-600 dark:text-cyan-400" />
      <span class="truncate sm:whitespace-normal">
        <strong>Mới dùng Dev Studio?</strong> Chọn Mini App → xem <em>Hợp đồng 2 Chiều</em> → thử lệnh &amp; <em>Giả lập lỗi</em> → hoặc nối <em>Iframe Localhost</em>.
      </span>
    </div>
    <div class="flex items-center gap-1.5">
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-md bg-cyan-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-cyan-500"
        @click="emit('startTour')"
      >
        <Play class="h-3 w-3" />
        Bắt đầu Tour 60s
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-md border border-cyan-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-cyan-800 transition hover:bg-cyan-100 dark:border-cyan-500/40 dark:bg-slate-900 dark:text-cyan-300 dark:hover:bg-slate-800"
        @click="emit('openGuide')"
      >
        5 Bài test mẫu
      </button>
      <button
        type="button"
        aria-label="Ẩn gợi ý đầu trang"
        title="Ẩn thanh gợi ý (luôn mở lại được ở nút ? Hướng dẫn)"
        class="rounded p-1 text-cyan-700/70 hover:bg-cyan-200/60 hover:text-cyan-900 dark:text-cyan-300/70 dark:hover:bg-slate-800 dark:hover:text-cyan-200"
        @click="emit('dismissBanner')"
      >
        <X class="h-3.5 w-3.5" />
      </button>
    </div>
  </div>

  <!-- Host Environment Config Bar -->
  <div
    v-if="props.studioView === 'sandbox'"
    data-studio-tour="env-bar"
    class="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100/70 px-4 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60"
  >
    <!-- Platform -->
    <div class="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
      <button
        type="button"
        class="rounded-md px-2 py-0.5 text-[11px] font-bold transition"
        :class="
          props.hostConfig.platform === 'ios'
            ? 'bg-indigo-600 text-white'
            : 'text-slate-600 dark:text-slate-300'
        "
        @click="emit('setPlatform', 'ios')"
      >
        iOS (Swift)
      </button>
      <button
        type="button"
        class="rounded-md px-2 py-0.5 text-[11px] font-bold transition"
        :class="
          props.hostConfig.platform === 'android'
            ? 'bg-emerald-600 text-white'
            : 'text-slate-600 dark:text-slate-300'
        "
        @click="emit('setPlatform', 'android')"
      >
        Android (Kotlin)
      </button>
    </div>

    <!-- Role Preset -->
    <div class="flex items-center gap-1">
      <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Role:</span>
      <span
        title="Giả lập vai trò user (Admin, CSKH/Sales, Giám sát, Member tối giản) để test lệnh check_permissions 2 tầng"
        class="inline-flex cursor-help items-center text-slate-400 hover:text-cyan-500 dark:text-slate-500 dark:hover:text-cyan-300"
      >
        <HelpCircle class="h-3 w-3" />
      </span>
      <select
        :value="props.hostConfig.rolePreset"
        class="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        @change="emit('changeRole', ($event.target as HTMLSelectElement).value as RolePresetId)"
      >
        <option v-for="role in ROLE_PRESETS" :key="role.id" :value="role.id">
          {{ role.label }}
        </option>
      </select>
    </div>

    <!-- Fault Injection -->
    <div class="flex items-center gap-1">
      <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Giả lập lỗi:</span>
      <span
        title="Tiêm lỗi có chủ đích (401 Fail, RBAC Deny, Android Hotline Picker, Timeout 5000ms...) để kiểm tra cách Mini App xử lý"
        class="inline-flex cursor-help items-center text-slate-400 hover:text-cyan-500 dark:text-slate-500 dark:hover:text-cyan-300"
      >
        <HelpCircle class="h-3 w-3" />
      </span>
      <select
        :value="props.hostConfig.fault"
        class="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        @change="emit('setFault', ($event.target as HTMLSelectElement).value as SandboxFaultId)"
      >
        <option v-for="f in SANDBOX_FAULT_OPTIONS" :key="f.id" :value="f.id">
          {{ f.label }}
        </option>
      </select>
    </div>

    <!-- Theme & Language -->
    <button
      type="button"
      class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
      @click="emit('toggleTheme')"
    >
      Theme: {{ props.hostConfig.theme === 'dark' ? 'Dark' : 'Light' }}
    </button>

    <div class="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800" title="Ngôn ngữ launch param #vbma_data.language">
      <button
        v-for="lang in (['vi', 'en', 'my'] as SandboxLanguage[])"
        :key="lang"
        type="button"
        class="rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase transition"
        :class="
          (props.hostConfig.language ?? 'vi') === lang
            ? 'bg-cyan-600 text-white'
            : 'text-slate-600 dark:text-slate-300'
        "
        @click="emit('setLanguage', lang)"
      >
        {{ lang }}
      </button>
    </div>

    <input
      :value="props.hostConfig.callProjectCode"
      type="text"
      placeholder="Call Scope (đa nhóm)"
      title="Tuỳ chọn projectCode riêng cho cuộc gọi Call Automation v2 (khi khác nhóm đang mở)"
      class="w-36 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
      @input="emit('setCallProjectCode', ($event.target as HTMLInputElement).value)"
    />

    <!-- Breakpoint Toggle -->
    <div class="flex items-center gap-1.5">
      <label
        class="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition"
        :class="
          props.breakpointEnabled
            ? 'border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-500/50 dark:bg-amber-500/20 dark:text-amber-200'
            : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
        "
        title="Tạm dừng lệnh miniapp_to_host trước khi Host xử lý để sửa payload hoặc giả lập response"
      >
        <input
          :checked="props.breakpointEnabled"
          type="checkbox"
          class="rounded"
          @change="emit('update:breakpointEnabled', ($event.target as HTMLInputElement).checked)"
        />
        <span>Breakpoint</span>
      </label>
      <input
        v-if="props.breakpointEnabled"
        :value="props.breakpointFilter"
        type="text"
        placeholder="Mọi lệnh (hoặc make_call,host_fetch)"
        class="w-44 rounded-lg border border-amber-300 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800 dark:border-amber-500/40 dark:bg-slate-800 dark:text-slate-200"
        @input="emit('update:breakpointFilter', ($event.target as HTMLInputElement).value)"
      />
    </div>

    <button
      type="button"
      class="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
      @click="emit('resetHost')"
    >
      <RotateCcw class="h-3 w-3" />
      Reset Host
    </button>
  </div>
</template>

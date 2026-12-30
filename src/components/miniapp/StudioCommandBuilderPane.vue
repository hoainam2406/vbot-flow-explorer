<script setup lang="ts">
import { HelpCircle, Play, Send, Zap } from 'lucide-vue-next';
import type {
  ContractCommandSpec,
  MiniAppContract,
} from '../../core/miniAppContractBuilder';
import type { SandboxPlatform } from '../../core/miniAppSandboxEngine';

const props = defineProps<{
  platform: SandboxPlatform;
  selectedMethod: string;
  appSpecificCommands: ContractCommandSpec[];
  extraCommands: ContractCommandSpec[];
  activeCommandSpec: ContractCommandSpec;
  requestJsonText: string;
  parsedRequestValid: boolean;
  parsedRequestError?: string;
  incomingEvents: MiniAppContract['incomingEvents'];
}>();

const emit = defineEmits<{
  'update:requestJsonText': [value: string];
  selectCommand: [method: string, useInvalid?: boolean];
  runCommand: [];
  firePushEvent: [eventName: string, samplePayload: Record<string, unknown>];
}>();
</script>

<template>
  <div data-studio-tour="composer-col" class="flex min-h-0 flex-col gap-3 xl:col-span-4">
    <div class="flex min-h-0 flex-1 flex-col rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/75">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="inline-flex items-center gap-1 text-xs font-bold text-slate-900 dark:text-slate-100">
          Mini App → Host (Gửi lệnh &amp; Test Input)
          <span
            title="Chọn hàm/action Mini App gọi lên Host, thử bấm Mẫu lỗi để xem validation của Native"
            class="inline-flex cursor-help items-center text-slate-400 hover:text-cyan-500 dark:text-slate-500 dark:hover:text-cyan-300"
          >
            <HelpCircle class="h-3 w-3" />
          </span>
        </span>
        <div class="flex items-center gap-1">
          <button
            type="button"
            class="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300"
            @click="emit('selectCommand', props.selectedMethod, false)"
          >
            Mẫu chuẩn
          </button>
          <button
            type="button"
            class="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300"
            @click="emit('selectCommand', props.selectedMethod, true)"
          >
            Mẫu lỗi
          </button>
        </div>
      </div>

      <select
        :value="props.selectedMethod"
        class="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-cyan-300"
        @change="emit('selectCommand', ($event.target as HTMLSelectElement).value)"
      >
        <optgroup label="Lệnh chuẩn của App này">
          <option v-for="cmd in props.appSpecificCommands" :key="cmd.method" :value="cmd.method">
            {{ cmd.method }} — {{ cmd.title }}
          </option>
        </optgroup>
        <optgroup v-if="props.extraCommands.length > 0" label="Tất cả lệnh Core / Host khác">
          <option v-for="cmd in props.extraCommands" :key="cmd.method" :value="cmd.method">
            {{ cmd.method }} — {{ cmd.title }}
          </option>
        </optgroup>
      </select>

      <p class="mt-1.5 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
        {{ props.activeCommandSpec.summary }}
      </p>

      <!-- Compact schema tags -->
      <div v-if="props.activeCommandSpec.requestSchema.length > 0" class="mt-2 flex flex-wrap gap-1">
        <span
          v-for="field in props.activeCommandSpec.requestSchema"
          :key="field.name"
          :title="field.description"
          class="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        >
          {{ field.name }}{{ field.required ? '*' : '' }}: {{ field.type }}
        </span>
      </div>

      <div class="mt-2 flex min-h-[130px] flex-1 flex-col">
        <textarea
          :value="props.requestJsonText"
          spellcheck="false"
          class="min-h-[130px] w-full flex-1 rounded-lg border border-slate-300 bg-[#0b1120] p-2.5 font-mono text-xs text-cyan-100 focus:border-cyan-500 focus:outline-none dark:border-slate-700"
          @input="emit('update:requestJsonText', ($event.target as HTMLTextAreaElement).value)"
        />
        <p v-if="!props.parsedRequestValid" class="mt-1 text-[11px] font-medium text-rose-500">
          JSON lỗi: {{ props.parsedRequestError }}
        </p>
      </div>

      <button
        type="button"
        :disabled="!props.parsedRequestValid"
        class="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50"
        @click="emit('runCommand')"
      >
        <Send class="h-3.5 w-3.5" />
        Gửi lên Host ({{ props.platform === 'ios' ? 'WKWebView' : 'VbMABridge' }})
      </button>
    </div>

    <!-- Host Push Events Trigger Box -->
    <div class="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/75">
      <div class="flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
        <Zap class="h-3.5 w-3.5" />
        Host → Mini App (Bắn Push Event giả lập)
        <span
          title="Giả lập sự kiện 1 chiều Native chủ động đẩy xuống onEvent(...) của Mini App (và đẩy thẳng vào Iframe nếu đang nối localhost)"
          class="inline-flex cursor-help items-center text-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-200"
        >
          <HelpCircle class="h-3 w-3" />
        </span>
      </div>
      <p class="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
        Giả lập Native chủ động đẩy sự kiện xuống WebView <code class="font-mono">onEvent(...)</code>:
      </p>
      <div class="mt-2 flex flex-wrap gap-1.5">
        <button
          v-for="evt in props.incomingEvents"
          :key="evt.eventName"
          type="button"
          class="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/80 px-2 py-1 font-mono text-[10px] font-semibold text-indigo-800 transition hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
          @click="emit('firePushEvent', evt.eventName, evt.samplePayload)"
        >
          <Play class="h-2.5 w-2.5" />
          {{ evt.eventName }}
        </button>
      </div>
    </div>
  </div>
</template>

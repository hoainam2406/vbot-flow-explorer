<script setup lang="ts">
import MiniAppManifestValidatorPanel from '../MiniAppManifestValidatorPanel.vue';
import MiniAppStarterGeneratorPanel from '../MiniAppStarterGeneratorPanel.vue';

const props = defineProps<{
  subTab: 'validator' | 'starter';
  incomingManifestJson: string;
}>();

const emit = defineEmits<{
  'update:subTab': [tab: 'validator' | 'starter'];
  validateManifest: [manifestJson: string];
}>();
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
    <div class="flex items-center gap-2 border-b border-slate-200 bg-slate-50/70 px-5 py-2 dark:border-slate-800 dark:bg-slate-900/60">
      <button
        type="button"
        class="rounded-lg px-3 py-1.5 text-xs font-semibold transition"
        :class="
          props.subTab === 'validator'
            ? 'bg-cyan-600 text-white'
            : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
        "
        @click="emit('update:subTab', 'validator')"
      >
        Kiểm duyệt Manifest (Readiness)
      </button>
      <button
        type="button"
        class="rounded-lg px-3 py-1.5 text-xs font-semibold transition"
        :class="
          props.subTab === 'starter'
            ? 'bg-cyan-600 text-white'
            : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
        "
        @click="emit('update:subTab', 'starter')"
      >
        Khởi tạo Mini App (Starter Kit)
      </button>
    </div>
    <MiniAppManifestValidatorPanel
      v-if="props.subTab === 'validator'"
      :incoming-manifest-json="props.incomingManifestJson"
    />
    <MiniAppStarterGeneratorPanel
      v-else
      @validate-manifest="emit('validateManifest', $event)"
    />
  </div>
</template>

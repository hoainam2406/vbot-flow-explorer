<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { AlertCircle, Eye, EyeOff, Lock, X } from 'lucide-vue-next';
import { createAttemptGuard, verifyAdminPasscode } from '../core/adminAccess';

const props = defineProps<{
  open: boolean;
  expectedHash: string;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  unlocked: [];
}>();

const passcode = ref('');
const showPasscode = ref(false);
const errorMessage = ref('');
const submitting = ref(false);
const cooldownMs = ref(0);
const inputRef = ref<HTMLInputElement | null>(null);

const attemptGuard = createAttemptGuard();
let cooldownTimer: ReturnType<typeof setInterval> | null = null;

const cooldownSeconds = computed(() => Math.ceil(cooldownMs.value / 1000));
const isLockedOut = computed(() => cooldownMs.value > 0);

const stopCooldownTimer = () => {
  if (cooldownTimer !== null) {
    clearInterval(cooldownTimer);
    cooldownTimer = null;
  }
};

const syncCooldown = () => {
  const remaining = attemptGuard.getRemainingCooldownMs();
  cooldownMs.value = remaining;
  if (remaining > 0) {
    errorMessage.value = `Nhập sai quá nhiều lần. Vui lòng thử lại sau ${Math.ceil(remaining / 1000)}s.`;
    if (cooldownTimer === null) {
      cooldownTimer = setInterval(() => {
        const next = attemptGuard.getRemainingCooldownMs();
        cooldownMs.value = next;
        if (next <= 0) {
          stopCooldownTimer();
          errorMessage.value = '';
        } else {
          errorMessage.value = `Nhập sai quá nhiều lần. Vui lòng thử lại sau ${Math.ceil(next / 1000)}s.`;
        }
      }, 1000);
    }
  } else {
    stopCooldownTimer();
  }
};

const closeModal = () => {
  if (submitting.value) return;
  emit('update:open', false);
};

const focusInput = async () => {
  await nextTick();
  inputRef.value?.focus();
  inputRef.value?.select();
};

const handleSubmit = async () => {
  if (submitting.value) return;
  syncCooldown();
  if (cooldownMs.value > 0) return;

  if (!passcode.value.trim()) {
    errorMessage.value = 'Vui lòng nhập mật khẩu quản lý.';
    await focusInput();
    return;
  }

  submitting.value = true;
  let shouldFocus = false;
  try {
    const ok = await verifyAdminPasscode(passcode.value, props.expectedHash);
    if (ok) {
      attemptGuard.reset();
      stopCooldownTimer();
      cooldownMs.value = 0;
      passcode.value = '';
      errorMessage.value = '';
      emit('unlocked');
      emit('update:open', false);
      return;
    }

    const failure = attemptGuard.recordFailure();
    if (failure.locked) {
      syncCooldown();
    } else {
      errorMessage.value = `Mật khẩu không đúng (còn ${failure.attemptsLeft} lần thử)`;
      shouldFocus = true;
    }
  } finally {
    submitting.value = false;
  }

  if (shouldFocus) {
    await focusInput();
  }
};

const onWindowKeyDown = (event: KeyboardEvent) => {
  if (!props.open) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeModal();
  }
};

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      passcode.value = '';
      showPasscode.value = false;
      errorMessage.value = '';
      syncCooldown();
      window.addEventListener('keydown', onWindowKeyDown, true);
      await focusInput();
    } else {
      window.removeEventListener('keydown', onWindowKeyDown, true);
      stopCooldownTimer();
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onWindowKeyDown, true);
  stopCooldownTimer();
});
</script>

<template>
  <div
    v-if="props.open"
    role="dialog"
    aria-modal="true"
    aria-labelledby="admin-unlock-title"
    class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    @mousedown.self="closeModal"
  >
    <div
      class="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
    >
      <div
        class="flex items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-3.5 dark:border-slate-800"
      >
        <div class="flex items-center gap-2.5">
          <span
            class="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:ring-cyan-500/35"
          >
            <Lock class="h-4 w-4" />
          </span>
          <h2
            id="admin-unlock-title"
            class="text-sm font-bold text-slate-900 dark:text-slate-100"
          >
            Mở chế độ quản lý
          </h2>
        </div>

        <button
          type="button"
          aria-label="Đóng"
          class="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          @click="closeModal"
        >
          <X class="h-4 w-4" />
        </button>
      </div>

      <form class="space-y-4 p-5" @submit.prevent="handleSubmit">
        <div class="space-y-1.5">
          <label
            for="admin-unlock-passcode"
            class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Mật khẩu quản trị
          </label>
          <div class="relative">
            <input
              id="admin-unlock-passcode"
              ref="inputRef"
              v-model="passcode"
              :type="showPasscode ? 'text' : 'password'"
              :disabled="submitting || isLockedOut"
              autocomplete="off"
              placeholder="Nhập mật khẩu..."
              class="w-full rounded-xl border border-slate-300 bg-white py-2 pr-10 pl-3 text-sm text-slate-900 shadow-2xs transition outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-cyan-400"
            />
            <button
              type="button"
              :aria-label="showPasscode ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'"
              class="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:text-slate-700 dark:hover:text-slate-200"
              @click="showPasscode = !showPasscode"
            >
              <EyeOff v-if="showPasscode" class="h-4 w-4" />
              <Eye v-else class="h-4 w-4" />
            </button>
          </div>
          <div
            class="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500 dark:text-slate-400"
          >
            <span>
              Mật khẩu mặc định:
              <code class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-cyan-300">vbot-admin</code>
            </span>
            <button
              type="button"
              :disabled="submitting || isLockedOut"
              class="font-semibold text-cyan-700 transition hover:text-cyan-600 disabled:opacity-50 dark:text-cyan-400 dark:hover:text-cyan-300"
              @click="passcode = 'vbot-admin'; errorMessage = ''"
            >
              Điền nhanh
            </button>
          </div>
        </div>

        <p
          v-if="errorMessage"
          role="alert"
          class="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300"
        >
          <AlertCircle class="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{{ errorMessage }}</span>
        </p>

        <div class="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            class="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            @click="closeModal"
          >
            Hủy
          </button>
          <button
            type="submit"
            :disabled="submitting || isLockedOut"
            class="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-55 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
          >
            <Lock class="h-3.5 w-3.5" />
            <span>{{ isLockedOut ? `Thử lại (${cooldownSeconds}s)` : 'Mở khóa' }}</span>
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

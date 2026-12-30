// src/composables/useAdminGate.ts
import { computed, ref } from 'vue';
import {
  getConfiguredAdminPasscodeHash,
  loadAdminUnlocked,
  saveAdminUnlocked,
} from '../core/adminAccess';

export interface UseAdminGateOptions {
  enableTechMode?: boolean;
  passcodeHash?: string;
  isDev?: boolean;
  onUnlocked?: () => void | Promise<void>;
  onLockReset?: () => void;
  onLocked?: () => void;
}

export function useAdminGate(options: UseAdminGateOptions = {}) {
  const enableTechMode = options.enableTechMode ?? __ENABLE_TECH_MODE__;
  const adminPasscodeHash =
    options.passcodeHash ?? (enableTechMode ? getConfiguredAdminPasscodeHash() : '');
  const isDev = options.isDev ?? import.meta.env.DEV;

  const adminGateActive = enableTechMode && Boolean(adminPasscodeHash);
  const adminUnlocked = ref<boolean>(
    !adminGateActive || isDev || loadAdminUnlocked(adminPasscodeHash),
  );
  const isMiniAppOnlyMode = computed(() => adminGateActive && !adminUnlocked.value);
  const unlockModalOpen = ref(false);
  const adminWorkspaceHydrated = ref(false);

  const handleUnlockSuccess = async () => {
    saveAdminUnlocked(adminPasscodeHash, true);
    adminUnlocked.value = true;
    unlockModalOpen.value = false;
    await options.onUnlocked?.();
  };

  const lockAdmin = () => {
    if (!adminGateActive) return;
    saveAdminUnlocked(adminPasscodeHash, false);
    unlockModalOpen.value = false;
    options.onLockReset?.();
    adminUnlocked.value = false;
    options.onLocked?.();
  };

  return {
    adminPasscodeHash,
    adminGateActive,
    adminUnlocked,
    isMiniAppOnlyMode,
    unlockModalOpen,
    adminWorkspaceHydrated,
    handleUnlockSuccess,
    lockAdmin,
  };
}

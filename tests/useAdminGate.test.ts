// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAdminGate } from '../src/composables/useAdminGate';
import {
  ADMIN_SESSION_STORAGE_KEY,
  hashAdminPasscode,
  loadAdminUnlocked,
  saveAdminUnlocked,
} from '../src/core/adminAccess';

describe('useAdminGate', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it('disables gate and mini-app-only mode when tech mode is disabled or no passcode hash is configured', () => {
    const publicGate = useAdminGate({
      enableTechMode: false,
      passcodeHash: '',
      isDev: false,
    });
    expect(publicGate.adminGateActive).toBe(false);
    expect(publicGate.adminUnlocked.value).toBe(true);
    expect(publicGate.isMiniAppOnlyMode.value).toBe(false);

    const noHashGate = useAdminGate({
      enableTechMode: true,
      passcodeHash: '',
      isDev: false,
    });
    expect(noHashGate.adminGateActive).toBe(false);
    expect(noHashGate.adminUnlocked.value).toBe(true);
    expect(noHashGate.isMiniAppOnlyMode.value).toBe(false);
  });

  it('starts locked in mini-app-only mode when gate is active without a saved session', async () => {
    const hash = await hashAdminPasscode('secret-pass');
    const gate = useAdminGate({
      enableTechMode: true,
      passcodeHash: hash,
      isDev: false,
    });

    expect(gate.adminGateActive).toBe(true);
    expect(gate.adminUnlocked.value).toBe(false);
    expect(gate.isMiniAppOnlyMode.value).toBe(true);
    expect(gate.unlockModalOpen.value).toBe(false);
  });

  it('starts unlocked when a valid session already exists or in dev mode', async () => {
    const hash = await hashAdminPasscode('secret-pass');
    saveAdminUnlocked(hash, true);

    const savedGate = useAdminGate({
      enableTechMode: true,
      passcodeHash: hash,
      isDev: false,
    });
    expect(savedGate.adminUnlocked.value).toBe(true);
    expect(savedGate.isMiniAppOnlyMode.value).toBe(false);

    window.localStorage.clear();
    const devGate = useAdminGate({
      enableTechMode: true,
      passcodeHash: hash,
      isDev: true,
    });
    expect(devGate.adminUnlocked.value).toBe(true);
    expect(devGate.isMiniAppOnlyMode.value).toBe(false);
  });

  it('handleUnlockSuccess persists session, unlocks admin mode, closes modal, and invokes onUnlocked', async () => {
    const hash = await hashAdminPasscode('secret-pass');
    const onUnlocked = vi.fn().mockResolvedValue(undefined);
    const gate = useAdminGate({
      enableTechMode: true,
      passcodeHash: hash,
      isDev: false,
      onUnlocked,
    });

    gate.unlockModalOpen.value = true;
    await gate.handleUnlockSuccess();

    expect(loadAdminUnlocked(hash)).toBe(true);
    expect(window.localStorage.getItem(ADMIN_SESSION_STORAGE_KEY)).toBeTruthy();
    expect(gate.adminUnlocked.value).toBe(true);
    expect(gate.isMiniAppOnlyMode.value).toBe(false);
    expect(gate.unlockModalOpen.value).toBe(false);
    expect(onUnlocked).toHaveBeenCalledTimes(1);
  });

  it('lockAdmin clears session, runs onLockReset before flipping isMiniAppOnlyMode, and runs onLocked after', async () => {
    const hash = await hashAdminPasscode('secret-pass');
    saveAdminUnlocked(hash, true);

    const order: string[] = [];
    let isLockedDuringReset: boolean | null = null;
    let isLockedAfter: boolean | null = null;
    const modalState = {
      parityOpen: true,
      governanceOpen: true,
      sdkManagerOpen: true,
      codebaseNavigatorOpen: true,
    };

    const gate = useAdminGate({
      enableTechMode: true,
      passcodeHash: hash,
      isDev: false,
      onLockReset: () => {
        order.push('reset');
        isLockedDuringReset = gate.isMiniAppOnlyMode.value;
        modalState.parityOpen = false;
        modalState.governanceOpen = false;
        modalState.sdkManagerOpen = false;
        modalState.codebaseNavigatorOpen = false;
      },
      onLocked: () => {
        order.push('locked');
        isLockedAfter = gate.isMiniAppOnlyMode.value;
      },
    });

    gate.unlockModalOpen.value = true;
    gate.lockAdmin();

    expect(loadAdminUnlocked(hash)).toBe(false);
    expect(window.localStorage.getItem(ADMIN_SESSION_STORAGE_KEY)).toBeNull();
    expect(gate.adminUnlocked.value).toBe(false);
    expect(gate.isMiniAppOnlyMode.value).toBe(true);
    expect(gate.unlockModalOpen.value).toBe(false);
    expect(modalState).toEqual({
      parityOpen: false,
      governanceOpen: false,
      sdkManagerOpen: false,
      codebaseNavigatorOpen: false,
    });
    expect(order).toEqual(['reset', 'locked']);
    expect(isLockedDuringReset).toBe(false);
    expect(isLockedAfter).toBe(true);
  });

  it('lockAdmin is a no-op when admin gate is inactive', () => {
    const onLockReset = vi.fn();
    const onLocked = vi.fn();
    const gate = useAdminGate({
      enableTechMode: true,
      passcodeHash: '',
      isDev: false,
      onLockReset,
      onLocked,
    });

    gate.lockAdmin();
    expect(gate.adminUnlocked.value).toBe(true);
    expect(onLockReset).not.toHaveBeenCalled();
    expect(onLocked).not.toHaveBeenCalled();
  });
});

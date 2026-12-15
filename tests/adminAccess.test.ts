// tests/adminAccess.test.ts
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  ADMIN_LOCKOUT_DURATION_MS,
  ADMIN_PASSCODE_SALT,
  ADMIN_SESSION_STORAGE_KEY,
  constantTimeEqual,
  createAttemptGuard,
  createSecretClickTracker,
  hashAdminPasscode,
  loadAdminUnlocked,
  saveAdminUnlocked,
  sha256HexSync,
  verifyAdminPasscode,
} from '../src/core/adminAccess';
import { resolveAdminPasscodeHash } from '../vite.config';

function createMockStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('adminAccess', () => {
  it('computes FIPS 180-4 SHA-256 matching node:crypto for ASCII and UTF-8 strings', async () => {
    for (const input of ['', 'abc', `${ADMIN_PASSCODE_SALT}vbot-admin`, 'mật-khẩu-quản-lý-2026']) {
      const expected = createHash('sha256').update(input).digest('hex');
      expect(sha256HexSync(input)).toBe(expected);
    }
    const saltedExpected = createHash('sha256')
      .update(`${ADMIN_PASSCODE_SALT}secret-123`)
      .digest('hex');
    expect(await hashAdminPasscode('  secret-123  ')).toBe(saltedExpected);
  });

  it('resolves build-time passcode hash in vite.config.ts', () => {
    expect(resolveAdminPasscodeHash('public', { VITE_ADMIN_PASSCODE: 'secret' })).toBe('');

    const fromEnv = resolveAdminPasscodeHash('internal', { VITE_ADMIN_PASSCODE: 'my-pass' });
    expect(fromEnv).toBe(
      createHash('sha256').update(`${ADMIN_PASSCODE_SALT}my-pass`).digest('hex'),
    );

    const explicit = 'A'.repeat(64);
    expect(
      resolveAdminPasscodeHash('internal', {
        VITE_ADMIN_PASSCODE_HASH: explicit,
        VITE_ADMIN_PASSCODE: 'ignored',
      }),
    ).toBe('a'.repeat(64));

    const fallback = resolveAdminPasscodeHash('internal', {});
    expect(fallback).toBe(
      createHash('sha256').update(`${ADMIN_PASSCODE_SALT}vbot-admin`).digest('hex'),
    );
  });

  it('verifies passcodes strictly and performs constant-time comparison', async () => {
    const expectedHash = await hashAdminPasscode('vbot-secret');
    expect(constantTimeEqual('abc', 'abc')).toBe(true);
    expect(constantTimeEqual('abc', 'abd')).toBe(false);
    expect(constantTimeEqual('abc', 'ab')).toBe(false);

    expect(await verifyAdminPasscode('vbot-secret', expectedHash)).toBe(true);
    expect(await verifyAdminPasscode('  vbot-secret ', expectedHash)).toBe(true);
    expect(await verifyAdminPasscode('wrong-pass', expectedHash)).toBe(false);
    expect(await verifyAdminPasscode('', expectedHash)).toBe(false);
    expect(await verifyAdminPasscode('vbot-secret', 'invalid-hash')).toBe(false);
  });

  it('persists unlocked session in storage and invalidates when passcode hash changes', async () => {
    const storage = createMockStorage();
    const hashA = await hashAdminPasscode('pass-a');
    const hashB = await hashAdminPasscode('pass-b');

    expect(loadAdminUnlocked(hashA, storage)).toBe(false);

    saveAdminUnlocked(hashA, true, storage);
    expect(loadAdminUnlocked(hashA, storage)).toBe(true);
    expect(loadAdminUnlocked(hashB, storage)).toBe(false);

    saveAdminUnlocked(hashA, false, storage);
    expect(loadAdminUnlocked(hashA, storage)).toBe(false);

    storage.setItem(ADMIN_SESSION_STORAGE_KEY, '{not-valid-json');
    expect(loadAdminUnlocked(hashA, storage)).toBe(false);
  });

  it('triggers secret click unlock only after 5 clicks within 2 seconds', () => {
    let clock = 10_000;
    const tracker = createSecretClickTracker({ now: () => clock });

    expect(tracker.registerClick()).toBe(false);
    clock += 300;
    expect(tracker.registerClick()).toBe(false);
    clock += 300;
    expect(tracker.registerClick()).toBe(false);
    clock += 300;
    expect(tracker.registerClick()).toBe(false);
    expect(tracker.getCount()).toBe(4);
    clock += 300;
    expect(tracker.registerClick()).toBe(true);
    expect(tracker.getCount()).toBe(0);

    // Spacing clicks past the 2000ms window should prune old clicks
    clock = 20_000;
    expect(tracker.registerClick()).toBe(false);
    clock += 1500;
    expect(tracker.registerClick()).toBe(false);
    clock += 1500;
    expect(tracker.registerClick()).toBe(false);
    expect(tracker.getCount()).toBe(2);
  });

  it('locks out after 5 failed attempts and resets after cooldown or success', () => {
    let clock = 50_000;
    const guard = createAttemptGuard({ now: () => clock });

    for (let i = 1; i <= 4; i += 1) {
      const res = guard.recordFailure();
      expect(res.locked).toBe(false);
      expect(res.attemptsLeft).toBe(5 - i);
    }

    const fifth = guard.recordFailure();
    expect(fifth.locked).toBe(true);
    expect(fifth.remainingMs).toBe(ADMIN_LOCKOUT_DURATION_MS);
    expect(guard.getRemainingCooldownMs()).toBe(ADMIN_LOCKOUT_DURATION_MS);

    clock += ADMIN_LOCKOUT_DURATION_MS - 1;
    expect(guard.getRemainingCooldownMs()).toBe(1);

    clock += 2;
    expect(guard.getRemainingCooldownMs()).toBe(0);

    guard.recordFailure();
    guard.reset();
    expect(guard.recordFailure().attemptsLeft).toBe(4);
  });
});

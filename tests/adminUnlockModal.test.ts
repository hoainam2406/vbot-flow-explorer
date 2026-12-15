// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminUnlockModal from '../src/components/AdminUnlockModal.vue';
import { hashAdminPasscode } from '../src/core/adminAccess';

describe('AdminUnlockModal', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows error on wrong passcode and unlocks on valid passcode', async () => {
    const expectedHash = await hashAdminPasscode('secret-pass');
    const wrapper = mount(AdminUnlockModal, {
      props: {
        open: true,
        expectedHash,
      },
    });

    const input = wrapper.get('#admin-unlock-passcode');
    await input.setValue('wrong-pass');
    await wrapper.get('form').trigger('submit');
    await vi.waitFor(() => {
      expect(wrapper.get('[role="alert"]').text()).toContain('Mật khẩu không đúng (còn 4 lần thử)');
    });
    expect(wrapper.emitted('unlocked')).toBeUndefined();

    await input.setValue('secret-pass');
    await wrapper.get('form').trigger('submit');
    await vi.waitFor(() => {
      expect(wrapper.emitted('unlocked')).toEqual([[]]);
    });
    expect(wrapper.emitted('update:open')).toEqual([[false]]);
    wrapper.unmount();
  });

  it('activates cooldown after 5 consecutive failed attempts', async () => {
    const expectedHash = await hashAdminPasscode('secret-pass');
    const wrapper = mount(AdminUnlockModal, {
      props: {
        open: true,
        expectedHash,
      },
    });

    const input = wrapper.get('#admin-unlock-passcode');
    for (let i = 1; i <= 4; i += 1) {
      await input.setValue('bad-pass');
      await wrapper.get('form').trigger('submit');
      await vi.waitFor(() => {
        expect(wrapper.get('[role="alert"]').text()).toContain(
          `Mật khẩu không đúng (còn ${5 - i} lần thử)`,
        );
      });
    }

    await input.setValue('bad-pass');
    await wrapper.get('form').trigger('submit');
    await vi.waitFor(() => {
      expect(wrapper.get('[role="alert"]').text()).toContain('Nhập sai quá nhiều lần');
    });
    const submitBtn = wrapper.get('button[type="submit"]');
    expect((submitBtn.element as HTMLButtonElement).disabled).toBe(true);

    vi.advanceTimersByTime(15_000);
    await flushPromises();
    expect((submitBtn.element as HTMLButtonElement).disabled).toBe(false);
    wrapper.unmount();
  });
});

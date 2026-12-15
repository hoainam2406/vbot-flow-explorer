// @vitest-environment jsdom
import { nextTick } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import MiniAppUiKitPanel from '../src/components/MiniAppUiKitPanel.vue';
import MiniAppUiPreviewStage from '../src/components/MiniAppUiPreviewStage.vue';
import SdkManagerModal from '../src/components/SdkManagerModal.vue';
import { loadMiniAppUiCatalog, loadSdkRegistryForBranch } from '../plugins/flowDataPlugin';

describe('MiniAppUiKitPanel', () => {
  it('renders 61 catalog components, filters by search/origin, and updates live Svelte code when props change', async () => {
    const wrapper = mount(MiniAppUiKitPanel, {
      props: {
        initialComponentId: 'button',
      },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('@vbotma/ui');
    expect(wrapper.text()).toContain('Tất cả (61)');
    expect(wrapper.text()).toContain(
      'import { Button } from "@vbotma/ui/components/ui/button/index.js";',
    );

    const searchInput = wrapper.find('input[placeholder*="Tìm component"]');
    await searchInput.setValue('DrawerSelect');
    await flushPromises();
    expect(wrapper.text()).toContain('DrawerSelect');

    // Click DrawerSelect in the filtered sidebar
    const drawerBtn = wrapper
      .findAll('aside button')
      .find((b) => b.text().includes('DrawerSelect'));
    expect(drawerBtn).toBeDefined();
    await drawerBtn!.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain(
      'import * as DrawerSelect from "@vbotma/ui/components/ui/drawer-select/index.js";',
    );

    // Switch back to button via clearing search and clicking Button
    await searchInput.setValue('Button');
    await flushPromises();
    const buttonItem = wrapper
      .findAll('aside button')
      .find((b) => b.text().startsWith('Button'));
    expect(buttonItem).toBeDefined();
    await buttonItem!.trigger('click');
    await flushPromises();

    const labelInput = wrapper.find('#ctrl-button-label');
    await labelInput.setValue('Gọi ngay');
    await flushPromises();
    expect(wrapper.find('pre code').text()).toContain('Gọi ngay');

    const variantSelect = wrapper.find('#ctrl-button-variant');
    await variantSelect.setValue('destructive');
    await flushPromises();
    expect(wrapper.find('pre code').text()).toContain('variant="destructive"');
  });

  it('applies presets on Chip and updates generated Svelte code', async () => {
    const wrapper = mount(MiniAppUiKitPanel, {
      props: {
        initialComponentId: 'chip',
      },
    });
    await flushPromises();

    const presetBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Màu Hex tuỳ chỉnh'));
    expect(presetBtn).toBeDefined();
    await presetBtn!.trigger('click');
    await flushPromises();

    const code = wrapper.find('pre code').text();
    expect(code).toContain('color="#f59e0b"');
    expect(code).toContain('VIP Gold');
  });

  it('filters catalog to vbot_custom components when clicking the VBot filter chip', async () => {
    const wrapper = mount(MiniAppUiKitPanel, {
      props: {
        initialComponentId: 'button',
      },
    });
    await flushPromises();

    const vbotFilterBtn = wrapper
      .findAll('aside button')
      .find((b) => b.text().trim() === 'VBot (11)');
    expect(vbotFilterBtn).toBeDefined();
    await vbotFilterBtn!.trigger('click');
    await flushPromises();

    const sidebarText = wrapper.find('aside').text();
    expect(sidebarText).toContain('DrawerSelect');
    expect(sidebarText).toContain('Chip');
    expect(sidebarText).not.toContain('Header');
    expect(sidebarText).not.toContain('Button');
  });
});

describe('SdkManagerModal miniapp-ui integration', () => {
  it('shows "Mở UI Kit Playground" and emits openMiniAppStudio("ui-kit") when miniapp-ui is selected', async () => {
    const registry = loadSdkRegistryForBranch(process.cwd());
    const wrapper = mount(SdkManagerModal, {
      props: {
        open: true,
        registry,
        initialContext: {
          tab: 'catalog',
          sdkId: 'miniapp-ui',
        },
      },
    });
    await flushPromises();

    const ctaBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Mở UI Kit Playground'));
    expect(ctaBtn).toBeDefined();
    await ctaBtn!.trigger('click');
    expect(wrapper.emitted('openMiniAppStudio')).toEqual([['ui-kit']]);
  });
});

describe('MiniAppUiPreviewStage 390x844 simulator scaling', () => {
  it('renders full 390x844 (410x864 outer) iPhone chassis uniformly scaled to fit stage height', async () => {
    const catalog = loadMiniAppUiCatalog(process.cwd())!;
    const entry = catalog.components.find((c) => c.id === 'list-group')!;

    const origGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.className.includes('overflow-hidden') && this.querySelector('iframe[title="Live Preview @vbotma/ui"]')) {
        return {
          width: 368,
          height: 680,
          top: 0,
          left: 0,
          bottom: 680,
          right: 368,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        } as DOMRect;
      }
      return origGetBoundingClientRect.call(this);
    });

    try {
      const wrapper = mount(MiniAppUiPreviewStage, {
        props: {
          componentEntry: entry,
          currentProps: { title: 'Cấu hình chung' },
          sdkVersion: catalog.version,
        },
      });
      await flushPromises();
      await nextTick();

      expect(wrapper.text()).toContain('390×844');
      const html = wrapper.html();
      expect(html).toContain('width: 410px; height: 864px;');
      expect(html).toContain('transform: scale(');

      const iframe = wrapper.find('iframe[title="Live Preview @vbotma/ui"]');
      expect(iframe.classes()).toContain('h-full');
      expect(iframe.classes()).toContain('w-full');
    } finally {
      vi.restoreAllMocks();
    }
  });
});

// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import MiniAppUiKitPanel from '../src/components/MiniAppUiKitPanel.vue';
import {
  ELEVATION_TOKENS,
  exportMiniAppAiUiRules,
  exportMiniAppUiGuidelinesMarkdown,
  PADDING_TOKENS,
  RADIUS_TOKENS,
  SCREEN_LAYOUT_PATTERNS,
  SPACING_TOKENS,
  STATE_MATRIX_RULES,
  UI_REVIEW_CHECKLIST,
  WEBVIEW_DO_DONT_RULES,
  Z_INDEX_LAYERS,
} from '../src/data/miniAppUiGuidelines';

describe('miniAppUiGuidelines', () => {
  it('defines complete real @vbotma/ui tokens and WebView guardrails', () => {
    expect(PADDING_TOKENS.some((t) => t.twClass === 'px-4')).toBe(true);
    expect(PADDING_TOKENS.some((t) => t.twClass === 'p-4')).toBe(true);
    expect(PADDING_TOKENS.some((t) => t.twClass.includes('h-11'))).toBe(true);
    expect(SPACING_TOKENS.length).toBeGreaterThanOrEqual(5);
    expect(RADIUS_TOKENS.some((t) => t.twClass === 'rounded-xl')).toBe(true);
    expect(RADIUS_TOKENS.some((t) => t.usage.includes('rounded-t-[10px]'))).toBe(true);
    expect(ELEVATION_TOKENS).toHaveLength(4);
    expect(Z_INDEX_LAYERS.some((z) => z.zClass === 'z-[60]')).toBe(true);
    expect(STATE_MATRIX_RULES).toHaveLength(5);
    expect(SCREEN_LAYOUT_PATTERNS).toHaveLength(4);
    expect(WEBVIEW_DO_DONT_RULES.some((r) => r.dontText.includes('color-mix()'))).toBe(true);
    expect(UI_REVIEW_CHECKLIST.length).toBeGreaterThanOrEqual(8);
  });

  it('exports valid Markdown guidelines and concise AI UI Rules', () => {
    const md = exportMiniAppUiGuidelinesMarkdown();
    expect(md).toContain('# VBot Mini App UI Guidelines');
    expect(md).toContain('## 1. Padding');
    expect(md).toContain('## 2. Khoảng cách giữa các phần');
    expect(md).toContain('## 3. Bo góc');
    expect(md).toContain('## 4. Đổ bóng & Độ nổi');
    expect(md).toContain('tabular-nums');
    expect(md).toContain('color-mix()');

    const rules = exportMiniAppAiUiRules();
    expect(rules).toContain('# VBot Mini App UI Rules');
    expect(rules).toContain('px-4');
    expect(rules).toContain('rounded-xl');
    expect(rules).toContain('z-[60]');
  });

  it('switches cleanly to Quy chuẩn UI sub-tab inside MiniAppUiKitPanel', async () => {
    const wrapper = mount(MiniAppUiKitPanel, {
      props: { initialComponentId: 'button' },
    });
    await flushPromises();

    const guideBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Quy chuẩn UI'));
    expect(guideBtn).toBeDefined();
    await guideBtn!.trigger('click');
    await flushPromises();

    const text = wrapper.text();
    expect(text).toContain('Padding (Đệm trong)');
    expect(text).toContain('Khoảng cách giữa các phần (Spacing)');
    expect(text).toContain('Bo góc (Border Radius)');
    expect(text).toContain('Đổ bóng & Độ nổi (Shadow / Elevation)');
    expect(text).toContain('Copy AI UI Rules');
    expect(text).toContain('MINIAPP-UI-GUIDELINES.md');
  });
});

// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MA_UI_BRIDGE_CHANNEL } from '../src/core/miniAppUiBridgeProtocol';

describe('miniAppUiSandboxBuild', () => {
  it('generates real @vbotma/ui Tailwind utility classes in sandbox-index.css', () => {
    const cssPath = path.resolve(
      process.cwd(),
      'public/internal-ma-ui-sandbox/assets/sandbox-index.css',
    );
    expect(fs.existsSync(cssPath)).toBe(true);
    const css = fs.readFileSync(cssPath, 'utf8');

    for (const token of [
      '.bg-primary',
      '.text-primary-foreground',
      '.h-11',
      '.fixed',
      '.inset-0',
      '.z-50',
      '.bg-card',
      '.border-border',
    ]) {
      expect(css).toContain(token);
    }
  });

  it('does not nest <Button> inside bits-ui or vaul-svelte .Trigger/.Close components', () => {
    const demosDir = path.resolve(process.cwd(), 'tooling/ma-ui-sandbox/src/demos');
    const files = fs.readdirSync(demosDir).filter((f) => f.endsWith('.svelte'));
    for (const file of files) {
      const src = fs.readFileSync(path.join(demosDir, file), 'utf8');
      expect(src).not.toMatch(/<(?:[A-Z]\w*\.(?:Trigger|Close))[^>]*>\s*<Button\b/);
    }
  });

  it('applies MA_UI_SET_THEME immediately on documentElement without throwing effect_update_depth_exceeded', async () => {
    document.body.innerHTML = '<div id="app"></div>';
    const prevFetch = globalThis.fetch;
    const prevMatchMedia = window.matchMedia;
    globalThis.fetch = (() => Promise.resolve(new Response(''))) as typeof globalThis.fetch;
    window.matchMedia = (() => ({
      matches: false,
      media: '',
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return false;
      },
    })) as unknown as typeof window.matchMedia;

    try {
      const jsPath = path.resolve(
        process.cwd(),
        'public/internal-ma-ui-sandbox/assets/sandbox.js',
      );
      await import(`${pathToFileURL(jsPath).href}?t=${Date.now()}`);
      await new Promise((r) => setTimeout(r, 80));

      const origin = window.location.origin;
      window.dispatchEvent(
        new window.MessageEvent('message', {
          origin,
          data: {
            channel: MA_UI_BRIDGE_CHANNEL,
            type: 'MA_UI_SELECT',
            componentId: 'chip',
            props: {},
            theme: 'light',
            stageLayout: 'centered',
          },
        }),
      );
      await new Promise((r) => setTimeout(r, 60));
      expect(document.documentElement.classList.contains('dark')).toBe(false);

      window.dispatchEvent(
        new window.MessageEvent('message', {
          origin,
          data: {
            channel: MA_UI_BRIDGE_CHANNEL,
            type: 'MA_UI_SET_THEME',
            theme: 'dark',
          },
        }),
      );
      await new Promise((r) => setTimeout(r, 60));
      expect(document.documentElement.classList.contains('dark')).toBe(true);

      window.dispatchEvent(
        new window.MessageEvent('message', {
          origin,
          data: {
            channel: MA_UI_BRIDGE_CHANNEL,
            type: 'MA_UI_SET_THEME',
            theme: 'light',
          },
        }),
      );
      await new Promise((r) => setTimeout(r, 60));
      expect(document.documentElement.classList.contains('dark')).toBe(false);
    } finally {
      globalThis.fetch = prevFetch;
      window.matchMedia = prevMatchMedia;
    }
  });
});

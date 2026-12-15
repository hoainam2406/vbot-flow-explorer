import { describe, expect, it } from 'vitest';
import { validateMiniAppUiCatalog } from '../src/data/miniAppUiSchema';

function buildValidCatalog() {
  return {
    schemaVersion: 1,
    packageName: '@vbotma/ui',
    version: '1.8.3',
    syncedAt: '2026-12-15T00:00:00.000Z',
    repoName: 'VBotDevTeam/vb-ma-ui',
    installSnippet: 'pnpm add github:VBotDevTeam/vb-ma-ui#v1.8.3',
    cssSetupSnippet: '@source "../../node_modules/@vbotma/ui/dist";',
    categories: [
      {
        id: 'actions_feedback',
        label: 'Hành động & Phản hồi',
        description: 'Nút bấm, badge, chip và thông báo',
      },
    ],
    components: [
      {
        id: 'button',
        name: 'Button',
        category: 'actions_feedback',
        origin: 'shadcn_primitive',
        stageLayout: 'centered',
        description: 'Nút bấm tương tác với nhiều variant và kích thước.',
        importPath: '@vbotma/ui/components/ui/button/index.js',
        importStyle: 'named',
        exports: ['Button', 'buttonVariants'],
        sourceFiles: ['src/lib/components/ui/button/button.svelte'],
        dependencies: ['tailwind-variants'],
        controls: [
          {
            key: 'variant',
            label: 'Variant',
            type: 'select',
            defaultValue: 'default',
            options: [
              { label: 'Default', value: 'default' },
              { label: 'Outline', value: 'outline' },
            ],
          },
          {
            key: 'disabled',
            label: 'Disabled',
            type: 'boolean',
            defaultValue: false,
          },
        ],
        presets: [
          {
            id: 'outline-btn',
            label: 'Nút viền',
            props: { variant: 'outline' },
          },
        ],
        propsTable: [
          {
            name: 'variant',
            type: 'ButtonVariant',
            defaultValue: '"default"',
            description: 'Kiểu hiển thị nút',
          },
        ],
      },
    ],
  };
}

describe('miniAppUiSchema', () => {
  it('accepts a valid catalog entry', () => {
    const res = validateMiniAppUiCatalog(buildValidCatalog());
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.components).toHaveLength(1);
    }
  });

  it('rejects duplicate component ids', () => {
    const catalog = buildValidCatalog();
    catalog.components.push({ ...catalog.components[0] });
    const res = validateMiniAppUiCatalog(catalog);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.includes('Trùng component id'))).toBe(true);
    }
  });

  it('rejects select controls without options', () => {
    const catalog = buildValidCatalog();
    catalog.components[0].controls[0].options = [];
    const res = validateMiniAppUiCatalog(catalog);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.includes('kiểu select phải có ít nhất 1 option'))).toBe(true);
    }
  });

  it('rejects component referencing unknown category', () => {
    const catalog = buildValidCatalog();
    catalog.components[0].category = 'core_layout';
    const res = validateMiniAppUiCatalog(catalog);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.includes('chưa được khai báo'))).toBe(true);
    }
  });
});

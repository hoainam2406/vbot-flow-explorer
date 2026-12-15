import { describe, expect, it } from 'vitest';
import { loadMiniAppUiCatalog } from '../plugins/flowDataPlugin';
import {
  buildImportStatement,
  buildLiveUsageSnippet,
} from '../src/core/miniAppUiCodegen';

describe('miniAppUiCodegen', () => {
  const catalog = loadMiniAppUiCatalog(process.cwd())!;

  it('generates exact import statements for core, named UI, and namespace UI components', () => {
    const header = catalog.components.find((c) => c.id === 'header')!;
    const button = catalog.components.find((c) => c.id === 'button')!;
    const drawerSelect = catalog.components.find((c) => c.id === 'drawer-select')!;

    expect(buildImportStatement(header)).toBe(
      'import { Header, setHeader } from "@vbotma/ui";',
    );
    expect(buildImportStatement(button)).toBe(
      'import { Button } from "@vbotma/ui/components/ui/button/index.js";',
    );
    expect(buildImportStatement(drawerSelect)).toBe(
      'import * as DrawerSelect from "@vbotma/ui/components/ui/drawer-select/index.js";',
    );
  });

  it('updates live Svelte 5 snippet dynamically when props change', () => {
    const button = catalog.components.find((c) => c.id === 'button')!;
    const defaultSnippet = buildLiveUsageSnippet(button, {
      label: 'Xác nhận',
      variant: 'default',
      size: 'default',
      disabled: false,
    });
    expect(defaultSnippet).toContain('<Button onclick={() => console.log("clicked")}>');
    expect(defaultSnippet).not.toContain('variant=');

    const customizedSnippet = buildLiveUsageSnippet(button, {
      label: 'Xoá ngay',
      variant: 'destructive',
      size: 'lg',
      disabled: true,
    });
    expect(customizedSnippet).toContain('variant="destructive"');
    expect(customizedSnippet).toContain('size="lg"');
    expect(customizedSnippet).toContain('disabled');
    expect(customizedSnippet).toContain('Xoá ngay');
  });

  it('generates tailored snippets for DatePicker and DrawerSelect', () => {
    const datePicker = catalog.components.find((c) => c.id === 'date-picker')!;
    const dtSnippet = buildLiveUsageSnippet(datePicker, {
      mode: 'datetime',
      hourCycle: 12,
      showSeconds: true,
    });
    expect(dtSnippet).toContain('CalendarDateTime');
    expect(dtSnippet).toContain('mode="datetime"');
    expect(dtSnippet).toContain('hourCycle: 12');
    expect(dtSnippet).toContain('showSeconds');
  });

  it('scales StatGrid items to match columns × rows and wraps multi-row bordered/ghost grids with divide-y', () => {
    const statGrid = catalog.components.find((c) => c.id === 'stat-grid')!;

    const fourColsOneRow = buildLiveUsageSnippet(statGrid, {
      columns: 4,
      rows: 1,
      variant: 'bordered',
      showTrend: true,
    });
    expect(fourColsOneRow).toContain('columns={4}');
    expect(fourColsOneRow).not.toContain('divide-y');
    expect(fourColsOneRow).not.toContain('rows=');
    expect(fourColsOneRow.match(/<StatGrid\.Item\b/g)).toHaveLength(4);
    expect(fourColsOneRow).toContain('trend="neutral"');

    const grid3x2Bordered = buildLiveUsageSnippet(statGrid, {
      columns: 3,
      rows: 2,
      variant: 'bordered',
      showTrend: true,
    });
    expect(grid3x2Bordered).toContain('overflow-hidden rounded-xl border divide-y divide-border');
    expect(grid3x2Bordered.match(/<StatGrid\.Root\b/g)).toHaveLength(2);
    expect(grid3x2Bordered).toContain('variant="ghost"');
    expect(grid3x2Bordered.match(/<StatGrid\.Item\b/g)).toHaveLength(6);
    expect(grid3x2Bordered).not.toContain('rows=');

    const grid4x3GhostNoTrend = buildLiveUsageSnippet(statGrid, {
      columns: 4,
      rows: 3,
      variant: 'ghost',
      showTrend: false,
    });
    expect(grid4x3GhostNoTrend).toContain('<div class="divide-y divide-border">');
    expect(grid4x3GhostNoTrend).not.toContain('rounded-xl');
    expect(grid4x3GhostNoTrend.match(/<StatGrid\.Root\b/g)).toHaveLength(3);
    expect(grid4x3GhostNoTrend).toContain('columns={4} variant="ghost"');
    expect(grid4x3GhostNoTrend.match(/<StatGrid\.Item\b/g)).toHaveLength(12);
    expect(grid4x3GhostNoTrend).not.toContain('trend=');
    expect(grid4x3GhostNoTrend).not.toContain('rows=');

    const grid2x2Separated = buildLiveUsageSnippet(statGrid, {
      columns: 2,
      rows: 2,
      variant: 'separated',
      showTrend: true,
    });
    expect(grid2x2Separated).not.toContain('divide-y');
    expect(grid2x2Separated.match(/<StatGrid\.Root\b/g)).toHaveLength(1);
    expect(grid2x2Separated).toContain('columns={2} variant="separated"');
    expect(grid2x2Separated.match(/<StatGrid\.Item\b/g)).toHaveLength(4);

    const mixed4And3 = buildLiveUsageSnippet(statGrid, {
      columns: 4,
      rows: 2,
      rowLayout: '4,3',
      variant: 'bordered',
      showTrend: false,
    });
    expect(mixed4And3).toContain('overflow-hidden rounded-xl border divide-y divide-border bg-card');
    expect(mixed4And3).toContain('<StatGrid.Root columns={4} variant="ghost">');
    expect(mixed4And3).toContain('<StatGrid.Root columns={3} variant="ghost">');
    expect(mixed4And3.match(/<StatGrid\.Item\b/g)).toHaveLength(7);
    expect(mixed4And3).not.toContain('rows=');
    expect(mixed4And3).not.toContain('rowLayout=');
    expect(mixed4And3).not.toContain('trend=');

    const mixedSeparated = buildLiveUsageSnippet(statGrid, {
      columns: 2,
      rows: 2,
      rowLayout: '2,3,2',
      variant: 'separated',
      showTrend: true,
    });
    expect(mixedSeparated).toContain('<div class="space-y-2">');
    expect(mixedSeparated.match(/<StatGrid\.Root\b/g)).toHaveLength(3);
    expect(mixedSeparated).toContain('<StatGrid.Root columns={2} variant="separated">');
    expect(mixedSeparated).toContain('<StatGrid.Root columns={3} variant="separated">');
    expect(mixedSeparated.match(/<StatGrid\.Item\b/g)).toHaveLength(7);
  });

  it('generates valid Svelte 5 snippets for SettingsList and ListGroup instead of wrapping title as children', () => {
    const settingsList = catalog.components.find((c) => c.id === 'settings-list')!;
    const withDesc = buildLiveUsageSnippet(settingsList, {
      title: 'Tuỳ chọn Mini App',
      showDescription: true,
    });
    expect(withDesc).toContain('<SettingsList title="Tuỳ chọn Mini App"');
    expect(withDesc).toContain('items={[');
    expect(withDesc).toContain('{#snippet pushSwitch()}');
    expect(withDesc).toContain('description: "Cảnh báo cuộc gọi đến"');
    expect(withDesc).not.toContain('</SettingsList>');

    const withoutDesc = buildLiveUsageSnippet(settingsList, {
      title: 'Cài đặt',
      showDescription: false,
    });
    expect(withoutDesc).toContain('<SettingsList title="Cài đặt"');
    expect(withoutDesc).not.toContain('description:');

    const listGroup = catalog.components.find((c) => c.id === 'list-group')!;
    const listSnippet = buildLiveUsageSnippet(listGroup, {
      title: 'Cấu hình chung',
    });
    expect(listSnippet).toContain('<ListGroup title="Cấu hình chung"');
    expect(listSnippet).toContain('items={[');
    expect(listSnippet).not.toContain('</ListGroup>');
  });
});

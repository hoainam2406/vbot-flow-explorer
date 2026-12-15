import { describe, expect, it } from 'vitest';
import { loadMiniAppUiCatalog } from '../plugins/flowDataPlugin';
import {
  applyPresetProps,
  buildDefaultPropsMap,
  computeMiniAppUiStats,
  filterMiniAppUiComponents,
  groupMiniAppUiComponents,
} from '../src/core/miniAppUiEngine';

describe('miniAppUiEngine', () => {
  const catalog = loadMiniAppUiCatalog(process.cwd());

  it('loads synced catalog with all 61 component groups', () => {
    expect(catalog).not.toBeNull();
    expect(catalog!.components).toHaveLength(61);
    const stats = computeMiniAppUiStats(catalog!);
    expect(stats.total).toBe(61);
    expect(stats.byOrigin.vbot_core).toBe(6);
  });

  it('filters by query, origin, and category', () => {
    const comps = catalog!.components;
    const onlyCore = filterMiniAppUiComponents(comps, { origin: 'vbot_core' });
    expect(onlyCore).toHaveLength(6);

    const searchHeader = filterMiniAppUiComponents(comps, { query: 'setHeader' });
    expect(searchHeader.some((c) => c.id === 'header')).toBe(true);

    const grouped = groupMiniAppUiComponents(onlyCore, catalog!.categories);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].category.id).toBe('core_layout');
  });

  it('builds default props and applies presets cleanly', () => {
    const chip = catalog!.components.find((c) => c.id === 'chip')!;
    const defaults = buildDefaultPropsMap(chip);
    expect(defaults.color).toBe('emerald');
    expect(defaults.variant).toBe('soft');

    const withPreset = applyPresetProps(chip, 'hex-brand');
    expect(withPreset.color).toBe('#f59e0b');
    expect(withPreset.variant).toBe('default');
  });
});

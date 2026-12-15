// src/core/miniAppUiEngine.ts
import type {
  MiniAppUiCatalogFile,
  MiniAppUiCategoryId,
  MiniAppUiCategoryMeta,
  MiniAppUiComponentEntry,
  MiniAppUiOrigin,
} from '../data/miniAppUiSchema';

export const MA_UI_ORIGIN_LABELS: Record<MiniAppUiOrigin, string> = {
  vbot_core: 'VBot Core',
  vbot_custom: 'VBot Custom',
  shadcn_primitive: 'UI Primitives',
};

export interface MiniAppUiFilterOptions {
  query?: string;
  category?: 'all' | MiniAppUiCategoryId;
  origin?: 'all' | MiniAppUiOrigin;
}

export interface MiniAppUiCategoryGroup {
  category: MiniAppUiCategoryMeta;
  items: MiniAppUiComponentEntry[];
}

export interface MiniAppUiStats {
  total: number;
  byOrigin: Record<MiniAppUiOrigin, number>;
  interactiveCount: number;
}

export function filterMiniAppUiComponents(
  components: readonly MiniAppUiComponentEntry[],
  options: MiniAppUiFilterOptions = {},
): MiniAppUiComponentEntry[] {
  const q = (options.query ?? '').trim().toLowerCase();
  const category = options.category ?? 'all';
  const origin = options.origin ?? 'all';

  return components.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (origin !== 'all' && item.origin !== origin) return false;
    if (!q) return true;
    const haystack = [
      item.id,
      item.name,
      item.description,
      item.importPath,
      ...item.exports,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function groupMiniAppUiComponents(
  components: readonly MiniAppUiComponentEntry[],
  categories: readonly MiniAppUiCategoryMeta[],
): MiniAppUiCategoryGroup[] {
  const groups: MiniAppUiCategoryGroup[] = [];
  for (const cat of categories) {
    const items = components.filter((c) => c.category === cat.id);
    if (items.length > 0) {
      groups.push({ category: cat, items });
    }
  }
  return groups;
}

export function buildDefaultPropsMap(
  entry: MiniAppUiComponentEntry,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const ctrl of entry.controls) {
    result[ctrl.key] = ctrl.defaultValue;
  }
  return result;
}

export function applyPresetProps(
  entry: MiniAppUiComponentEntry,
  presetId: string,
): Record<string, unknown> {
  const defaults = buildDefaultPropsMap(entry);
  const preset = entry.presets.find((p) => p.id === presetId);
  if (!preset) return defaults;
  return {
    ...defaults,
    ...preset.props,
  };
}

export function computeMiniAppUiStats(catalog: MiniAppUiCatalogFile): MiniAppUiStats {
  const byOrigin: Record<MiniAppUiOrigin, number> = {
    vbot_core: 0,
    vbot_custom: 0,
    shadcn_primitive: 0,
  };
  let interactiveCount = 0;

  for (const comp of catalog.components) {
    byOrigin[comp.origin] += 1;
    if (comp.controls.length > 0) {
      interactiveCount += 1;
    }
  }

  return {
    total: catalog.components.length,
    byOrigin,
    interactiveCount,
  };
}

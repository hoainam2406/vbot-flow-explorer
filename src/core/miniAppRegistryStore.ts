// src/core/miniAppRegistryStore.ts
import type { MiniAppCatalogEntry } from '../data/miniAppBridgeCatalog';
import {
  validateMiniAppRegistry,
  type MiniAppLocalScanReport,
  type MiniAppRegistryFile,
  type MiniAppRegistryRecord,
} from '../data/miniAppRegistrySchema';

export function toMiniAppCatalogEntry(record: MiniAppRegistryRecord): MiniAppCatalogEntry {
  return {
    id: record.id,
    nameVi: record.nameVi,
    nameEn: record.nameEn,
    category: record.category,
    placement: record.placement,
    accessLevel: record.accessLevel,
    iosPermissionRule: record.iosPermissionRule,
    androidPermissionRule: record.androidPermissionRule,
    bridgeTier: record.bridgeTier,
    customActions: record.customActions ? [...record.customActions] : undefined,
    ...(record.simulatorFlowId !== undefined ? { simulatorFlowId: record.simulatorFlowId } : {}),
    ...(record.relatedNodeId !== undefined ? { relatedNodeId: record.relatedNodeId } : {}),
    ...(record.parityNote !== undefined ? { parityNote: record.parityNote } : {}),
  };
}

export function buildMiniAppCatalogFromRegistry(
  registry: MiniAppRegistryFile,
): MiniAppCatalogEntry[] {
  return registry.apps.map(toMiniAppCatalogEntry);
}

export const MINIAPP_REGISTRY_DRAFT_STORAGE_KEY = 'vbot.flow.miniapp-registry.draft.v1';

export function cloneMiniAppRegistry(file: MiniAppRegistryFile): MiniAppRegistryFile {
  return JSON.parse(JSON.stringify(file)) as MiniAppRegistryFile;
}

export function loadMiniAppRegistryDraft(): MiniAppRegistryFile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(MINIAPP_REGISTRY_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    const validated = validateMiniAppRegistry(parsed);
    return validated.ok ? validated.data : null;
  } catch {
    return null;
  }
}

export function saveMiniAppRegistryDraft(file: MiniAppRegistryFile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MINIAPP_REGISTRY_DRAFT_STORAGE_KEY, JSON.stringify(file));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearMiniAppRegistryDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(MINIAPP_REGISTRY_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function upsertMiniAppRegistryRecord(
  file: MiniAppRegistryFile,
  record: MiniAppRegistryRecord,
): MiniAppRegistryFile {
  const next = cloneMiniAppRegistry(file);
  const idx = next.apps.findIndex((a) => a.id === record.id);
  if (idx >= 0) {
    next.apps[idx] = { ...record };
  } else {
    next.apps.push({ ...record });
  }
  next.updatedAt = new Date().toISOString().slice(0, 10);
  return next;
}

export function deleteMiniAppRegistryRecord(
  file: MiniAppRegistryFile,
  appId: string,
): MiniAppRegistryFile {
  const next = cloneMiniAppRegistry(file);
  next.apps = next.apps.filter((a) => a.id !== appId);
  next.updatedAt = new Date().toISOString().slice(0, 10);
  return next;
}

export async function saveMiniAppRegistryToWorkspace(
  file: MiniAppRegistryFile,
): Promise<{ ok: true; updatedAt: string } | { ok: false; error: string }> {
  try {
    const resp = await fetch('/__vbot-dev/save-miniapps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(file),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      updatedAt?: string;
    };
    if (!resp.ok || !data.ok) {
      return { ok: false, error: data.error ?? `HTTP ${resp.status}` };
    }
    return { ok: true, updatedAt: data.updatedAt ?? file.updatedAt };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Không thể lưu data/miniapps.json' };
  }
}

export async function scanLocalMiniAppReposClient(
  parentDir?: string,
  registry?: MiniAppRegistryFile,
): Promise<{ ok: true; report: MiniAppLocalScanReport } | { ok: false; error: string }> {
  try {
    const resp = await fetch('/__vbot-dev/miniapps/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(parentDir?.trim() ? { parentDir: parentDir.trim() } : {}),
        ...(registry ? { registry } : {}),
      }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      report?: MiniAppLocalScanReport;
    };
    if (!resp.ok || !data.ok || !data.report) {
      return { ok: false, error: data.error ?? `HTTP ${resp.status}` };
    }
    return { ok: true, report: data.report };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Không thể quét repo vb-ma-* local' };
  }
}

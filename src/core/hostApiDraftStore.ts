// src/core/hostApiDraftStore.ts
import { z } from 'zod';
import {
  HostApiTriageSchema,
  isSafeHostApiBranchId,
  type HostApiRegistryFile,
  type HostApiTriage,
} from '../data/hostApiSchema.ts';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const HostApiDraftDeltaSchema = z
  .object({
    schemaVersion: z.literal('1.0'),
    branchId: z.string().trim().refine(isSafeHostApiBranchId, 'branchId không hợp lệ'),
    triageById: z.record(z.string().max(300), HostApiTriageSchema),
  })
  .strict();

export interface HostApiDraftDelta {
  schemaVersion: '1.0';
  branchId: string;
  triageById: Record<string, HostApiTriage>;
}

export function getHostApiDraftStorageKey(branchId: string): string {
  return `vbot-flow:host-api-draft:v1:${branchId}`;
}

function sanitizeTriageMap(raw: Record<string, HostApiTriage>): Record<string, HostApiTriage> {
  const clean: Record<string, HostApiTriage> = {};
  for (const key of Object.keys(raw)) {
    const lower = key.trim().toLowerCase();
    if (!lower || FORBIDDEN_KEYS.has(lower) || FORBIDDEN_KEYS.has(key)) continue;
    clean[lower] = raw[key];
  }
  return clean;
}

export function loadHostApiDraft(branchId: string): HostApiDraftDelta | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const rawText = window.localStorage.getItem(getHostApiDraftStorageKey(branchId));
    if (!rawText) return null;
    const parsedJson = JSON.parse(rawText) as Record<string, unknown>;
    if (!parsedJson || typeof parsedJson !== 'object') return null;

    // Strip prototype keys before Zod validation so JSON.parse('{"__proto__":...}') cannot pollute
    const rawTriage =
      parsedJson.triageById && typeof parsedJson.triageById === 'object'
        ? (parsedJson.triageById as Record<string, unknown>)
        : {};
    const safeTriageInput: Record<string, unknown> = {};
    for (const key of Object.keys(rawTriage)) {
      const lower = key.trim().toLowerCase();
      if (!lower || FORBIDDEN_KEYS.has(lower) || FORBIDDEN_KEYS.has(key)) continue;
      safeTriageInput[lower] = rawTriage[key];
    }

    const validated = HostApiDraftDeltaSchema.safeParse({
      schemaVersion: parsedJson.schemaVersion,
      branchId: parsedJson.branchId,
      triageById: safeTriageInput,
    });
    if (!validated.success) return null;
    if (validated.data.branchId !== branchId) return null;
    return {
      schemaVersion: '1.0',
      branchId,
      triageById: sanitizeTriageMap(validated.data.triageById),
    };
  } catch {
    return null;
  }
}

export function saveHostApiDraft(
  branchId: string,
  triageById: Record<string, HostApiTriage>,
): { ok: true } | { ok: false; error: string } {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ok: true };
  }
  const normalized: HostApiDraftDelta = {
    schemaVersion: '1.0',
    branchId,
    triageById: sanitizeTriageMap(triageById),
  };
  const validated = HostApiDraftDeltaSchema.safeParse(normalized);
  if (!validated.success) {
    return {
      ok: false,
      error: validated.error.issues[0]?.message ?? 'Draft triage Host API không hợp lệ.',
    };
  }
  try {
    window.localStorage.setItem(
      getHostApiDraftStorageKey(branchId),
      JSON.stringify(validated.data),
    );
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Không thể lưu nháp Host API vào trình duyệt: ${err.message}`
          : 'Không thể lưu nháp Host API (có thể đầy bộ nhớ localStorage).',
    };
  }
}

export function clearHostApiDraft(branchId: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(getHostApiDraftStorageKey(branchId));
  } catch {
    // ignore storage removal errors
  }
}

export function extractTriageDelta(
  base: HostApiRegistryFile | null,
  current: HostApiRegistryFile,
  existingOrphans?: Record<string, HostApiTriage>,
): Record<string, HostApiTriage> {
  const baseMap = new Map<string, string>();
  for (const e of base?.entries ?? []) {
    baseMap.set(e.id.toLowerCase(), JSON.stringify(e.triage ?? null));
  }
  const currentKeys = new Set<string>();
  const delta: Record<string, HostApiTriage> = {};

  for (const e of current.entries) {
    const lower = e.id.toLowerCase();
    currentKeys.add(lower);
    const curJson = JSON.stringify(e.triage ?? null);
    const baseJson = baseMap.get(lower) ?? 'null';
    if (curJson !== baseJson && e.triage) {
      delta[lower] = e.triage;
    }
  }

  // Preserve orphan triage keys not present in base/current yet
  if (existingOrphans) {
    for (const key of Object.keys(existingOrphans)) {
      const lower = key.toLowerCase();
      if (FORBIDDEN_KEYS.has(lower) || currentKeys.has(lower)) continue;
      delta[lower] = existingOrphans[key];
    }
  }

  return delta;
}

export function applyHostApiDraftDelta(
  base: HostApiRegistryFile,
  delta: HostApiDraftDelta | null,
): HostApiRegistryFile;
export function applyHostApiDraftDelta(
  base: HostApiRegistryFile | null,
  delta: HostApiDraftDelta | null,
): HostApiRegistryFile | null;
export function applyHostApiDraftDelta(
  base: HostApiRegistryFile | null,
  delta: HostApiDraftDelta | null,
): HostApiRegistryFile | null {
  if (!base || !delta) return base;
  const triageMap = new Map<string, HostApiTriage>();
  for (const key of Object.keys(delta.triageById)) {
    const lower = key.toLowerCase();
    if (FORBIDDEN_KEYS.has(lower)) continue;
    triageMap.set(lower, delta.triageById[key]);
  }
  return {
    ...base,
    entries: base.entries.map((entry) => {
      const override = triageMap.get(entry.id.toLowerCase());
      return override ? { ...entry, triage: override } : entry;
    }),
  };
}

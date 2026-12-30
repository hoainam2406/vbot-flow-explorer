// src/core/codebaseAutoDraft.ts
import { createQuickFileEntryFromCodeRef } from './codebaseDraftStore';
import type { FlowCodeRefRecord } from './codebaseNavigatorEngine';
import type {
  CodebaseScanReport,
  ScannedSourceSymbol,
} from './codebaseScanClient';
import {
  isSafeCodebaseRelativePath,
  normalizeCodebasePath,
  type CodebaseFileEntry,
  type CodebasePlatform,
  type CodebaseRegistryFile,
  type CodebaseSymbol,
} from '../data/codebaseSchema';

export { isSafeCodebaseRelativePath };

export interface DraftMissingCodebaseInput {
  uncoveredRefs: ReadonlyArray<Pick<FlowCodeRefRecord, 'ref' | 'platform' | 'nodeIds'>>;
  registry: CodebaseRegistryFile;
  scanReport?: CodebaseScanReport | null;
}

export interface SkippedCodebaseDraft {
  ref: string;
  reason: string;
}

export interface DraftMissingCodebaseResult {
  entries: CodebaseFileEntry[];
  skipped: SkippedCodebaseDraft[];
}

function toCodebaseSymbols(discovered: ScannedSourceSymbol[]): CodebaseSymbol[] {
  return discovered.slice(0, 6).map((s) => ({
    name: s.name,
    kind: s.kind,
    role: `Khai báo ${s.kind} tại dòng ${s.line}`,
    lineHint: s.line,
  }));
}

function buildLookupKeys(rawPath: string): string[] {
  const norm = normalizeCodebasePath(rawPath);
  const stripped = norm.replace(/^(vbot-ios|vbot-android)\//, '');
  return norm === stripped ? [norm] : [norm, stripped];
}

export function draftMissingCodebaseEntries({
  uncoveredRefs,
  registry,
  scanReport,
}: DraftMissingCodebaseInput): DraftMissingCodebaseResult {
  const existingIds = new Set(registry.files.map((f) => f.id));
  const availableLayerIds = new Set(registry.layers.map((l) => l.id));

  const seenPaths = new Set<string>();
  const seenPlatformPaths = new Set<string>();
  for (const file of registry.files) {
    for (const key of buildLookupKeys(file.path)) {
      seenPaths.add(key);
      seenPlatformPaths.add(`${file.platform}::${key}`);
    }
  }

  const scanByNormRef = new Map<string, ScannedSourceSymbol[]>();
  for (const item of scanReport?.untrackedFlowRefs ?? []) {
    if (item.discoveredSymbols.length === 0) continue;
    for (const key of buildLookupKeys(item.ref)) {
      scanByNormRef.set(`${item.platform}::${key}`, item.discoveredSymbols);
      if (!scanByNormRef.has(key)) {
        scanByNormRef.set(key, item.discoveredSymbols);
      }
    }
  }

  const entries: CodebaseFileEntry[] = [];
  const skipped: SkippedCodebaseDraft[] = [];

  for (const rec of uncoveredRefs) {
    if (!isSafeCodebaseRelativePath(rec.ref)) {
      skipped.push({
        ref: rec.ref,
        reason: 'Đường dẫn không hợp lệ hoặc không an toàn (absolute/traversal/backslash/null).',
      });
      continue;
    }

    const cleanPath = rec.ref.trim();
    const keys = buildLookupKeys(cleanPath);
    const platform: CodebasePlatform | undefined = rec.platform;

    const alreadyPresent = keys.some((key) =>
      platform ? seenPlatformPaths.has(`${platform}::${key}`) || seenPaths.has(key) : seenPaths.has(key),
    );
    if (alreadyPresent) {
      skipped.push({
        ref: cleanPath,
        reason: 'Đã tồn tại trong danh mục hoặc trùng lặp trong batch.',
      });
      continue;
    }

    let discovered: ScannedSourceSymbol[] | undefined;
    for (const key of keys) {
      const hit =
        (platform ? scanByNormRef.get(`${platform}::${key}`) : undefined) ??
        scanByNormRef.get(key);
      if (hit) {
        discovered = hit;
        break;
      }
    }

    const entry = createQuickFileEntryFromCodeRef(cleanPath, {
      existingIds,
      availableLayerIds,
      platform,
      relatedNodeIds: rec.nodeIds ? [...rec.nodeIds] : [],
      symbols: discovered ? toCodebaseSymbols(discovered) : [],
    });

    existingIds.add(entry.id);
    for (const key of buildLookupKeys(entry.path)) {
      seenPaths.add(key);
      seenPlatformPaths.add(`${entry.platform}::${key}`);
    }
    entries.push(entry);
  }

  return { entries, skipped };
}

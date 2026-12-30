// src/core/omniSearchEngine.ts
import type { SearchHit } from '../composables/useSearch';
import type { CodebaseRegistryFile } from '../data/codebaseSchema';
import type { MiniAppRegistryRecord } from '../data/miniAppRegistrySchema';
import type { MiniAppUiComponentEntry } from '../data/miniAppUiSchema';
import type { SdkRegistryFile } from '../data/sdkSchema';

export type OmniSearchScope =
  | 'all'
  | 'command'
  | 'flow'
  | 'miniapp'
  | 'uikit'
  | 'sdk'
  | 'codebase';

export interface OmniSearchInput {
  query: string;
  allowTechMode: boolean;
  isMiniAppOnlyMode?: boolean;
  perGroupLimit?: number;
  searchFlowNodes?: (text: string) => SearchHit[];
  miniApps?: readonly MiniAppRegistryRecord[];
  uiComponents?: readonly MiniAppUiComponentEntry[];
  sdkRegistry?: SdkRegistryFile | null;
  codebaseRegistry?: CodebaseRegistryFile | null;
}

export interface OmniSearchMiniAppHit {
  kind: 'miniapp';
  appId: string;
  title: string;
  subtitle: string;
  category: string;
  lifecycle: string;
  score: number;
}

export interface OmniSearchUiHit {
  kind: 'uikit';
  componentId: string;
  title: string;
  subtitle: string;
  category: string;
  origin: string;
  score: number;
}

export interface OmniSearchSdkHit {
  kind: 'sdk';
  sdkId: string;
  matchType: 'package' | 'release';
  title: string;
  subtitle: string;
  platform: string;
  version: string;
  score: number;
}

export interface OmniSearchCodebaseHit {
  kind: 'codebase';
  matchType: 'file' | 'symbol' | 'playbook';
  tab: 'files' | 'playbooks';
  title: string;
  subtitle: string;
  fileId?: string;
  playbookId?: string;
  platform?: string;
  symbolName?: string;
  score: number;
}

export interface OmniSearchResults {
  scope: OmniSearchScope;
  text: string;
  flows: SearchHit[];
  miniapps: OmniSearchMiniAppHit[];
  uikit: OmniSearchUiHit[];
  sdks: OmniSearchSdkHit[];
  codebase: OmniSearchCodebaseHit[];
}

const DEFAULT_PER_GROUP_LIMIT = 6;

const PREFIX_MAP: ReadonlyArray<{ regex: RegExp; scope: OmniSearchScope }> = [
  { regex: /^@ma(?:\s+(.*))?$/i, scope: 'miniapp' },
  { regex: /^@ui(?:\s+(.*))?$/i, scope: 'uikit' },
  { regex: /^@sdk(?:\s+(.*))?$/i, scope: 'sdk' },
  { regex: /^@code(?:\s+(.*))?$/i, scope: 'codebase' },
];

export function parseOmniQuery(raw: string): { scope: OmniSearchScope; text: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { scope: 'all', text: '' };
  }
  if (trimmed.startsWith('>')) {
    return { scope: 'command', text: trimmed.slice(1).trim() };
  }
  for (const entry of PREFIX_MAP) {
    const match = trimmed.match(entry.regex);
    if (match) {
      return { scope: entry.scope, text: (match[1] ?? '').trim() };
    }
  }
  return { scope: 'all', text: trimmed };
}

function scoreField(value: string | undefined, needle: string): number {
  if (!value) return 0;
  const hay = value.toLowerCase();
  if (hay === needle) return 100;
  if (hay.startsWith(needle)) return 70;
  if (hay.includes(needle)) return 40;
  return 0;
}

function bestScore(fields: ReadonlyArray<string | undefined>, needle: string): number {
  if (!needle) return 40;
  let max = 0;
  for (const field of fields) {
    const s = scoreField(field, needle);
    if (s > max) max = s;
    if (max === 100) return 100;
  }
  return max;
}

function extractBasename(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const idx = normalized.lastIndexOf('/');
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

function sortAndLimit<T extends { score: number; title: string }>(
  items: T[],
  limit: number,
  tieBreaker?: (a: T, b: T) => number,
): T[] {
  if (limit <= 0) return [];
  items.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (tieBreaker) {
      const tb = tieBreaker(a, b);
      if (tb !== 0) return tb;
    }
    return a.title.localeCompare(b.title);
  });
  return items.slice(0, limit);
}

export function searchOmniWorkspace(input: OmniSearchInput): OmniSearchResults {
  const { scope, text } = parseOmniQuery(input.query);
  const limit = input.perGroupLimit ?? DEFAULT_PER_GROUP_LIMIT;
  const needle = text.toLowerCase();
  const miniAppOnly = input.isMiniAppOnlyMode === true;

  const empty: OmniSearchResults = {
    scope,
    text,
    flows: [],
    miniapps: [],
    uikit: [],
    sdks: [],
    codebase: [],
  };

  if (scope === 'command') {
    return empty;
  }

  // Unscoped blank query returns empty results.
  if (scope === 'all' && !needle) {
    return empty;
  }

  const allowInternal = !miniAppOnly;
  const canSearchTechDomains = input.allowTechMode;

  let flows: SearchHit[] = [];
  if (allowInternal && (scope === 'all' || scope === 'flow') && needle && input.searchFlowNodes) {
    flows = input.searchFlowNodes(text).slice(0, Math.max(0, limit));
  }

  let miniapps: OmniSearchMiniAppHit[] = [];
  if (
    canSearchTechDomains &&
    (scope === 'all' || scope === 'miniapp') &&
    input.miniApps &&
    input.miniApps.length > 0
  ) {
    const matched: OmniSearchMiniAppHit[] = [];
    for (const app of input.miniApps) {
      const score = bestScore(
        [app.id, app.nameVi, app.nameEn, app.category, app.repoName, app.owner],
        needle,
      );
      if (score > 0) {
        matched.push({
          kind: 'miniapp',
          appId: app.id,
          title: app.nameVi,
          subtitle: `${app.id} · v${app.version}`,
          category: app.category,
          lifecycle: app.lifecycle,
          score,
        });
      }
    }
    miniapps = sortAndLimit(matched, limit);
  }

  let uikit: OmniSearchUiHit[] = [];
  if (
    canSearchTechDomains &&
    (scope === 'all' || scope === 'uikit') &&
    input.uiComponents &&
    input.uiComponents.length > 0
  ) {
    const matched: OmniSearchUiHit[] = [];
    for (const comp of input.uiComponents) {
      const score = bestScore(
        [comp.id, comp.name, ...comp.exports, comp.importPath, comp.category, comp.description],
        needle,
      );
      if (score > 0) {
        matched.push({
          kind: 'uikit',
          componentId: comp.id,
          title: comp.name,
          subtitle: `${comp.importPath} · ${comp.description}`,
          category: comp.category,
          origin: comp.origin,
          score,
        });
      }
    }
    uikit = sortAndLimit(matched, limit);
  }

  let sdks: OmniSearchSdkHit[] = [];
  if (
    canSearchTechDomains &&
    allowInternal &&
    (scope === 'all' || scope === 'sdk') &&
    input.sdkRegistry?.sdks?.length
  ) {
    const matched: OmniSearchSdkHit[] = [];
    for (const sdk of input.sdkRegistry.sdks) {
      const pkgScore = bestScore([sdk.id, sdk.name, sdk.packageName, sdk.summary], needle);
      if (pkgScore > 0) {
        matched.push({
          kind: 'sdk',
          sdkId: sdk.id,
          matchType: 'package',
          title: sdk.name,
          subtitle: `${sdk.packageName} · ${sdk.summary}`,
          platform: sdk.platform,
          version: sdk.currentVersion,
          score: pkgScore,
        });
      }

      if (needle) {
        for (const rel of sdk.releases) {
          const relScore = bestScore([rel.version, rel.summary], needle);
          if (relScore > 0) {
            matched.push({
              kind: 'sdk',
              sdkId: sdk.id,
              matchType: 'release',
              title: `${sdk.name} v${rel.version}`,
              subtitle: rel.summary,
              platform: sdk.platform,
              version: rel.version,
              score: relScore,
            });
          }
        }
      }
    }
    sdks = sortAndLimit(matched, limit, (a, b) => {
      if (a.matchType === b.matchType) return 0;
      return a.matchType === 'package' ? -1 : 1;
    });
  }

  let codebase: OmniSearchCodebaseHit[] = [];
  if (
    canSearchTechDomains &&
    allowInternal &&
    (scope === 'all' || scope === 'codebase') &&
    input.codebaseRegistry
  ) {
    const matched: OmniSearchCodebaseHit[] = [];
    for (const file of input.codebaseRegistry.files) {
      const baseName = extractBasename(file.path);
      const fileScore = bestScore([file.id, baseName, file.path, file.responsibility], needle);
      if (fileScore > 0) {
        matched.push({
          kind: 'codebase',
          matchType: 'file',
          tab: 'files',
          title: baseName,
          subtitle: `${file.path} · ${file.responsibility}`,
          fileId: file.id,
          platform: file.platform,
          score: fileScore,
        });
      }

      if (needle) {
        for (const sym of file.symbols) {
          const symScore = bestScore([sym.name, sym.role], needle);
          if (symScore > 0) {
            matched.push({
              kind: 'codebase',
              matchType: 'symbol',
              tab: 'files',
              title: sym.name,
              subtitle: `${sym.kind} · ${file.path}`,
              fileId: file.id,
              platform: file.platform,
              symbolName: sym.name,
              score: symScore,
            });
          }
        }
      }
    }

    for (const pb of input.codebaseRegistry.playbooks) {
      const pbScore = bestScore([pb.id, pb.title, pb.summary, ...pb.keywords], needle);
      if (pbScore > 0) {
        matched.push({
          kind: 'codebase',
          matchType: 'playbook',
          tab: 'playbooks',
          title: pb.title,
          subtitle: pb.summary,
          playbookId: pb.id,
          score: pbScore,
        });
      }
    }

    const rank: Record<OmniSearchCodebaseHit['matchType'], number> = {
      file: 0,
      symbol: 1,
      playbook: 2,
    };
    codebase = sortAndLimit(matched, limit, (a, b) => rank[a.matchType] - rank[b.matchType]);
  }

  return {
    scope,
    text,
    flows,
    miniapps,
    uikit,
    sdks,
    codebase,
  };
}

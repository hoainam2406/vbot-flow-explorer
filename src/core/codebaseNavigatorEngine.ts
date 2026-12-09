// src/core/codebaseNavigatorEngine.ts
import { getNodeDisplayLabel } from './graphEngine';
import { PARITY_VERDICT_LABELS } from './parityAnalyzer';
import { detectCodeRefPlatform, type DevWorkspaceSettings } from './workspaceSettings';
import {
  normalizeCodebasePath,
  type CodebaseCriticality,
  type CodebaseDomain,
  type CodebaseFileEntry,
  type CodebaseLayer,
  type CodebasePlatform,
  type CodebaseRegistryFile,
  type CodebaseSymbolKind,
  type PlaybookCategory,
  type PlaybookStepPlatform,
  type TaskPlaybook,
} from '../data/codebaseSchema';
import type {
  FlowNodeData,
  MergedFlowDataset,
  ParityVerdict,
} from '../data/schema';

export const CODEBASE_PLATFORM_LABELS: Record<CodebasePlatform, string> = {
  ios: 'VBot iOS',
  android: 'VBot Android',
  sdk_ios: 'SDK iOS',
  sdk_android: 'SDK Android',
  sdk_web: 'SDK Web / MiniApp',
};

export const CODEBASE_DOMAIN_LABELS: Record<CodebaseDomain, string> = {
  app_core: 'App Core',
  auth: 'Xác thực & 2FA',
  calling: 'Gọi thoại & Chuyển tiếp',
  contacts: 'Danh bạ',
  miniapp: 'Mini App & Bridge',
  account: 'Tài khoản & Quyền OS',
  sdk: 'SDK Lõi',
};

export const CODEBASE_CRITICALITY_LABELS: Record<CodebaseCriticality, string> = {
  core: 'Cốt lõi (Rủi ro cao)',
  high: 'Quan trọng',
  normal: 'Tiêu chuẩn',
};

export const PLAYBOOK_CATEGORY_LABELS: Record<PlaybookCategory, string> = {
  api_data: 'API & Dữ liệu',
  miniapp_bridge: 'Mini App Bridge',
  ui_screen: 'Màn hình & Tab',
  calling_voip: 'Gọi thoại & VoIP',
  os_permission: 'Quyền OS',
  bugfix_parity: 'Xử lý Parity',
  sdk_upgrade: 'Nâng cấp SDK',
  feature: 'Tính năng chung',
};

export const SYMBOL_KIND_LABELS: Record<CodebaseSymbolKind, string> = {
  class: 'class',
  struct: 'struct',
  protocol: 'protocol',
  interface: 'interface',
  func: 'func',
  enum: 'enum',
  extension: 'ext',
  object: 'object',
};

export interface FlowParityAlert {
  nodeId: string;
  nodeLabel: string;
  code?: string;
  verdict: ParityVerdict;
  explanation: string;
  recommendation: string;
}

export interface FlowCodeRefRecord {
  ref: string;
  normalizedPath: string;
  platform: 'ios' | 'android';
  nodeIds: string[];
  nodeLabels: string[];
  parityAlerts: FlowParityAlert[];
  edgeCases: string[];
}

export interface CodebaseCoverageSummary {
  managedFileCount: number;
  managedSymbolCount: number;
  playbookCount: number;
  flowCodeRefTotal: number;
  flowClassifiedCount: number;
  flowUnclassifiedCount: number;
  coveragePercent: number;
  unclassifiedRefs: FlowCodeRefRecord[];
  byLayer: Array<{ layer: CodebaseLayer; fileCount: number; symbolCount: number }>;
  byPlatform: Record<CodebasePlatform, number>;
}

export interface TaskQueryInput {
  query?: string;
  playbookId?: string;
  platform?: 'all' | 'ios' | 'android' | 'both';
  domain?: CodebaseDomain | 'all';
}

export type TargetMatchReason =
  | 'playbook'
  | 'direct_match'
  | 'counterpart'
  | 'dependency'
  | 'flow_unclassified';

export interface NavTargetFile {
  key: string;
  managed: boolean;
  fileId?: string;
  platform: CodebasePlatform;
  path: string;
  layerId: string;
  layerName: string;
  layerOrder: number;
  domain: CodebaseDomain;
  criticality: CodebaseCriticality;
  responsibility: string;
  whenToEdit: string;
  symbols: CodebaseFileEntry['symbols'];
  pitfalls: string[];
  relatedNodeIds: Array<{ id: string; label: string }>;
  matchReason: TargetMatchReason;
  score: number;
}

export interface NavActionStep {
  order: number;
  title: string;
  action: string;
  platform: PlaybookStepPlatform;
  targetFiles: Array<{
    fileId?: string;
    path: string;
    platform: CodebasePlatform;
    symbols: string[];
  }>;
  patternExample?: string;
  verifyHint?: string;
}

export interface TaskNavigationPlan {
  query: string;
  platformFilter: 'all' | 'ios' | 'android' | 'both';
  domainFilter: CodebaseDomain | 'all';
  mode: 'playbook' | 'synthesized' | 'overview';
  title: string;
  summary: string;
  primaryPlaybook: TaskPlaybook | null;
  alternativePlaybooks: TaskPlaybook[];
  touchedLayers: CodebaseLayer[];
  riskLevel: CodebaseCriticality;
  targets: {
    ios: NavTargetFile[];
    android: NavTargetFile[];
    sdk: NavTargetFile[];
  };
  steps: NavActionStep[];
  guardrails: string[];
  checklist: string[];
  parityAlerts: FlowParityAlert[];
  relatedNodes: Array<{ id: string; label: string }>;
}

export function normalizeVietnameseQuery(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

export function tokenizeSearchText(input: string): string[] {
  if (!input.trim()) return [];
  const expanded = input
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[/_.:+\-()[\]{},;!?]+/g, ' ');
  const normalized = normalizeVietnameseQuery(expanded);
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const part of normalized.split(/\s+/)) {
    const t = part.trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    tokens.push(t);
  }
  return tokens;
}

function collectAllDatasetNodes(dataset: MergedFlowDataset): Map<string, FlowNodeData> {
  const map = new Map<string, FlowNodeData>();
  map.set(dataset.rootNode.id, dataset.rootNode);
  for (const branch of dataset.branches) {
    map.set(branch.id, branch);
  }
  for (const sub of Object.values(dataset.subtreesByParentId)) {
    for (const node of sub.nodes) {
      map.set(node.id, node);
    }
  }
  return map;
}

function extractNodeEdgeCases(node: FlowNodeData): string[] {
  const out = new Set<string>(node.techDetail?.edgeCases ?? []);
  for (const item of node.techDetail?.byPlatform?.ios?.edgeCases ?? []) out.add(item);
  for (const item of node.techDetail?.byPlatform?.android?.edgeCases ?? []) out.add(item);
  return [...out];
}

export function collectFlowCodeRefsIndex(dataset: MergedFlowDataset): FlowCodeRefRecord[] {
  const nodesMap = collectAllDatasetNodes(dataset);
  const byRef = new Map<
    string,
    {
      ref: string;
      normalizedPath: string;
      platform: 'ios' | 'android';
      nodeIds: Set<string>;
      nodeLabels: Set<string>;
      parityByNode: Map<string, FlowParityAlert>;
      edgeCases: Set<string>;
    }
  >();

  for (const node of nodesMap.values()) {
    const nodeLabel = getNodeDisplayLabel(node, 'tech');
    const refs: Array<{ ref: string; platform: 'ios' | 'android' }> = [];

    for (const ref of node.techDetail?.codeRefs ?? []) {
      refs.push({ ref, platform: detectCodeRefPlatform(ref) });
    }
    for (const ref of node.techDetail?.byPlatform?.ios?.codeRefs ?? []) {
      refs.push({ ref, platform: 'ios' });
    }
    for (const ref of node.techDetail?.byPlatform?.android?.codeRefs ?? []) {
      refs.push({ ref, platform: 'android' });
    }

    const pa = node.techDetail?.parityAssessment;
    const hasAlert = pa && (pa.verdict === 'action_needed' || pa.verdict === 'logic_diff');
    const edgeCases = extractNodeEdgeCases(node);

    for (const item of refs) {
      const cleanRef = item.ref.trim();
      if (!cleanRef) continue;
      const norm = normalizeCodebasePath(cleanRef);
      const key = `${item.platform}::${norm}`;
      let rec = byRef.get(key);
      if (!rec) {
        rec = {
          ref: cleanRef,
          normalizedPath: norm,
          platform: item.platform,
          nodeIds: new Set(),
          nodeLabels: new Set(),
          parityByNode: new Map(),
          edgeCases: new Set(),
        };
        byRef.set(key, rec);
      }
      rec.nodeIds.add(node.id);
      rec.nodeLabels.add(nodeLabel);
      for (const ec of edgeCases) rec.edgeCases.add(ec);
      if (hasAlert && pa) {
        rec.parityByNode.set(node.id, {
          nodeId: node.id,
          nodeLabel,
          code: pa.code,
          verdict: pa.verdict,
          explanation: pa.explanation,
          recommendation: pa.recommendation,
        });
      }
    }
  }

  return [...byRef.values()]
    .map((r) => ({
      ref: r.ref,
      normalizedPath: r.normalizedPath,
      platform: r.platform,
      nodeIds: [...r.nodeIds],
      nodeLabels: [...r.nodeLabels],
      parityAlerts: [...r.parityByNode.values()],
      edgeCases: [...r.edgeCases],
    }))
    .sort((a, b) => b.nodeIds.length - a.nodeIds.length || a.ref.localeCompare(b.ref));
}

function buildManagedPathLookup(files: CodebaseFileEntry[]): Map<string, CodebaseFileEntry> {
  const map = new Map<string, CodebaseFileEntry>();
  for (const file of files) {
    const norm = normalizeCodebasePath(file.path);
    map.set(norm, file);
    const stripped = norm.replace(/^(vbot-ios|vbot-android)\//, '');
    if (!map.has(stripped)) {
      map.set(stripped, file);
    }
  }
  return map;
}

export function computeCodebaseCoverage(
  registry: CodebaseRegistryFile,
  dataset: MergedFlowDataset,
): CodebaseCoverageSummary {
  const flowRefs = collectFlowCodeRefsIndex(dataset);
  const managedLookup = buildManagedPathLookup(registry.files);

  const unclassifiedRefs: FlowCodeRefRecord[] = [];
  let flowClassifiedCount = 0;

  for (const rec of flowRefs) {
    const stripped = rec.normalizedPath.replace(/^(vbot-ios|vbot-android)\//, '');
    if (managedLookup.has(rec.normalizedPath) || managedLookup.has(stripped)) {
      flowClassifiedCount += 1;
    } else {
      unclassifiedRefs.push(rec);
    }
  }

  const managedSymbolCount = registry.files.reduce((sum, f) => sum + f.symbols.length, 0);
  const byPlatform: Record<CodebasePlatform, number> = {
    ios: 0,
    android: 0,
    sdk_ios: 0,
    sdk_android: 0,
    sdk_web: 0,
  };
  const layerCounts = new Map<string, { fileCount: number; symbolCount: number }>();

  for (const f of registry.files) {
    byPlatform[f.platform] += 1;
    const prev = layerCounts.get(f.layerId) ?? { fileCount: 0, symbolCount: 0 };
    prev.fileCount += 1;
    prev.symbolCount += f.symbols.length;
    layerCounts.set(f.layerId, prev);
  }

  const byLayer = [...registry.layers]
    .sort((a, b) => a.order - b.order)
    .map((layer) => ({
      layer,
      fileCount: layerCounts.get(layer.id)?.fileCount ?? 0,
      symbolCount: layerCounts.get(layer.id)?.symbolCount ?? 0,
    }));

  const flowCodeRefTotal = flowRefs.length;
  const coveragePercent =
    flowCodeRefTotal === 0 ? 100 : Math.round((flowClassifiedCount / flowCodeRefTotal) * 100);

  return {
    managedFileCount: registry.files.length,
    managedSymbolCount,
    playbookCount: registry.playbooks.length,
    flowCodeRefTotal,
    flowClassifiedCount,
    flowUnclassifiedCount: unclassifiedRefs.length,
    coveragePercent,
    unclassifiedRefs,
    byLayer,
    byPlatform,
  };
}

function matchesPlatformFilter(
  platform: CodebasePlatform,
  filter: 'all' | 'ios' | 'android' | 'both',
): boolean {
  if (filter === 'all' || filter === 'both') return true;
  if (filter === 'ios') return platform === 'ios' || platform === 'sdk_ios' || platform === 'sdk_web';
  return platform === 'android' || platform === 'sdk_android' || platform === 'sdk_web';
}

function scoreTextMatch(
  queryNorm: string,
  queryTokens: string[],
  fields: Array<{ text: string; weight: number }>,
): number {
  if (!queryNorm) return 0;
  let score = 0;
  for (const field of fields) {
    if (!field.text) continue;
    const normField = normalizeVietnameseQuery(field.text);
    if (normField.includes(queryNorm)) {
      score += field.weight * 3;
      continue;
    }
    if (queryTokens.length === 0) continue;
    let tokenHits = 0;
    const fieldTokens = new Set(tokenizeSearchText(field.text));
    for (const qt of queryTokens) {
      if (fieldTokens.has(qt) || normField.includes(qt)) {
        tokenHits += 1;
      }
    }
    if (tokenHits > 0) {
      score += field.weight * (tokenHits / queryTokens.length) * 2;
    }
  }
  return score;
}

function scorePlaybook(
  pb: TaskPlaybook,
  queryNorm: string,
  queryTokens: string[],
): number {
  let score = scoreTextMatch(queryNorm, queryTokens, [
    { text: pb.title, weight: 10 },
    { text: pb.keywords.join(' '), weight: 9 },
    { text: pb.summary, weight: 5 },
    { text: pb.steps.map((s) => `${s.title} ${s.action}`).join(' '), weight: 4 },
  ]);

  // Require stronger overlap when query is a multi-token identifier (e.g. UnclassifiedCallHelper)
  if (queryTokens.length >= 2) {
    const combinedNorm = normalizeVietnameseQuery(
      `${pb.title} ${pb.keywords.join(' ')} ${pb.summary}`,
    );
    const combinedTokens = new Set(tokenizeSearchText(`${pb.title} ${pb.keywords.join(' ')} ${pb.summary}`));
    let distinctHits = 0;
    for (const qt of queryTokens) {
      if (combinedTokens.has(qt)) {
        distinctHits += 1;
      }
    }
    if (distinctHits < 2 && !combinedNorm.includes(queryNorm)) {
      score = Math.min(score, 4);
    }
  }

  return score;
}

function scoreManagedFile(
  file: CodebaseFileEntry,
  queryNorm: string,
  queryTokens: string[],
): number {
  return scoreTextMatch(queryNorm, queryTokens, [
    { text: file.path, weight: 8 },
    { text: file.symbols.map((s) => `${s.name} ${s.role}`).join(' '), weight: 9 },
    { text: file.whenToEdit, weight: 7 },
    { text: file.responsibility, weight: 6 },
    { text: file.pitfalls.join(' '), weight: 3 },
  ]);
}

function computeCriticalityRank(c: CodebaseCriticality): number {
  if (c === 'core') return 3;
  if (c === 'high') return 2;
  return 1;
}

function maxCriticality(a: CodebaseCriticality, b: CodebaseCriticality): CodebaseCriticality {
  return computeCriticalityRank(a) >= computeCriticalityRank(b) ? a : b;
}

export function buildTaskNavigationPlan(
  registry: CodebaseRegistryFile,
  dataset: MergedFlowDataset,
  input: TaskQueryInput,
): TaskNavigationPlan {
  const query = (input.query ?? '').trim();
  const queryNorm = normalizeVietnameseQuery(query);
  const queryTokens = tokenizeSearchText(query);
  const platformFilter = input.platform ?? 'all';
  const domainFilter = input.domain ?? 'all';

  const layerById = new Map(registry.layers.map((l) => [l.id, l]));
  const fileById = new Map(registry.files.map((f) => [f.id, f]));
  const nodesMap = collectAllDatasetNodes(dataset);
  const flowRefs = collectFlowCodeRefsIndex(dataset);
  const managedLookup = buildManagedPathLookup(registry.files);

  const scoredPlaybooks = registry.playbooks
    .filter((pb) => {
      if (platformFilter === 'ios') return pb.platforms.includes('ios');
      if (platformFilter === 'android') return pb.platforms.includes('android');
      return true;
    })
    .map((pb) => ({
      playbook: pb,
      score: queryNorm ? scorePlaybook(pb, queryNorm, queryTokens) : 0,
    }))
    .sort((a, b) => b.score - a.score);

  let primaryPlaybook: TaskPlaybook | null = null;
  if (input.playbookId) {
    primaryPlaybook = registry.playbooks.find((p) => p.id === input.playbookId) ?? null;
  } else if (queryNorm && scoredPlaybooks[0] && scoredPlaybooks[0].score >= 6) {
    primaryPlaybook = scoredPlaybooks[0].playbook;
  }

  const alternativePlaybooks = scoredPlaybooks
    .filter((item) => item.playbook.id !== primaryPlaybook?.id && (queryNorm ? item.score >= 3 : true))
    .slice(0, 3)
    .map((item) => item.playbook);

  const targetMap = new Map<string, NavTargetFile>();

  const registerManagedTarget = (
    file: CodebaseFileEntry,
    reason: TargetMatchReason,
    score: number,
  ) => {
    if (!matchesPlatformFilter(file.platform, platformFilter)) return;
    if (domainFilter !== 'all' && file.domain !== domainFilter && !primaryPlaybook) return;

    const existing = targetMap.get(file.id);
    if (existing) {
      if (score > existing.score) {
        existing.score = score;
      }
      if (reason === 'playbook' || (reason === 'direct_match' && existing.matchReason !== 'playbook')) {
        existing.matchReason = reason;
      }
      return;
    }

    const layer = layerById.get(file.layerId);
    const relatedNodes = file.relatedNodeIds
      .map((id) => {
        const node = nodesMap.get(id);
        return node ? { id, label: getNodeDisplayLabel(node, 'tech') } : null;
      })
      .filter((x): x is { id: string; label: string } => Boolean(x));

    targetMap.set(file.id, {
      key: file.id,
      managed: true,
      fileId: file.id,
      platform: file.platform,
      path: file.path,
      layerId: file.layerId,
      layerName: layer?.name ?? file.layerId,
      layerOrder: layer?.order ?? 99,
      domain: file.domain,
      criticality: file.criticality,
      responsibility: file.responsibility,
      whenToEdit: file.whenToEdit,
      symbols: file.symbols,
      pitfalls: file.pitfalls,
      relatedNodeIds: relatedNodes,
      matchReason: reason,
      score,
    });
  };

  if (primaryPlaybook) {
    for (const step of primaryPlaybook.steps) {
      for (const fid of step.targetFileIds) {
        const f = fileById.get(fid);
        if (f) registerManagedTarget(f, 'playbook', 100);
      }
    }
  }

  if (queryNorm) {
    const scoredFiles = registry.files
      .map((file) => ({
        file,
        score: scoreManagedFile(file, queryNorm, queryTokens),
      }))
      .filter((item) => item.score >= 4)
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);

    for (const item of scoredFiles) {
      registerManagedTarget(item.file, 'direct_match', item.score);
    }
  } else if (!primaryPlaybook) {
    // Overview mode: show core architectural files filtered by platform/domain
    const coreFiles = registry.files
      .filter((f) => {
        if (!matchesPlatformFilter(f.platform, platformFilter)) return false;
        if (domainFilter !== 'all' && f.domain !== domainFilter) return false;
        return f.criticality === 'core' || domainFilter !== 'all';
      })
      .slice(0, 12);
    for (const f of coreFiles) {
      registerManagedTarget(f, 'direct_match', computeCriticalityRank(f.criticality) * 10);
    }
  }

  // Expand counterpart iOS <-> Android & direct dependencies
  const seedFileIds = [...targetMap.keys()];
  for (const fid of seedFileIds) {
    const f = fileById.get(fid);
    if (!f) continue;
    for (const cid of f.counterpartFileIds) {
      const cf = fileById.get(cid);
      if (cf) registerManagedTarget(cf, 'counterpart', 40);
    }
    for (const did of f.dependsOnFileIds) {
      const df = fileById.get(did);
      if (df) registerManagedTarget(df, 'dependency', 25);
    }
  }

  // Supplement with unclassified Flow codeRefs matching the query
  if (queryNorm) {
    const matchedFlowRefs: Array<{ rec: FlowCodeRefRecord; score: number }> = [];
    for (const rec of flowRefs) {
      const stripped = rec.normalizedPath.replace(/^(vbot-ios|vbot-android)\//, '');
      if (managedLookup.has(rec.normalizedPath) || managedLookup.has(stripped)) continue;
      if (!matchesPlatformFilter(rec.platform, platformFilter)) continue;
      const score = scoreTextMatch(queryNorm, queryTokens, [
        { text: rec.ref, weight: 8 },
        { text: rec.nodeLabels.join(' '), weight: 6 },
      ]);
      if (score >= 5) {
        matchedFlowRefs.push({ rec, score });
      }
    }
    matchedFlowRefs
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .forEach(({ rec, score }) => {
        const key = `flow::${rec.platform}::${rec.normalizedPath}`;
        targetMap.set(key, {
          key,
          managed: false,
          platform: rec.platform,
          path: rec.ref,
          layerId: 'unclassified',
          layerName: 'Từ Flow (Chưa chuẩn hóa)',
          layerOrder: 99,
          domain: 'app_core',
          criticality: 'normal',
          responsibility: `Xuất hiện trong ${rec.nodeIds.length} node của sơ đồ luồng.`,
          whenToEdit: `Xem ngữ cảnh chi tiết tại các node: ${rec.nodeLabels.slice(0, 3).join(', ')}.`,
          symbols: [],
          pitfalls: rec.edgeCases.slice(0, 3),
          relatedNodeIds: rec.nodeIds.map((id, idx) => ({
            id,
            label: rec.nodeLabels[idx] ?? id,
          })),
          matchReason: 'flow_unclassified',
          score,
        });
      });
  }

  const allTargets = [...targetMap.values()].sort(
    (a, b) => a.layerOrder - b.layerOrder || b.score - a.score || a.path.localeCompare(b.path),
  );

  const targets = {
    ios: allTargets.filter((t) => t.platform === 'ios'),
    android: allTargets.filter((t) => t.platform === 'android'),
    sdk: allTargets.filter(
      (t) => t.platform === 'sdk_ios' || t.platform === 'sdk_android' || t.platform === 'sdk_web',
    ),
  };

  // Build ordered action steps
  let steps: NavActionStep[] = [];
  if (primaryPlaybook) {
    steps = [...primaryPlaybook.steps]
      .sort((a, b) => a.order - b.order)
      .filter((s) => {
        if (platformFilter === 'ios') return s.platform !== 'android';
        if (platformFilter === 'android') return s.platform !== 'ios';
        return true;
      })
      .map((s, idx) => ({
        order: idx + 1,
        title: s.title,
        action: s.action,
        platform: s.platform,
        targetFiles: s.targetFileIds
          .map((fid) => fileById.get(fid))
          .filter((f): f is CodebaseFileEntry => Boolean(f))
          .map((f) => ({
            fileId: f.id,
            path: f.path,
            platform: f.platform,
            symbols: s.targetSymbols.filter((sym) =>
              f.symbols.some((fs) => fs.name === sym),
            ),
          })),
        patternExample: s.patternExample,
        verifyHint: s.verifyHint,
      }));
  } else if (allTargets.length > 0) {
    // Synthesize ordered steps grouped by layer order
    const byLayer = new Map<string, NavTargetFile[]>();
    for (const t of allTargets) {
      const list = byLayer.get(t.layerId) ?? [];
      list.push(t);
      byLayer.set(t.layerId, list);
    }
    const orderedGroups = [...byLayer.entries()].sort(
      (a, b) => (a[1][0]?.layerOrder ?? 99) - (b[1][0]?.layerOrder ?? 99),
    );
    steps = orderedGroups.map(([layerId, files], idx) => {
      const layer = layerById.get(layerId);
      const hasIos = files.some((f) => f.platform === 'ios' || f.platform === 'sdk_ios');
      const hasAndroid = files.some((f) => f.platform === 'android' || f.platform === 'sdk_android');
      const stepPlatform: PlaybookStepPlatform =
        hasIos && hasAndroid ? 'both' : hasAndroid ? 'android' : 'ios';
      return {
        order: idx + 1,
        title: `Xử lý tầng ${layer?.name ?? files[0].layerName}`,
        action: files
          .slice(0, 3)
          .map((f) => `${f.path.split('/').pop()}: ${f.whenToEdit}`)
          .join(' · '),
        platform: stepPlatform,
        targetFiles: files.map((f) => ({
          fileId: f.fileId,
          path: f.path,
          platform: f.platform,
          symbols: f.symbols.slice(0, 3).map((s) => s.name),
        })),
      };
    });
    steps.push({
      order: steps.length + 1,
      title: 'Kiểm tra đối ứng iOS ↔ Android & Parity',
      action:
        'Đối chiếu payload, tên sự kiện và xử lý lỗi biên trên cả iOS và Android trước khi hoàn tất.',
      platform: platformFilter === 'ios' || platformFilter === 'android' ? platformFilter : 'both',
      targetFiles: [],
      verifyHint: 'Kiểm tra các cảnh báo Parity & Guardrails bên dưới.',
    });
  }

  // Collect touched layers, risk level, guardrails, parity alerts, related nodes
  const touchedLayerIds = new Set(
    allTargets.filter((t) => t.managed).map((t) => t.layerId),
  );
  const touchedLayers = registry.layers
    .filter((l) => touchedLayerIds.has(l.id))
    .sort((a, b) => a.order - b.order);

  let riskLevel: CodebaseCriticality = 'normal';
  for (const t of allTargets) {
    riskLevel = maxCriticality(riskLevel, t.criticality);
  }

  const relatedNodeMap = new Map<string, string>();
  const addNodeRef = (id: string) => {
    const node = nodesMap.get(id);
    if (node) relatedNodeMap.set(id, getNodeDisplayLabel(node, 'tech'));
  };
  for (const id of primaryPlaybook?.relatedNodeIds ?? []) addNodeRef(id);
  for (const t of allTargets) {
    for (const n of t.relatedNodeIds) relatedNodeMap.set(n.id, n.label);
  }

  const parityAlertMap = new Map<string, FlowParityAlert>();
  const guardrailsSet = new Set<string>(primaryPlaybook?.guardrails ?? []);
  for (const t of allTargets) {
    for (const p of t.pitfalls) guardrailsSet.add(p);
  }
  for (const nodeId of relatedNodeMap.keys()) {
    const node = nodesMap.get(nodeId);
    if (!node) continue;
    for (const ec of extractNodeEdgeCases(node)) {
      if (guardrailsSet.size < 12) guardrailsSet.add(ec);
    }
    const pa = node.techDetail?.parityAssessment;
    if (pa && (pa.verdict === 'action_needed' || pa.verdict === 'logic_diff')) {
      parityAlertMap.set(node.id, {
        nodeId: node.id,
        nodeLabel: getNodeDisplayLabel(node, 'tech'),
        code: pa.code,
        verdict: pa.verdict,
        explanation: pa.explanation,
        recommendation: pa.recommendation,
      });
    }
  }

  const checklist =
    primaryPlaybook?.checklist && primaryPlaybook.checklist.length > 0
      ? primaryPlaybook.checklist
      : [
          'Đã kiểm tra tác động lên file đối ứng giữa iOS và Android.',
          'Đã xác minh các trường hợp biên (mất mạng, từ chối quyền, background/killed).',
        ];

  const mode: TaskNavigationPlan['mode'] = primaryPlaybook
    ? 'playbook'
    : queryNorm
      ? 'synthesized'
      : 'overview';

  const title = primaryPlaybook
    ? primaryPlaybook.title
    : query
      ? `Lộ trình thực hiện: "${query}"`
      : 'Tổng quan Kiến trúc Mã nguồn VBot';

  const summary = primaryPlaybook
    ? primaryPlaybook.summary
    : query
      ? allTargets.length > 0
        ? `Tìm thấy ${allTargets.length} file liên quan (bao gồm file đối ứng iOS ↔ Android & phụ thuộc) qua ${touchedLayers.length || 1} tầng kiến trúc.`
        : 'Chưa khớp file nào trong danh mục hiện tại. Bạn có thể thử từ khóa khác hoặc chọn một Playbook mẫu ở trên.'
      : `Đang quản lý ${registry.files.length} file cốt lõi qua ${registry.layers.length} tầng kiến trúc và ${registry.playbooks.length} Task Playbook chuẩn.`;

  return {
    query,
    platformFilter,
    domainFilter,
    mode,
    title,
    summary,
    primaryPlaybook,
    alternativePlaybooks,
    touchedLayers,
    riskLevel,
    targets,
    steps,
    guardrails: [...guardrailsSet],
    checklist,
    parityAlerts: [...parityAlertMap.values()],
    relatedNodes: [...relatedNodeMap.entries()].map(([id, label]) => ({ id, label })),
  };
}

function formatTargetPathWithLocal(
  path: string,
  platform: CodebasePlatform,
  settings?: DevWorkspaceSettings,
): string {
  if (!settings) return `\`${path}\``;
  const isAndroid = platform === 'android' || platform === 'sdk_android';
  const base = (isAndroid ? settings.localAndroidRepoPath : settings.localIosRepoPath).trim().replace(/\/+$/, '');
  if (!base) return `\`${path}\``;
  let rel = path.trim().replace(/^\/+/, '');
  if (base.endsWith('/VBot-Android') && rel.startsWith('VBot-Android/')) {
    rel = rel.slice('VBot-Android/'.length);
  } else if (base.endsWith('/VBot-iOS') && rel.startsWith('VBot-iOS/')) {
    rel = rel.slice('VBot-iOS/'.length);
  }
  return `\`${path}\` → \`${base}/${rel}\``;
}

export function exportTaskPlanMarkdown(
  plan: TaskNavigationPlan,
  settings?: DevWorkspaceSettings,
): string {
  const lines: string[] = [
    `# Kế hoạch Thực thi — ${plan.title}`,
    '',
    `- **Chế độ:** ${plan.mode === 'playbook' ? 'Playbook chuẩn' : plan.mode === 'synthesized' ? 'Tổng hợp theo từ khóa' : 'Tổng quan kiến trúc'}`,
    `- **Mức độ rủi ro:** ${CODEBASE_CRITICALITY_LABELS[plan.riskLevel]}`,
    `- **Tóm tắt:** ${plan.summary}`,
    '',
    '## 1. Ở đâu cần sửa (Target Files & Symbols)',
  ];

  const appendGroup = (heading: string, list: NavTargetFile[]) => {
    if (list.length === 0) return;
    lines.push('', `### ${heading}`);
    for (const item of list) {
      const syms =
        item.symbols.length > 0
          ? ` · Symbols: ${item.symbols.map((s) => `\`${s.name}\``).join(', ')}`
          : '';
      lines.push(
        `- **[${item.layerName}]** ${formatTargetPathWithLocal(item.path, item.platform, settings)}${syms}`,
      );
      lines.push(`  - *Khi nào sửa:* ${item.whenToEdit}`);
    }
  };

  appendGroup('VBot iOS', plan.targets.ios);
  appendGroup('VBot Android', plan.targets.android);
  appendGroup('SDK Lõi', plan.targets.sdk);

  if (plan.steps.length > 0) {
    lines.push('', '## 2. Làm gì (Thứ tự các bước)');
    for (const step of plan.steps) {
      lines.push(`${step.order}. **${step.title}** _(${step.platform})_`);
      lines.push(`   - ${step.action}`);
      if (step.targetFiles.length > 0) {
        lines.push(
          `   - File: ${step.targetFiles.map((tf) => `\`${tf.path}\``).join(', ')}`,
        );
      }
      if (step.verifyHint) {
        lines.push(`   - *Verify:* ${step.verifyHint}`);
      }
    }
  }

  if (plan.guardrails.length > 0) {
    lines.push('', '## 3. Quy ước bắt buộc & Cạm bẫy (Guardrails)');
    for (const g of plan.guardrails) {
      lines.push(`- ${g}`);
    }
  }

  if (plan.parityAlerts.length > 0) {
    lines.push('', '## 4. Cảnh báo chênh lệch iOS ↔ Android (Parity)');
    for (const pa of plan.parityAlerts) {
      lines.push(
        `- **${pa.code ? `[${pa.code}] ` : ''}${pa.nodeLabel}** (${PARITY_VERDICT_LABELS[pa.verdict]}): ${pa.explanation} → *Khuyến nghị:* ${pa.recommendation}`,
      );
    }
  }

  if (plan.checklist.length > 0) {
    lines.push('', '## 5. Checklist trước khi hoàn tất');
    for (const c of plan.checklist) {
      lines.push(`- [ ] ${c}`);
    }
  }

  return lines.join('\n');
}

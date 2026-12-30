// src/core/crossEntityImpactEngine.ts
import { getNodeDisplayLabel } from './graphEngine';
import type { VbotWorkPriority, VbotWorkTaskDraft } from './vbotWorkTemplates';
import {
  normalizeCodebasePath,
  type CodebaseFileEntry,
  type CodebaseRegistryFile,
  type TaskPlaybook,
} from '../data/codebaseSchema';
import type {
  MiniAppRegistryFile,
  MiniAppRegistryRecord,
} from '../data/miniAppRegistrySchema';
import type { FlowNodeData, MergedFlowDataset, Scenario } from '../data/schema';
import type { SdkPackage, SdkRegistryFile } from '../data/sdkSchema';

export interface CrossEntityImpactInput {
  query: string;
  dataset: MergedFlowDataset;
  sdkRegistry?: SdkRegistryFile | null;
  miniAppRegistry?: MiniAppRegistryFile | null;
  codebaseRegistry?: CodebaseRegistryFile | null;
  /** When true, only seed Pass 1 from SDK packages matching query (for the SDK axis filter). */
  sdkOnly?: boolean;
}

export interface CrossEntityImpactResult {
  query: string;
  sdks: SdkPackage[];
  miniApps: MiniAppRegistryRecord[];
  codebaseFiles: CodebaseFileEntry[];
  playbooks: TaskPlaybook[];
  flowNodes: FlowNodeData[];
  scenarios: Array<{ scenario: Scenario; parentId: string }>;
}

const SEMVER_TAG_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;
const MINI_APP_ID_TOKEN_RE = /vb-ma-[a-z0-9-]+/g;

function parseVersionTag(raw: string): {
  major: number;
  minor: number;
  patch: number;
  prerelease: string;
} | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = SEMVER_TAG_RE.exec(trimmed);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? '',
  };
}

/**
 * Safely compares semver versions (e.g. "1.3.3") and commit-tagged versions
 * (e.g. "0.1.0-31a4302") without throwing. Falls back to lexical compare for
 * arbitrary tags and returns null if either input is empty.
 */
export function compareVersionTags(
  a?: string | null,
  b?: string | null,
): number | null {
  if (!a || !b) return null;
  const left = a.trim();
  const right = b.trim();
  if (!left || !right) return null;
  if (left === right) return 0;

  const parsedA = parseVersionTag(left);
  const parsedB = parseVersionTag(right);
  if (parsedA && parsedB) {
    if (parsedA.major !== parsedB.major) {
      return parsedA.major > parsedB.major ? 1 : -1;
    }
    if (parsedA.minor !== parsedB.minor) {
      return parsedA.minor > parsedB.minor ? 1 : -1;
    }
    if (parsedA.patch !== parsedB.patch) {
      return parsedA.patch > parsedB.patch ? 1 : -1;
    }
    if (parsedA.prerelease === parsedB.prerelease) return 0;
    if (!parsedA.prerelease) return 1;
    if (!parsedB.prerelease) return -1;
    return parsedA.prerelease.localeCompare(parsedB.prerelease);
  }

  return left.toLowerCase().localeCompare(right.toLowerCase());
}

function collectDatasetGraph(dataset: MergedFlowDataset): {
  nodeMap: Map<string, FlowNodeData>;
  scenarios: Array<{ scenario: Scenario; parentId: string }>;
} {
  const nodeMap = new Map<string, FlowNodeData>();
  const scenarios: Array<{ scenario: Scenario; parentId: string }> = [];
  const visitedSubtrees = new Set<string>();

  const registerNode = (node: FlowNodeData) => {
    if (!nodeMap.has(node.id)) {
      nodeMap.set(node.id, node);
    }
  };

  const walkSubtree = (parentId: string) => {
    if (visitedSubtrees.has(parentId)) return;
    visitedSubtrees.add(parentId);
    const sub = dataset.subtreesByParentId[parentId];
    if (!sub) return;
    for (const scenario of sub.scenarios ?? []) {
      scenarios.push({ scenario, parentId });
    }
    for (const child of sub.nodes) {
      registerNode(child);
      walkSubtree(child.id);
    }
  };

  registerNode(dataset.rootNode);
  for (const branch of dataset.branches) {
    registerNode(branch);
    walkSubtree(branch.id);
  }
  for (const parentId of Object.keys(dataset.subtreesByParentId)) {
    walkSubtree(parentId);
  }

  return { nodeMap, scenarios };
}

function includesQuery(value: string | undefined | null, q: string): boolean {
  return Boolean(value && value.toLowerCase().includes(q));
}

function arrayIncludesQuery(values: readonly string[] | undefined, q: string): boolean {
  return Boolean(values && values.some((item) => includesQuery(item, q)));
}

function extractNodeCodeRefs(node: FlowNodeData): string[] {
  const refs = new Set<string>();
  const detail = node.techDetail;
  if (!detail) return [];
  for (const ref of detail.codeRefs ?? []) refs.add(ref);
  for (const ref of detail.byPlatform?.ios?.codeRefs ?? []) refs.add(ref);
  for (const ref of detail.byPlatform?.android?.codeRefs ?? []) refs.add(ref);
  return [...refs];
}

function extractNodeMiniAppIds(node: FlowNodeData): string[] {
  const raw = node.techDetail?.miniAppBridge?.miniAppId;
  if (!raw) return [];
  return [...new Set(raw.match(MINI_APP_ID_TOKEN_RE) ?? [])];
}

function extractSdkActionTokens(sdk: SdkPackage): Set<string> {
  const tokens = new Set<string>();
  for (const flow of sdk.flows ?? []) {
    for (const m of flow.apiMethods ?? []) tokens.add(m.trim().toLowerCase());
    for (const cb of flow.callbacks ?? []) tokens.add(cb.trim().toLowerCase());
  }
  for (const cap of sdk.capabilities ?? []) {
    for (const call of cap.apiCalls ?? []) tokens.add(call.trim().toLowerCase());
    for (const ev of cap.events ?? []) tokens.add(ev.trim().toLowerCase());
  }
  return tokens;
}

function nodeMatchesQuery(node: FlowNodeData, q: string): boolean {
  if (
    includesQuery(node.id, q) ||
    includesQuery(node.label, q) ||
    includesQuery(node.techLabel, q) ||
    includesQuery(node.summary.overview, q) ||
    includesQuery(node.summary.tech, q)
  ) {
    return true;
  }

  const detail = node.techDetail;
  if (!detail) return false;

  if (
    arrayIncludesQuery(detail.apisOrEvents, q) ||
    arrayIncludesQuery(detail.codeRefs, q) ||
    arrayIncludesQuery(detail.byPlatform?.ios?.apisOrEvents, q) ||
    arrayIncludesQuery(detail.byPlatform?.android?.apisOrEvents, q) ||
    arrayIncludesQuery(detail.byPlatform?.ios?.codeRefs, q) ||
    arrayIncludesQuery(detail.byPlatform?.android?.codeRefs, q)
  ) {
    return true;
  }

  const bridge = detail.miniAppBridge;
  if (bridge) {
    if (includesQuery(bridge.miniAppId, q)) return true;
    for (const msg of bridge.messages) {
      if (
        includesQuery(msg.name, q) ||
        includesQuery(msg.miniAppFn, q) ||
        includesQuery(msg.payload, q) ||
        includesQuery(msg.hostFn, q) ||
        includesQuery(msg.hostFnByPlatform?.ios, q) ||
        includesQuery(msg.hostFnByPlatform?.android, q)
      ) {
        return true;
      }
    }
  }

  return false;
}

function sdkMatchesQuery(sdk: SdkPackage, q: string): boolean {
  if (
    includesQuery(sdk.id, q) ||
    includesQuery(sdk.name, q) ||
    includesQuery(sdk.packageName, q) ||
    includesQuery(sdk.sourceRepo, q) ||
    includesQuery(sdk.publishRepo, q) ||
    includesQuery(sdk.currentVersion, q) ||
    includesQuery(sdk.minSupportedVersion, q) ||
    includesQuery(sdk.summary, q) ||
    arrayIncludesQuery(sdk.coreDependencies, q)
  ) {
    return true;
  }

  for (const flow of sdk.flows ?? []) {
    if (
      includesQuery(flow.id, q) ||
      includesQuery(flow.title, q) ||
      arrayIncludesQuery(flow.apiMethods, q) ||
      arrayIncludesQuery(flow.callbacks, q) ||
      arrayIncludesQuery(flow.codeRefs, q)
    ) {
      return true;
    }
  }

  for (const cap of sdk.capabilities ?? []) {
    if (
      includesQuery(cap.id, q) ||
      includesQuery(cap.title, q) ||
      arrayIncludesQuery(cap.apiCalls, q) ||
      arrayIncludesQuery(cap.events, q)
    ) {
      return true;
    }
  }

  return false;
}

function miniAppMatchesQuery(app: MiniAppRegistryRecord, q: string): boolean {
  return (
    includesQuery(app.id, q) ||
    includesQuery(app.nameVi, q) ||
    includesQuery(app.nameEn, q) ||
    includesQuery(app.category, q) ||
    includesQuery(app.bridgeTier, q) ||
    includesQuery(app.repoName, q) ||
    includesQuery(app.minWebSdk, q) ||
    includesQuery(app.minIosSdk, q) ||
    includesQuery(app.minAndroidSdk, q) ||
    includesQuery(app.relatedNodeId, q) ||
    includesQuery(app.parityNote, q) ||
    arrayIncludesQuery(app.customActions, q)
  );
}

function codebaseFileMatchesQuery(file: CodebaseFileEntry, q: string): boolean {
  if (
    includesQuery(file.id, q) ||
    includesQuery(file.path, q) ||
    includesQuery(file.responsibility, q) ||
    includesQuery(file.whenToEdit, q) ||
    arrayIncludesQuery(file.relatedNodeIds, q) ||
    arrayIncludesQuery(file.relatedSdkIds, q) ||
    arrayIncludesQuery(file.pitfalls, q)
  ) {
    return true;
  }

  return file.symbols.some(
    (sym) =>
      includesQuery(sym.name, q) ||
      includesQuery(sym.role, q) ||
      includesQuery(sym.signature, q),
  );
}

function playbookMatchesQuery(playbook: TaskPlaybook, q: string): boolean {
  if (
    includesQuery(playbook.id, q) ||
    includesQuery(playbook.title, q) ||
    includesQuery(playbook.summary, q) ||
    arrayIncludesQuery(playbook.keywords, q) ||
    arrayIncludesQuery(playbook.relatedNodeIds, q) ||
    arrayIncludesQuery(playbook.relatedSdkIds, q)
  ) {
    return true;
  }

  return playbook.steps.some(
    (step) =>
      includesQuery(step.title, q) ||
      includesQuery(step.action, q) ||
      arrayIncludesQuery(step.targetSymbols, q),
  );
}

function getRequiredSdkVersionForPlatform(
  app: MiniAppRegistryRecord,
  sdk: SdkPackage,
): string | undefined {
  if (sdk.group !== 'miniapp') return undefined;
  if (sdk.platform === 'web') {
    const isUiKit =
      sdk.id === 'miniapp-ui' || sdk.packageName.toLowerCase().includes('@vbotma/ui');
    return isUiKit ? undefined : app.minWebSdk;
  }
  if (sdk.platform === 'ios') return app.minIosSdk;
  if (sdk.platform === 'android') return app.minAndroidSdk;
  return undefined;
}

function miniAppMatchesSdk(app: MiniAppRegistryRecord, sdk: SdkPackage): boolean {
  if (sdk.group === 'miniapp') {
    if (sdk.platform === 'web') {
      const isUiKit =
        sdk.id === 'miniapp-ui' || sdk.packageName.toLowerCase().includes('@vbotma/ui');
      if (isUiKit) return false;
      return Boolean(app.minWebSdk) || app.bridgeTier === 'core_sdk' || app.bridgeTier === 'custom_bridge';
    }
    if (sdk.platform === 'ios' && app.minIosSdk) return true;
    if (sdk.platform === 'android' && app.minAndroidSdk) return true;
  }

  if (app.relatedNodeId && sdk.relatedNodeIds.includes(app.relatedNodeId)) {
    return true;
  }

  if (app.customActions.length > 0) {
    const sdkTokens = extractSdkActionTokens(sdk);
    for (const action of app.customActions) {
      const normalized = action.trim().toLowerCase();
      if (normalized && sdkTokens.has(normalized)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Ranks matched Mini Apps so any app whose required min SDK exceeds the matched
 * SDK's currentVersion (compareVersionTags > 0) appears first for QA priority.
 */
function sortMiniAppsBySdkCompatibility(
  apps: MiniAppRegistryRecord[],
  sdks: readonly SdkPackage[],
): MiniAppRegistryRecord[] {
  if (apps.length <= 1 || sdks.length === 0) return apps;
  const rank = (app: MiniAppRegistryRecord): number => {
    let highestDelta = Number.NEGATIVE_INFINITY;
    for (const sdk of sdks) {
      const required = getRequiredSdkVersionForPlatform(app, sdk);
      const cmp = compareVersionTags(required, sdk.currentVersion);
      if (cmp !== null && cmp > highestDelta) {
        highestDelta = cmp;
      }
    }
    if (highestDelta > 0) return 0; // requires newer version than current SDK
    if (highestDelta === 0) return 1; // exact match
    if (highestDelta < 0 && Number.isFinite(highestDelta)) return 2; // satisfied
    return 3; // no version constraint declared
  };
  return [...apps].sort((a, b) => rank(a) - rank(b));
}

function fileMatchesCodeRefs(file: CodebaseFileEntry, normalizedRefs: readonly string[]): boolean {
  if (normalizedRefs.length === 0) return false;
  const normFilePath = normalizeCodebasePath(file.path);
  const basename = normFilePath.split('/').pop() ?? normFilePath;
  return normalizedRefs.some((ref) => {
    if (!ref) return false;
    return (
      normFilePath === ref ||
      normFilePath.endsWith(`/${ref}`) ||
      ref.endsWith(`/${normFilePath}`) ||
      (basename.length >= 6 && ref.endsWith(`/${basename}`)) ||
      (basename.length >= 6 && ref === basename)
    );
  });
}

function hasNonRootOverlap(
  ids: readonly string[],
  targetSet: ReadonlySet<string>,
  rootNodeId: string,
): boolean {
  return ids.some((id) => id !== rootNodeId && targetSet.has(id));
}

export function buildCrossEntityImpact(input: CrossEntityImpactInput): CrossEntityImpactResult {
  const q = input.query.trim().toLowerCase();
  if (!q) {
    return {
      query: input.query,
      sdks: [],
      miniApps: [],
      codebaseFiles: [],
      playbooks: [],
      flowNodes: [],
      scenarios: [],
    };
  }

  const sdksAll = input.sdkRegistry?.sdks ?? [];
  const miniAppsAll = input.miniAppRegistry?.apps ?? [];
  const filesAll = input.codebaseRegistry?.files ?? [];
  const playbooksAll = input.codebaseRegistry?.playbooks ?? [];
  const { nodeMap, scenarios: allScenarios } = collectDatasetGraph(input.dataset);
  const rootNodeId = input.dataset.rootNode.id;

  const sdkById = new Map<string, SdkPackage>(sdksAll.map((s) => [s.id, s]));
  const miniAppById = new Map<string, MiniAppRegistryRecord>(miniAppsAll.map((a) => [a.id, a]));
  const fileById = new Map<string, CodebaseFileEntry>(filesAll.map((f) => [f.id, f]));

  const matchedSdks = new Map<string, SdkPackage>();
  const seedSdkIds = new Set<string>();
  const matchedMiniApps = new Map<string, MiniAppRegistryRecord>();
  const matchedFiles = new Map<string, CodebaseFileEntry>();
  const matchedPlaybooks = new Map<string, TaskPlaybook>();
  const matchedNodes = new Map<string, FlowNodeData>();
  const matchedScenarios = new Map<string, { scenario: Scenario; parentId: string }>();

  // Pass 1: direct matches across all 4 layers
  for (const sdk of sdksAll) {
    if (sdkMatchesQuery(sdk, q)) {
      matchedSdks.set(sdk.id, sdk);
      seedSdkIds.add(sdk.id);
    }
  }
  if (!input.sdkOnly) {
    for (const app of miniAppsAll) {
      if (miniAppMatchesQuery(app, q)) matchedMiniApps.set(app.id, app);
    }
    for (const file of filesAll) {
      if (codebaseFileMatchesQuery(file, q)) matchedFiles.set(file.id, file);
    }
    for (const playbook of playbooksAll) {
      if (playbookMatchesQuery(playbook, q)) matchedPlaybooks.set(playbook.id, playbook);
    }
    for (const node of nodeMap.values()) {
      if (nodeMatchesQuery(node, q)) matchedNodes.set(node.id, node);
    }
    for (const entry of allScenarios) {
      if (includesQuery(entry.scenario.name, q) || includesQuery(entry.scenario.id, q)) {
        matchedScenarios.set(entry.scenario.id, entry);
      }
    }
  }

  // Pass 2: cross-layer link expansion (bounded, deduplicated)
  const addNodeById = (nodeId: string | undefined) => {
    if (!nodeId) return;
    const node = nodeMap.get(nodeId);
    if (node) matchedNodes.set(node.id, node);
  };

  // Flow nodes -> Mini Apps
  for (const node of matchedNodes.values()) {
    for (const appId of extractNodeMiniAppIds(node)) {
      const app = miniAppById.get(appId);
      if (app) matchedMiniApps.set(app.id, app);
    }
  }

  // Mini Apps -> SDKs & Flow nodes (does NOT mark those inferred SDKs as seedSdkIds)
  for (const app of [...matchedMiniApps.values()]) {
    addNodeById(app.relatedNodeId);
    for (const sdk of sdksAll) {
      if (miniAppMatchesSdk(app, sdk)) {
        matchedSdks.set(sdk.id, sdk);
      }
    }
  }

  // Codebase files & Playbooks -> SDKs & Flow nodes & companion files
  for (const file of [...matchedFiles.values()]) {
    for (const sdkId of file.relatedSdkIds) {
      const sdk = sdkById.get(sdkId);
      if (sdk) matchedSdks.set(sdk.id, sdk);
    }
    for (const nodeId of file.relatedNodeIds) {
      addNodeById(nodeId);
    }
  }
  for (const playbook of [...matchedPlaybooks.values()]) {
    for (const sdkId of playbook.relatedSdkIds) {
      const sdk = sdkById.get(sdkId);
      if (sdk) matchedSdks.set(sdk.id, sdk);
    }
    for (const nodeId of playbook.relatedNodeIds) {
      addNodeById(nodeId);
    }
    for (const step of playbook.steps) {
      for (const fileId of step.targetFileIds) {
        const file = fileById.get(fileId);
        if (file) matchedFiles.set(file.id, file);
      }
    }
  }

  // Direct seed SDKs only -> Flow nodes & Mini Apps (prevents MiniApp -> shared SDK -> ALL MiniApps fan-out)
  for (const sdkId of seedSdkIds) {
    const sdk = sdkById.get(sdkId);
    if (!sdk) continue;
    for (const nodeId of sdk.relatedNodeIds) {
      addNodeById(nodeId);
    }
    for (const app of miniAppsAll) {
      if (miniAppMatchesSdk(app, sdk)) {
        matchedMiniApps.set(app.id, app);
      }
    }
  }

  // Ensure any inferred SDK also adds its relatedNodeIds only when no MiniApp-only query is narrowing
  // (keep direct seed nodes + MiniApp/file/playbook nodes clean)
  const nonRootNodeIds = new Set<string>(
    [...matchedNodes.keys()].filter((id) => id !== rootNodeId),
  );
  if (nonRootNodeIds.size > 0) {
    for (const app of miniAppsAll) {
      if (app.relatedNodeId && nonRootNodeIds.has(app.relatedNodeId)) {
        matchedMiniApps.set(app.id, app);
      }
    }
    for (const sdk of sdksAll) {
      if (hasNonRootOverlap(sdk.relatedNodeIds, nonRootNodeIds, rootNodeId)) {
        matchedSdks.set(sdk.id, sdk);
      }
    }
  }

  // Gather normalized codeRefs from matched flow nodes
  const matchedCodeRefs: string[] = [];
  const seenRefs = new Set<string>();
  for (const node of matchedNodes.values()) {
    for (const ref of extractNodeCodeRefs(node)) {
      const norm = normalizeCodebasePath(ref);
      if (norm && !seenRefs.has(norm)) {
        seenRefs.add(norm);
        matchedCodeRefs.push(norm);
      }
    }
  }

  // Expand Codebase files & Playbooks from final SDK set + non-root nodes + codeRefs
  const matchedSdkIds = new Set<string>(matchedSdks.keys());
  for (const file of filesAll) {
    const linkedBySdk = file.relatedSdkIds.some((id) => matchedSdkIds.has(id));
    const linkedByNode = hasNonRootOverlap(file.relatedNodeIds, nonRootNodeIds, rootNodeId);
    const linkedByRef = fileMatchesCodeRefs(file, matchedCodeRefs);
    if (linkedBySdk || linkedByNode || linkedByRef) {
      matchedFiles.set(file.id, file);
    }
  }

  const matchedFileIds = new Set<string>(matchedFiles.keys());
  for (const playbook of playbooksAll) {
    const linkedBySdk = playbook.relatedSdkIds.some((id) => matchedSdkIds.has(id));
    const linkedByNode = hasNonRootOverlap(playbook.relatedNodeIds, nonRootNodeIds, rootNodeId);
    const linkedByFile = playbook.steps.some((step) =>
      step.targetFileIds.some((fid) => matchedFileIds.has(fid)),
    );
    if (linkedBySdk || linkedByNode || linkedByFile) {
      matchedPlaybooks.set(playbook.id, playbook);
    }
  }

  // Ensure any relatedNodeIds from newly added Mini Apps / Files / Playbooks appear in flowNodes
  for (const app of matchedMiniApps.values()) {
    addNodeById(app.relatedNodeId);
  }
  for (const file of matchedFiles.values()) {
    for (const nodeId of file.relatedNodeIds) addNodeById(nodeId);
  }
  for (const playbook of matchedPlaybooks.values()) {
    for (const nodeId of playbook.relatedNodeIds) addNodeById(nodeId);
  }

  // Recompute non-root node IDs before scenario matching so newly added nodes are included
  const finalNonRootNodeIds = new Set<string>(
    [...matchedNodes.keys()].filter((id) => id !== rootNodeId),
  );

  // Match scenarios overlapping with final flow nodes or owned by a matched non-root parent node
  for (const entry of allScenarios) {
    const ownsMatchedParent = finalNonRootNodeIds.has(entry.parentId);
    if (ownsMatchedParent || entry.scenario.nodeIds.some((id) => finalNonRootNodeIds.has(id))) {
      matchedScenarios.set(entry.scenario.id, entry);
    }
  }

  const finalSdks = [...matchedSdks.values()];
  const finalMiniApps = sortMiniAppsBySdkCompatibility(
    [...matchedMiniApps.values()],
    finalSdks,
  );

  return {
    query: input.query,
    sdks: finalSdks,
    miniApps: finalMiniApps,
    codebaseFiles: [...matchedFiles.values()],
    playbooks: [...matchedPlaybooks.values()],
    flowNodes: [...matchedNodes.values()],
    scenarios: [...matchedScenarios.values()],
  };
}

export function exportCrossEntityQaChecklistMarkdown(
  result: CrossEntityImpactResult,
): string {
  const q = result.query.trim() || 'N/A';
  const lines: string[] = [
    `# Cross-Entity Impact QA Checklist — \`${q}\``,
    '',
    `- **Tổng quan 4 tầng:** ${result.sdks.length} SDK · ${result.miniApps.length} Mini App · ${result.codebaseFiles.length} Codebase file · ${result.playbooks.length} Playbook · ${result.flowNodes.length} Flow node · ${result.scenarios.length} Kịch bản QA`,
    '',
    `## 1. SDK Packages (${result.sdks.length})`,
    '',
  ];

  if (result.sdks.length === 0) {
    lines.push('- [ ] Không có SDK package liên quan trực tiếp (xác nhận lại phạm vi nếu cần).');
  } else {
    for (const sdk of result.sdks) {
      lines.push(
        `- [ ] **${sdk.name}** (\`${sdk.id}\` · ${sdk.platform} · v${sdk.currentVersion}) — kiểm tra tương thích gói \`${sdk.packageName}\``,
      );
    }
  }

  lines.push('', `## 2. Mini Apps (${result.miniApps.length})`, '');
  if (result.miniApps.length === 0) {
    lines.push('- [ ] Không có Mini App liên quan trực tiếp.');
  } else {
    for (const app of result.miniApps) {
      const sdkHints = [
        app.minWebSdk ? `web>=${app.minWebSdk}` : '',
        app.minIosSdk ? `ios>=${app.minIosSdk}` : '',
        app.minAndroidSdk ? `android>=${app.minAndroidSdk}` : '',
      ]
        .filter(Boolean)
        .join(', ');
      lines.push(
        `- [ ] **${app.nameVi}** (\`${app.id}\` · ${app.bridgeTier}${sdkHints ? ` · ${sdkHints}` : ''})`,
      );
    }
  }

  lines.push(
    '',
    `## 3. Codebase & Playbooks (${result.codebaseFiles.length} files · ${result.playbooks.length} playbooks)`,
    '',
  );
  if (result.codebaseFiles.length === 0 && result.playbooks.length === 0) {
    lines.push('- [ ] Chưa có file Codebase hoặc Playbook liên kết.');
  } else {
    for (const file of result.codebaseFiles) {
      lines.push(`- [ ] Kiểm tra file \`${file.path}\` (${file.platform} · ${file.criticality})`);
    }
    for (const pb of result.playbooks) {
      lines.push(`- [ ] Làm theo Playbook: **${pb.title}** (\`${pb.id}\`)`);
    }
  }

  lines.push(
    '',
    `## 4. Flow Nodes & Kịch bản QA (${result.flowNodes.length} nodes · ${result.scenarios.length} kịch bản)`,
    '',
  );
  if (result.flowNodes.length === 0 && result.scenarios.length === 0) {
    lines.push('- [ ] Chưa có Flow node hoặc Kịch bản QA liên quan.');
  } else {
    for (const sc of result.scenarios) {
      lines.push(`- [ ] Regression test kịch bản **${sc.scenario.name}** (\`${sc.scenario.id}\`)`);
    }
    for (const node of result.flowNodes.slice(0, 20)) {
      lines.push(
        `- [ ] Xác minh node **${getNodeDisplayLabel(node, 'tech')}** (\`${node.id}\`)`,
      );
    }
    if (result.flowNodes.length > 20) {
      lines.push(`- [ ] ...và ${result.flowNodes.length - 20} node khác trong sơ đồ.`);
    }
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

function slugifyImpactKey(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'cross-entity';
}

export function buildCrossEntityVbotWorkDraft(
  result: CrossEntityImpactResult,
): VbotWorkTaskDraft {
  const q = result.query.replace(/\s+/g, ' ').trim() || 'Cross-Entity';
  const totalEntities =
    result.sdks.length +
    result.miniApps.length +
    result.codebaseFiles.length +
    result.playbooks.length +
    result.flowNodes.length +
    result.scenarios.length;

  let priority: VbotWorkPriority = 'low';
  if (result.sdks.length > 0 && result.miniApps.length > 0 && result.flowNodes.length > 0) {
    priority = 'high';
  } else if (totalEntities >= 3) {
    priority = 'medium';
  }

  const rawTitle = `[Impact 4 tầng] ${q} (${totalEntities} mục liên quan)`;
  const title = rawTitle.length > 110 ? `${rawTitle.slice(0, 107)}...` : rawTitle;

  return {
    itemKey: `impact:${slugifyImpactKey(q)}`,
    title,
    description: exportCrossEntityQaChecklistMarkdown(result),
    priority,
  };
}

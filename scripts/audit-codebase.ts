// scripts/audit-codebase.ts
import { scanLocalCodebaseRepos } from '../plugins/devWorkspaceMiddleware';
import {
  listAvailableBranches,
  loadCodebaseRegistryForBranch,
  loadMergedDatasetForBranch,
  loadSdkRegistryForBranch,
} from '../plugins/flowDataPlugin';
import {
  collectFlowCodeRefsIndex,
  computeCodebaseCoverage,
} from '../src/core/codebaseNavigatorEngine';
import { validateCodebaseRegistry } from '../src/data/codebaseSchema';
import type { MergedFlowDataset } from '../src/data/schema';

function getArgValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

function collectNodeIds(dataset: MergedFlowDataset): Set<string> {
  const ids = new Set<string>([
    dataset.rootNode.id,
    ...dataset.branches.map((b) => b.id),
  ]);
  for (const sub of Object.values(dataset.subtreesByParentId)) {
    for (const node of sub.nodes) {
      ids.add(node.id);
    }
  }
  return ids;
}

const rootDir = process.cwd();
const branchFlag = getArgValue('--branch');
const iosRepoFlag = getArgValue('--ios-repo');
const androidRepoFlag = getArgValue('--android-repo');

const branches = listAvailableBranches(rootDir);
const targetBranch = branchFlag ?? branches[0]?.id ?? 'Nam-dev';

const merged = loadMergedDatasetForBranch(rootDir, targetBranch);
const sdkReg = loadSdkRegistryForBranch(rootDir, targetBranch);
const codebaseReg = loadCodebaseRegistryForBranch(rootDir, targetBranch);

const validation = validateCodebaseRegistry(
  codebaseReg,
  collectNodeIds(merged),
  new Set(sdkReg.sdks.map((s) => s.id)),
);

if (!validation.ok) {
  console.error('❌ Codebase registry không hợp lệ:');
  for (const err of validation.errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

const coverage = computeCodebaseCoverage(validation.data, merged);
console.log(`✅ [${targetBranch}] Codebase Registry hợp lệ:`);
console.log(
  `   - File đã chuẩn hóa: ${coverage.managedFileCount} | Symbols: ${coverage.managedSymbolCount} | Playbooks: ${coverage.playbookCount}`,
);
console.log(
  `   - Độ phủ Flow codeRefs: ${coverage.flowClassifiedCount}/${coverage.flowCodeRefTotal} (${coverage.coveragePercent}%) | Chưa chuẩn hóa: ${coverage.flowUnclassifiedCount}`,
);

if (validation.warnings.length > 0) {
  for (const w of validation.warnings) {
    console.warn(`⚠️  ${w}`);
  }
}

if (iosRepoFlag || androidRepoFlag) {
  const flowRefs = collectFlowCodeRefsIndex(merged).map((r) => r.ref);
  const scan = scanLocalCodebaseRepos({
    iosRepoPath: iosRepoFlag,
    androidRepoPath: androidRepoFlag,
    registry: validation.data,
    flowCodeRefs: flowRefs,
  });
  const missingFiles = scan.managedResults.filter((r) => !r.exists);
  const missingSymbols = scan.managedResults.filter((r) => r.exists && r.missingSymbols.length > 0);
  console.log(
    `🔍 Quét repo local (iOS: ${scan.iosBranch ?? 'skip'} · Android: ${scan.androidBranch ?? 'skip'}):`,
  );
  console.log(
    `   - File thiếu/đổi chỗ: ${missingFiles.length} | File lệch symbol: ${missingSymbols.length} | Repo files chưa quản lý: ${scan.totalUntrackedRepoCount}`,
  );
  for (const mf of missingFiles) {
    console.warn(
      `   ⚠️  Missing file: ${mf.path}${mf.suggestedMovedPath ? ` (gợi ý: ${mf.suggestedMovedPath})` : ''}`,
    );
  }
  for (const ms of missingSymbols) {
    console.warn(`   ⚠️  Missing symbols in ${ms.path}: ${ms.missingSymbols.join(', ')}`);
  }
}

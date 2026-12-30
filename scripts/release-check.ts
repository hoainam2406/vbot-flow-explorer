// scripts/release-check.ts
import fs from 'node:fs';
import path from 'node:path';
import { scanHostApisFromLocalRepos } from '../plugins/devWorkspaceMiddleware.ts';
import {
  collectExistingMediaPaths,
  loadCodebaseRegistryForBranch,
  loadHostApiRegistryForBranch,
  loadMergedDatasetForBranch,
  loadMiniAppRegistry,
} from '../plugins/flowDataPlugin.ts';
import { auditCodeRefs } from '../src/core/auditSyncEngine.ts';
import { diffHostApiRegistries } from '../src/core/hostApiEngine.ts';
import {
  evaluateReleaseReadiness,
  exportReleaseReadinessMarkdown,
} from '../src/core/releaseReadinessEngine.ts';
import { isSafeHostApiBranchId } from '../src/data/hostApiSchema.ts';

const BOOLEAN_FLAGS = new Set(['--skip-working-tree', '--json', '--markdown', '--strict']);
const VALUE_FLAGS = new Set(['--branch', '--ios-dir', '--android-dir']);

function parseArgs(argv: string[]) {
  let branch = 'Nam-dev';
  let iosDirArg: string | undefined;
  let androidDirArg: string | undefined;
  let skipWorkingTree = false;
  let isJson = false;
  let isMarkdown = false;
  let strict = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--') && arg.includes('=')) {
      const eq = arg.indexOf('=');
      const flag = arg.slice(0, eq);
      const val = arg.slice(eq + 1).trim();
      if (!VALUE_FLAGS.has(flag) || !val) {
        console.error(`❌ Cờ không hợp lệ hoặc thiếu giá trị: ${arg}`);
        process.exit(1);
      }
      if (flag === '--branch') branch = val;
      else if (flag === '--ios-dir') iosDirArg = val;
      else if (flag === '--android-dir') androidDirArg = val;
      continue;
    }

    if (VALUE_FLAGS.has(arg)) {
      const next = argv[i + 1];
      if (!next || !next.trim() || next.startsWith('-')) {
        console.error(`❌ Cờ ${arg} yêu cầu giá trị ngay phía sau.`);
        process.exit(1);
      }
      const val = next.trim();
      if (arg === '--branch') branch = val;
      else if (arg === '--ios-dir') iosDirArg = val;
      else if (arg === '--android-dir') androidDirArg = val;
      i += 1;
      continue;
    }

    if (BOOLEAN_FLAGS.has(arg)) {
      if (arg === '--skip-working-tree') skipWorkingTree = true;
      else if (arg === '--json') isJson = true;
      else if (arg === '--markdown') isMarkdown = true;
      else if (arg === '--strict') strict = true;
      continue;
    }

    console.error(`❌ Tham số không được hỗ trợ: ${arg}`);
    process.exit(1);
  }

  if (!isSafeHostApiBranchId(branch)) {
    console.error(`❌ Tên nhánh không hợp lệ: "${branch}"`);
    process.exit(1);
  }

  return { branch, iosDirArg, androidDirArg, skipWorkingTree, isJson, isMarkdown, strict };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const rootDir = process.cwd();
  const dataset = loadMergedDatasetForBranch(rootDir, opts.branch);
  const hostApiRegistry = loadHostApiRegistryForBranch(rootDir, opts.branch);
  const codebaseRegistry = loadCodebaseRegistryForBranch(rootDir, opts.branch);
  const miniAppRegistry = loadMiniAppRegistry(rootDir);
  const existingMediaPaths = collectExistingMediaPaths(rootDir, dataset);

  const iosDir = opts.iosDirArg ?? path.resolve(rootDir, '..', 'VBot-iOS');
  const androidDir = opts.androidDirArg ?? path.resolve(rootDir, '..', 'VBot-Android');
  const hasIos = fs.existsSync(iosDir);
  const hasAndroid = fs.existsSync(androidDir);

  let missingCodeRefCount: number | undefined;
  if (hasIos || hasAndroid) {
    const codeAudit = auditCodeRefs(dataset, {
      ...(hasIos ? { iosDir } : {}),
      ...(hasAndroid ? { androidDir } : {}),
      fileExists: (abs) => fs.existsSync(abs),
      joinPath: (base, rel) => path.resolve(base, rel),
    });
    missingCodeRefCount = codeAudit.missingIos.length + codeAudit.missingAndroid.length;
  }

  let hostApiWorkingTreeDiff = null;
  if (!opts.skipWorkingTree && hostApiRegistry && (hasIos || hasAndroid)) {
    const scanRes = await scanHostApisFromLocalRepos({
      mode: 'working_tree',
      branchId: opts.branch,
      ...(hasIos ? { iosRepoPath: iosDir } : {}),
      ...(hasAndroid ? { androidRepoPath: androidDir } : {}),
      explorerRootDir: rootDir,
    });
    hostApiWorkingTreeDiff = diffHostApiRegistries(
      hostApiRegistry,
      scanRes.scanned,
      scanRes.scannedPlatforms,
    );
  }

  const report = evaluateReleaseReadiness({
    branchId: opts.branch,
    dataset,
    hostApiRegistry,
    hostApiWorkingTreeDiff,
    codebaseRegistry,
    miniAppRegistry,
    existingMediaPaths,
    missingCodeRefCount,
  });

  if (opts.isJson) {
    console.log(JSON.stringify(report, null, 2));
  } else if (opts.isMarkdown) {
    console.log(exportReleaseReadinessMarkdown(report));
  } else {
    console.log(`\n=== Release Readiness Scorecard — ${report.branchId} ===`);
    console.log(
      `Trạng thái: ${report.overallStatus.toUpperCase()} | Điểm: ${report.score}/100 (${report.passCount} Pass · ${report.warnCount} Warn · ${report.failCount} Fail)\n`,
    );
    for (const c of report.checks) {
      const icon = c.severity === 'pass' ? '✅' : c.severity === 'warn' ? '⚠️ ' : '❌';
      console.log(`  ${icon} [${c.title}] ${c.metric} — ${c.detail}`);
    }
    console.log('');
  }

  if (report.overallStatus === 'blocked' || (opts.strict && report.overallStatus !== 'ready')) {
    process.exit(2);
  }
}

main().catch((err) => {
  console.error(`❌ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});

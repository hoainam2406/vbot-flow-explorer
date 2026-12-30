// scripts/sync-realtime-events.ts
import path from 'node:path';
import { assertValidGitRepo, validateGitRef } from '../plugins/dev/gitRoutes.ts';
import { collectHostSourceFilesFromLocalRepos } from '../plugins/dev/hostApiRoutes.ts';
import { saveRealtimeEventsRegistryToDisk } from '../plugins/flowDataPlugin.ts';
import {
  computeRealtimeEventStats,
  scanRealtimeEvents,
} from '../src/core/realtimeEventScanner.ts';
import { isSafeHostApiBranchId } from '../src/data/hostApiSchema.ts';
import { validateRealtimeEventsRegistry } from '../src/data/realtimeEventSchema.ts';

const BOOLEAN_FLAGS = new Set(['--working-tree', '--dry-run', '--write']);
const VALUE_FLAGS = new Set(['--branch', '--ref', '--ios-dir', '--android-dir']);

function parseArgs(argv: string[]) {
  let workingTree = false;
  let dryRun = false;
  let write = false;
  let branch = 'Nam-dev';
  let ref: string | undefined;
  let iosDirArg: string | undefined;
  let androidDirArg: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--') && arg.includes('=')) {
      const eq = arg.indexOf('=');
      const flag = arg.slice(0, eq);
      const val = arg.slice(eq + 1).trim();
      if (!VALUE_FLAGS.has(flag) || !val) {
        console.error(`❌ Cờ không hợp lệ: ${arg}`);
        process.exit(1);
      }
      if (flag === '--branch') branch = val;
      else if (flag === '--ref') ref = val;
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
      else if (arg === '--ref') ref = val;
      else if (arg === '--ios-dir') iosDirArg = val;
      else if (arg === '--android-dir') androidDirArg = val;
      i += 1;
      continue;
    }
    if (BOOLEAN_FLAGS.has(arg)) {
      if (arg === '--working-tree') workingTree = true;
      else if (arg === '--dry-run') dryRun = true;
      else if (arg === '--write') write = true;
      continue;
    }
    console.error(`❌ Tham số không hỗ trợ: ${arg}`);
    process.exit(1);
  }

  if (workingTree && ref) {
    console.error('❌ Không thể dùng đồng thời --working-tree và --ref.');
    process.exit(1);
  }
  if (dryRun && write) {
    console.error('❌ Không thể dùng đồng thời --dry-run và --write.');
    process.exit(1);
  }
  if (!isSafeHostApiBranchId(branch)) {
    console.error(`❌ Tên nhánh không hợp lệ: "${branch}"`);
    process.exit(1);
  }
  if (ref && !validateGitRef(ref)) {
    console.error(`❌ Git ref không hợp lệ: "${ref}"`);
    process.exit(1);
  }

  return { workingTree, write, branch, ref, iosDirArg, androidDirArg };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const rootDir = process.cwd();
  const iosRepoPath = assertValidGitRepo(opts.iosDirArg ?? path.resolve(rootDir, '..', 'VBot-iOS'));
  const androidRepoPath = assertValidGitRepo(
    opts.androidDirArg ?? path.resolve(rootDir, '..', 'VBot-Android'),
  );
  const effectiveRef = opts.workingTree ? undefined : (opts.ref ?? opts.branch);
  if (effectiveRef && !validateGitRef(effectiveRef)) {
    console.error(`❌ Git ref không hợp lệ: "${effectiveRef}"`);
    process.exit(1);
  }

  const startedAt = Date.now();
  const collected = await collectHostSourceFilesFromLocalRepos({
    mode: opts.workingTree ? 'working_tree' : 'git_ref',
    branchId: opts.branch,
    iosRepoPath,
    androidRepoPath,
    iosRef: effectiveRef,
    androidRef: effectiveRef,
  });

  const scanned = scanRealtimeEvents({
    branchId: opts.branch,
    mode: opts.workingTree ? 'working_tree' : 'git_ref',
    iosRef: collected.iosOk && !opts.workingTree ? effectiveRef : undefined,
    iosCommit: collected.iosCommit,
    androidRef: collected.androidOk && !opts.workingTree ? effectiveRef : undefined,
    androidCommit: collected.androidCommit,
    iosFiles: collected.iosFiles,
    androidFiles: collected.androidFiles,
  });

  const validation = validateRealtimeEventsRegistry(scanned);
  if (!validation.ok) {
    console.error('❌ Snapshot Realtime Events không hợp lệ:');
    for (const err of validation.errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  const stats = computeRealtimeEventStats(validation.data.entries);
  const modeTag = opts.write ? 'WRITE' : 'DRY-RUN';
  console.log(`\n=== [${modeTag}] Realtime & Push Parity — ${opts.branch} ===`);
  console.log(
    `mode: ${validation.data.scanMeta.mode} | ios: ${validation.data.scanMeta.iosCommit?.slice(0, 8) ?? 'working'} | android: ${validation.data.scanMeta.androidCommit?.slice(0, 8) ?? 'working'} | ${Date.now() - startedAt}ms`,
  );
  console.log(
    `total: ${stats.total} (socket: ${stats.byKind.socket_event}, push_key: ${stats.byKind.push_key}, miniapp_event: ${stats.byKind.miniapp_event}) | both: ${stats.both} | ios_only: ${stats.iosOnly} | android_only: ${stats.androidOnly} | caseMismatch: ${stats.caseMismatchCount}`,
  );

  if (opts.write) {
    const saved = saveRealtimeEventsRegistryToDisk(rootDir, validation.data, opts.branch);
    console.log(`✅ Đã lưu data/${saved.file} (${saved.entryCount} mục).`);
  } else {
    console.log('ℹ️  Chế độ dry-run — thêm --write để lưu vào data/.');
  }
}

main().catch((err) => {
  console.error(`❌ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});

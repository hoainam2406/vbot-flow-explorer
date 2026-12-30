// scripts/sync-host-apis.ts
import path from 'node:path';
import { scanHostApisFromLocalRepos } from '../plugins/devWorkspaceMiddleware.ts';
import {
  loadHostApiRegistryForBranch,
  saveHostApiRegistryToDisk,
} from '../plugins/flowDataPlugin.ts';
import {
  computeHostApiStats,
  diffHostApiRegistries,
  mergeHostApiRegistries,
} from '../src/core/hostApiEngine.ts';
import { isSafeHostApiBranchId, validateHostApiRegistry } from '../src/data/hostApiSchema.ts';
import { assertValidGitRepo, validateGitRef } from '../plugins/dev/gitRoutes.ts';

const BOOLEAN_FLAGS = new Set([
  '--working-tree',
  '--dry-run',
  '--write',
  '--force',
  '--diff-working-tree',
  '--allow-active-removal',
]);
const VALUE_FLAGS = new Set(['--branch', '--ref', '--ios-dir', '--android-dir']);

function parseArgs(argv: string[]) {
  let workingTree = false;
  let dryRun = false;
  let write = false;
  let force = false;
  let diffWorkingTree = false;
  let allowActiveRemoval = false;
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
        console.error(`❌ Cờ không hợp lệ hoặc thiếu giá trị: ${arg}`);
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
        console.error(`❌ Cờ ${arg} yêu cầu một giá trị hợp lệ ngay phía sau.`);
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
      else if (arg === '--force') force = true;
      else if (arg === '--diff-working-tree') diffWorkingTree = true;
      else if (arg === '--allow-active-removal') allowActiveRemoval = true;
      continue;
    }

    console.error(`❌ Tham số không được hỗ trợ: ${arg}`);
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
  if (diffWorkingTree && write) {
    console.error('❌ Không thể dùng đồng thời --diff-working-tree và --write.');
    process.exit(1);
  }
  if (diffWorkingTree && ref) {
    console.error('❌ Không thể dùng đồng thời --diff-working-tree và --ref.');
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

  return {
    workingTree,
    write,
    force,
    diffWorkingTree,
    allowActiveRemoval,
    branch,
    ref,
    iosDirArg,
    androidDirArg,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const rootDir = process.cwd();
  const iosRepoPath = assertValidGitRepo(opts.iosDirArg ?? path.resolve(rootDir, '..', 'VBot-iOS'));
  const androidRepoPath = assertValidGitRepo(
    opts.androidDirArg ?? path.resolve(rootDir, '..', 'VBot-Android'),
  );
  const effectiveRef =
    opts.workingTree || opts.diffWorkingTree ? undefined : (opts.ref ?? opts.branch);
  if (effectiveRef && !validateGitRef(effectiveRef)) {
    console.error(`❌ Git ref không hợp lệ: "${effectiveRef}"`);
    process.exit(1);
  }

  if (opts.diffWorkingTree) {
    const existing = loadHostApiRegistryForBranch(rootDir, opts.branch);
    if (!existing) {
      console.error(
        `❌ Chưa có snapshot gốc data/host-apis.json cho nhánh "${opts.branch}". Hãy chạy --write trước.`,
      );
      process.exit(1);
    }

    const scanRes = await scanHostApisFromLocalRepos({
      mode: 'working_tree',
      branchId: opts.branch,
      iosRepoPath,
      androidRepoPath,
      explorerRootDir: rootDir,
    });

    const diff = diffHostApiRegistries(existing, scanRes.scanned, scanRes.scannedPlatforms);
    const platformsLabel = [
      diff.scannedPlatforms.ios ? 'iOS' : null,
      diff.scannedPlatforms.android ? 'Android' : null,
    ]
      .filter(Boolean)
      .join(', ');

    console.log(`\n=== [DIFF WORKING TREE] Host API Cleanup — ${opts.branch} ===`);
    console.log(`Nền tảng quét: ${platformsLabel || '—'} | ${scanRes.durationMs}ms`);
    console.log(
      `Đã dọn sạch: ${diff.cleanedDead.length}/${diff.baseDeadCount} (${diff.cleanupProgressPercent}%) | Còn lại: ${diff.currentDeadCount}`,
    );
    console.log(
      `Mới thêm: ${diff.added.length} | Đổi trạng thái: ${diff.statusChanged.length} | Cảnh báo xóa/mất caller Active: ${diff.removedActive.length}`,
    );

    if (diff.removedActive.length > 0) {
      console.error('\n⚠️  CẢNH BÁO: Phát hiện API đang dùng (Active) bị xóa hoặc mất caller:');
      for (const item of diff.removedActive) {
        console.error(
          `  - [${item.platform}] ${item.id} (${item.reason}, callers cũ: ${item.previousCallerCount}) — ${item.previousFiles.join(', ')}`,
        );
      }
      if (!opts.allowActiveRemoval) {
        console.error(
          '\n❌ Gate thất bại: có API Active bị ảnh hưởng. Kiểm tra lại hoặc truyền --allow-active-removal nếu có chủ đích.',
        );
        process.exit(2);
      }
    }

    console.log('✅ Hoàn tất kiểm tra tiến độ dọn dẹp working tree.');
    process.exit(0);
  }

  const scanRes = await scanHostApisFromLocalRepos({
    mode: opts.workingTree ? 'working_tree' : 'git_ref',
    branchId: opts.branch,
    iosRepoPath,
    androidRepoPath,
    iosRef: effectiveRef,
    androidRef: effectiveRef,
    explorerRootDir: rootDir,
  });

  const existing = loadHostApiRegistryForBranch(rootDir, opts.branch);
  const merged = mergeHostApiRegistries(existing, scanRes.scanned, scanRes.scannedPlatforms);
  const validation = validateHostApiRegistry(merged.registry);
  if (!validation.ok) {
    console.error('❌ Snapshot Host API không vượt qua schema validation:');
    for (const err of validation.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  const stats = computeHostApiStats(validation.data.entries);
  const modeTag = opts.write ? 'WRITE' : 'DRY-RUN';
  console.log(`\n=== [${modeTag}] Host API Lifecycle — ${opts.branch} ===`);
  console.log(
    `mode: ${validation.data.scanMeta.mode} | ios: ${validation.data.scanMeta.iosCommit?.slice(0, 8) ?? 'working'} (${validation.data.scanMeta.iosFileCount ?? 0} files) | android: ${validation.data.scanMeta.androidCommit?.slice(0, 8) ?? 'working'} (${validation.data.scanMeta.androidFileCount ?? 0} files) | ${scanRes.durationMs}ms`,
  );
  console.log(
    `total: ${stats.total} | active: ${stats.byStatus.active} | unused: ${stats.byStatus.unused} | commented_out: ${stats.byStatus.commented_out} | keep_exception: ${stats.byStatus.keep_exception} | removed: ${stats.byStatus.removed} | unreachableChain: ${stats.unreachableChainCount} | deadScreens: ${validation.data.deadScreens?.length ?? 0}`,
  );
  console.log(
    `added: ${merged.addedIds.length} | vanished: ${merged.vanishedIds.length} | reappeared: ${merged.reappearedIds.length} | skippedFiles: ${scanRes.skippedFilesCount}`,
  );

  for (const w of [...scanRes.warnings, ...merged.warnings, ...validation.warnings.slice(0, 10)]) {
    console.warn(`  ⚠️  ${w}`);
  }
  if (validation.warnings.length > 10) {
    console.warn(`  ⚠️  ... và ${validation.warnings.length - 10} cảnh báo khác.`);
  }

  if (
    opts.write &&
    merged.existingActiveCount >= 10 &&
    merged.massVanishRatio > 0.3 &&
    !opts.force
  ) {
    console.error(
      `❌ Từ chối ghi snapshot: có ${merged.vanishedIds.length}/${merged.existingActiveCount} (${Math.round(merged.massVanishRatio * 100)}%) endpoint biến mất đột ngột. Kiểm tra lại --branch/--ref hoặc thêm --force.`,
    );
    process.exit(1);
  }

  if (opts.write) {
    const saved = saveHostApiRegistryToDisk(rootDir, validation.data, opts.branch);
    console.log(`✅ Đã lưu data/${saved.file} (${saved.entryCount} endpoint).`);
  } else {
    console.log('ℹ️  Chế độ dry-run — thêm --write để lưu vào data/.');
  }
}

main().catch((err) => {
  console.error(`❌ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});

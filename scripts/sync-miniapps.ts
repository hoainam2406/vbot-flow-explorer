// scripts/sync-miniapps.ts
import fs from 'node:fs';
import path from 'node:path';
import { scanLocalMiniAppRepos } from '../plugins/devWorkspaceMiddleware.ts';
import { loadMiniAppRegistry, saveMiniAppRegistryToDisk } from '../plugins/flowDataPlugin.ts';
import { diffMiniAppApiSnapshot } from '../src/core/auditSyncEngine.ts';
import { buildMiniAppCatalogFromRegistry } from '../src/core/miniAppRegistryStore.ts';
import {
  applyLocalScanToRegistry,
  applySnapshotDiffToRegistry,
  MiniAppApiSnapshotSchema,
  type RegistrySyncResult,
} from '../src/core/miniAppRegistrySync.ts';
import { MINI_APP_CATALOG } from '../src/data/miniAppBridgeCatalog.ts';

const MAX_SNAPSHOT_FILE_BYTES = 2 * 1024 * 1024;
const BOOLEAN_FLAGS = new Set(['--scan-local', '--write', '--dry-run']);
const VALUE_FLAGS = new Set(['--file', '--parent-dir']);

function parseCliArgs(argv: string[]): {
  scanLocal: boolean;
  writeFlag: boolean;
  dryRunFlag: boolean;
  filePath?: string;
  parentDirArg?: string;
} {
  let scanLocal = false;
  let writeFlag = false;
  let dryRunFlag = false;
  let filePath: string | undefined;
  let parentDirArg: string | undefined;
  let positionalFile: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--') && arg.includes('=')) {
      const eqIdx = arg.indexOf('=');
      const flag = arg.slice(0, eqIdx);
      const rawVal = arg.slice(eqIdx + 1);
      if (!VALUE_FLAGS.has(flag)) {
        console.error(`❌ Cờ không hợp lệ hoặc không nhận giá trị: ${flag}`);
        process.exit(1);
      }
      const trimmed = rawVal.trim();
      if (!trimmed) {
        console.error(`❌ Cờ ${flag} thiếu giá trị hợp lệ.`);
        process.exit(1);
      }
      if (flag === '--file') filePath = trimmed;
      else if (flag === '--parent-dir') parentDirArg = trimmed;
      continue;
    }

    if (VALUE_FLAGS.has(arg)) {
      const next = argv[i + 1];
      if (next === undefined || !next.trim() || next.startsWith('-')) {
        console.error(`❌ Cờ ${arg} yêu cầu một giá trị hợp lệ ngay phía sau.`);
        process.exit(1);
      }
      const trimmed = next.trim();
      if (arg === '--file') filePath = trimmed;
      else if (arg === '--parent-dir') parentDirArg = trimmed;
      i += 1;
      continue;
    }

    if (BOOLEAN_FLAGS.has(arg)) {
      if (arg === '--scan-local') scanLocal = true;
      else if (arg === '--write') writeFlag = true;
      else if (arg === '--dry-run') dryRunFlag = true;
      continue;
    }

    if (arg.startsWith('-')) {
      console.error(`❌ Cờ không được hỗ trợ: ${arg}`);
      process.exit(1);
    }

    if (positionalFile !== undefined || filePath !== undefined) {
      console.error(`❌ Tham số thừa không hợp lệ: ${arg}`);
      process.exit(1);
    }
    positionalFile = arg;
  }

  const resolvedFilePath = filePath ?? positionalFile;
  if (scanLocal && resolvedFilePath) {
    console.error('❌ Không thể dùng đồng thời --scan-local và --file.');
    process.exit(1);
  }

  return {
    scanLocal,
    writeFlag,
    dryRunFlag,
    filePath: resolvedFilePath,
    parentDirArg,
  };
}

function printSyncResult(result: RegistrySyncResult, dryRun: boolean): void {
  const modeLabel = dryRun ? '[DRY-RUN] Kế hoạch cập nhật' : 'Kết quả đồng bộ';
  console.log(`\n=== ${modeLabel} data/miniapps.json ===`);
  console.log(
    `updated: ${result.updatedIds.length} | added: ${result.addedIds.length} | skipped: ${result.skippedIds.length} | warnings: ${result.warnings.length}`,
  );
  if (result.updatedIds.length > 0) {
    console.log(`  ↻ Updated: ${result.updatedIds.join(', ')}`);
  }
  if (result.addedIds.length > 0) {
    console.log(`  + Added: ${result.addedIds.join(', ')}`);
  }
  if (result.skippedIds.length > 0) {
    console.log(`  ⊘ Skipped: ${result.skippedIds.join(', ')}`);
  }
  for (const w of result.warnings) {
    console.warn(`  ⚠️  ${w}`);
  }
}

function persistOrPreview(
  rootDir: string,
  result: RegistrySyncResult,
  dryRunFlag: boolean,
  writeFlag: boolean,
): void {
  printSyncResult(result, dryRunFlag);
  if (dryRunFlag) {
    console.log('ℹ️  Chế độ --dry-run: không ghi thay đổi ra đĩa.');
    return;
  }
  if (writeFlag) {
    if (result.updatedIds.length === 0 && result.addedIds.length === 0) {
      console.log('ℹ️  Không có thay đổi để ghi.');
      return;
    }
    const saved = saveMiniAppRegistryToDisk(rootDir, result.registry);
    console.log(`✅ Đã ghi ${saved.file} (${saved.appCount} app, updatedAt: ${saved.updatedAt}).`);
  }
}

const { scanLocal, writeFlag, dryRunFlag, filePath, parentDirArg } = parseCliArgs(
  process.argv.slice(2),
);

if (writeFlag && !scanLocal && !filePath) {
  console.error(
    '❌ Cờ --write yêu cầu đi kèm --scan-local hoặc --file <duong-dan-snapshot-api-apps.json>.',
  );
  process.exit(1);
}

const rootDir = process.cwd();
const todayYmd = new Date().toISOString().slice(0, 10);
const registry = loadMiniAppRegistry(rootDir);
const catalog = registry ? buildMiniAppCatalogFromRegistry(registry) : MINI_APP_CATALOG;
const catalogSourceLabel = registry ? 'data/miniapps.json' : 'MINI_APP_CATALOG (fallback)';

if (scanLocal) {
  const parentDir = parentDirArg ? path.resolve(rootDir, parentDirArg) : path.resolve(rootDir, '..');
  const report = scanLocalMiniAppRepos({ parentDir, registry });

  console.log(`=== Mini App Drift Radar (${report.parentDir}) ===`);
  console.log(
    `Target SDK: @vbotma/sdk@${report.targetWebSdk ?? 'n/a'} | @vbotma/ui@${report.targetUiKit ?? 'n/a'}`,
  );
  console.log(
    `Đã quét ${report.items.length} repo vb-ma-* (tổng cảnh báo drift: ${report.issueCount}):\n`,
  );
  for (const item of report.items) {
    const status = item.driftIssues.length === 0 ? '✅' : '⚠️ ';
    const ver = item.manifestVersion ?? item.packageVersion ?? 'n/a';
    const sdk = item.webSdkVersion ?? 'n/a';
    const ui = item.uiKitVersion ?? 'n/a';
    console.log(`${status} ${item.repoName} (${item.appId}) · v${ver} · sdk ${sdk} · ui ${ui}`);
    for (const issue of item.driftIssues) {
      console.log(`     - ${issue}`);
    }
  }

  if (writeFlag || dryRunFlag) {
    if (!registry) {
      console.error('❌ Không tìm thấy data/miniapps.json để cập nhật.');
      process.exit(1);
    }
    const result = applyLocalScanToRegistry(registry, report, todayYmd);
    persistOrPreview(rootDir, result, dryRunFlag, writeFlag);
  }
  process.exit(0);
}

if (!filePath) {
  console.error(
    'Cách dùng:\n  pnpm sync:miniapps --file <duong-dan-snapshot-api-apps.json> [--dry-run] [--write]\n  pnpm sync:miniapps --scan-local [--parent-dir <thu-muc-cha>] [--dry-run] [--write]',
  );
  process.exit(1);
}

const resolved = path.resolve(rootDir, filePath);
if (!fs.existsSync(resolved)) {
  console.error(`❌ Không tìm thấy file snapshot: ${resolved}`);
  process.exit(1);
}

const stat = fs.statSync(resolved);
if (!stat.isFile()) {
  console.error(`❌ Đường dẫn snapshot không phải là file: ${resolved}`);
  process.exit(1);
}
if (stat.size > MAX_SNAPSHOT_FILE_BYTES) {
  console.error(
    `❌ File snapshot vượt giới hạn 2MB (${stat.size} bytes > ${MAX_SNAPSHOT_FILE_BYTES} bytes).`,
  );
  process.exit(1);
}

let raw: unknown;
try {
  raw = JSON.parse(fs.readFileSync(resolved, 'utf8')) as unknown;
} catch (err) {
  console.error(
    `❌ File snapshot không phải JSON hợp lệ: ${err instanceof Error ? err.message : String(err)}`,
  );
  process.exit(1);
}

const parsedSnapshot = MiniAppApiSnapshotSchema.safeParse(raw);
if (!parsedSnapshot.success) {
  console.error(
    `❌ Cấu trúc snapshot không hợp lệ:\n  - ${parsedSnapshot.error.issues
      .map((iss) => `${iss.path.join('.') || 'root'}: ${iss.message}`)
      .join('\n  - ')}`,
  );
  process.exit(1);
}

const diff = diffMiniAppApiSnapshot(parsedSnapshot.data, catalog);

console.log(`=== Đối chiếu Snapshot /api/apps với ${catalogSourceLabel} ===`);
console.log(`Khớp: ${diff.matchedCount} / ${catalog.length} app`);

if (diff.added.length > 0) {
  console.log(`\n➕ App mới trên Production chưa có trong Registry (${diff.added.length}):`);
  diff.added.forEach((a) => {
    console.log(`  - ${a.id} (${a.name}) [${a.category ?? 'n/a'}]`);
  });
}
if (diff.removed.length > 0) {
  console.log(`\n➖ App có trong Registry nhưng không có trong Snapshot (${diff.removed.length}):`);
  diff.removed.forEach((a) => {
    console.log(`  - ${a.id} (${a.nameVi}) [${a.category}]`);
  });
}
if (diff.categoryChanged.length > 0) {
  console.log(`\n🔀 Đổi nhóm danh mục (${diff.categoryChanged.length}):`);
  diff.categoryChanged.forEach((c) => {
    console.log(`  - ${c.id}: "${c.catalogCategory}" → "${c.apiCategory}"`);
  });
}
if (diff.added.length === 0 && diff.removed.length === 0 && diff.categoryChanged.length === 0) {
  console.log('✅ Registry hoàn toàn khớp với snapshot.');
}

if (writeFlag || dryRunFlag) {
  if (!registry) {
    console.error('❌ Không tìm thấy data/miniapps.json để cập nhật.');
    process.exit(1);
  }
  const result = applySnapshotDiffToRegistry(registry, diff, todayYmd);
  persistOrPreview(rootDir, result, dryRunFlag, writeFlag);
}

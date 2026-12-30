// scripts/audit-sync.ts
import fs from 'node:fs';
import path from 'node:path';
import {
  collectExistingMediaPaths,
  listAvailableBranches,
  loadMergedDatasetForBranch,
  loadMiniAppRegistry,
} from '../plugins/flowDataPlugin.ts';
import {
  auditCodeRefs,
  auditMediaCoverage,
  auditMiniAppConsistency,
} from '../src/core/auditSyncEngine.ts';
import { ALL_SANDBOX_COMMANDS } from '../src/core/miniAppContractBuilder.ts';
import { buildMiniAppCatalogFromRegistry } from '../src/core/miniAppRegistryStore.ts';
import {
  CORE_BRIDGE_SPECS,
  MINI_APP_CATALOG,
} from '../src/data/miniAppBridgeCatalog.ts';
import { MINI_APP_PERMISSION_PROFILES } from '../src/data/miniAppPermissionMatrix.ts';

const BOOLEAN_FLAGS = new Set(['--json', '--strict-refs', '--ci']);
const VALUE_FLAGS = new Set(['--branch', '--ios-dir', '--android-dir']);

function parseAuditArgs(argv: string[]): {
  isJson: boolean;
  strictRefs: boolean;
  requestedBranch?: string;
  iosDirArg?: string;
  androidDirArg?: string;
} {
  let isJson = false;
  let strictRefs = false;
  let requestedBranch: string | undefined;
  let iosDirArg: string | undefined;
  let androidDirArg: string | undefined;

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
      if (flag === '--branch') requestedBranch = trimmed;
      else if (flag === '--ios-dir') iosDirArg = trimmed;
      else if (flag === '--android-dir') androidDirArg = trimmed;
      continue;
    }

    if (VALUE_FLAGS.has(arg)) {
      const next = argv[i + 1];
      if (next === undefined || !next.trim() || next.startsWith('-')) {
        console.error(`❌ Cờ ${arg} yêu cầu một giá trị hợp lệ ngay phía sau.`);
        process.exit(1);
      }
      const trimmed = next.trim();
      if (arg === '--branch') requestedBranch = trimmed;
      else if (arg === '--ios-dir') iosDirArg = trimmed;
      else if (arg === '--android-dir') androidDirArg = trimmed;
      i += 1;
      continue;
    }

    if (BOOLEAN_FLAGS.has(arg)) {
      if (arg === '--json') isJson = true;
      else if (arg === '--strict-refs') strictRefs = true;
      continue;
    }

    if (arg.startsWith('-')) {
      console.error(`❌ Cờ không được hỗ trợ: ${arg}`);
      process.exit(1);
    }

    console.error(`❌ Tham số không hợp lệ: ${arg}`);
    process.exit(1);
  }

  return { isJson, strictRefs, requestedBranch, iosDirArg, androidDirArg };
}

const { isJson, strictRefs, requestedBranch, iosDirArg, androidDirArg } = parseAuditArgs(
  process.argv.slice(2),
);
const iosDir = iosDirArg ?? process.env.VBOT_IOS_DIR;
const androidDir = androidDirArg ?? process.env.VBOT_ANDROID_DIR;

const rootDir = process.cwd();
const registry = loadMiniAppRegistry(rootDir);
const effectiveCatalog = registry
  ? buildMiniAppCatalogFromRegistry(registry)
  : MINI_APP_CATALOG;
const betaAppIds = new Set(
  registry ? registry.apps.filter((a) => a.lifecycle === 'beta').map((a) => a.id) : [],
);
const availableBranches = listAvailableBranches(rootDir);
if (requestedBranch && !availableBranches.some((b) => b.id === requestedBranch)) {
  console.error(
    `❌ Không tìm thấy nhánh "${requestedBranch}". Các nhánh hợp lệ: ${availableBranches.map((b) => b.id).join(', ')}`,
  );
  process.exit(1);
}

const targetBranchIds = requestedBranch
  ? [requestedBranch]
  : availableBranches.map((b) => b.id);

const reports = targetBranchIds.map((branchId) => {
  const dataset = loadMergedDatasetForBranch(rootDir, branchId);
  const existingMedia = collectExistingMediaPaths(rootDir, dataset);

  const miniAppReport = auditMiniAppConsistency(
    dataset,
    effectiveCatalog,
    MINI_APP_PERMISSION_PROFILES,
    ALL_SANDBOX_COMMANDS,
    CORE_BRIDGE_SPECS,
    betaAppIds,
  );
  const mediaReport = auditMediaCoverage(dataset, existingMedia);
  const codeRefReport = auditCodeRefs(dataset, {
    iosDir,
    androidDir,
    fileExists: (abs) => fs.existsSync(abs),
    joinPath: (base, rel) => path.resolve(base, rel),
  });

  const hasMissingCodeRefs =
    strictRefs &&
    (codeRefReport.missingIos.length > 0 || codeRefReport.missingAndroid.length > 0);
  const branchFailed = miniAppReport.errors.length > 0 || hasMissingCodeRefs;

  return {
    branchId,
    miniAppReport,
    mediaReport: {
      total: mediaReport.total,
      present: mediaReport.present,
      missing: mediaReport.missing,
    },
    codeRefReport,
    failed: branchFailed,
  };
});

const failed = reports.some((r) => r.failed);

if (isJson) {
  if (reports.length === 1) {
    const [single] = reports;
    console.log(
      JSON.stringify(
        {
          branchId: single.branchId,
          miniAppReport: single.miniAppReport,
          mediaReport: single.mediaReport,
          codeRefReport: single.codeRefReport,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(
      JSON.stringify(
        {
          branches: reports.map(({ branchId, miniAppReport, mediaReport, codeRefReport }) => ({
            branchId,
            miniAppReport,
            mediaReport,
            codeRefReport,
          })),
        },
        null,
        2,
      ),
    );
  }
} else {
  for (const r of reports) {
    console.log(`=== VBot Flow Explorer · Audit & Sync [${r.branchId}] ===`);
    console.log(
      `Mini App Consistency: ${r.miniAppReport.stats.catalogCount} catalog / ${r.miniAppReport.stats.profileCount} profiles / ${r.miniAppReport.stats.datasetMiniAppRefs} node refs`,
    );
    if (r.miniAppReport.errors.length > 0) {
      console.error('❌ Errors:');
      r.miniAppReport.errors.forEach((e) => {
        console.error(`  - ${e}`);
      });
    }
    if (r.miniAppReport.warnings.length > 0) {
      console.warn('⚠️  Warnings:');
      r.miniAppReport.warnings.forEach((w) => {
        console.warn(`  - ${w}`);
      });
    }

    console.log(
      `Media Coverage: ${r.mediaReport.present}/${r.mediaReport.total} ảnh/video đã có trong public/ (thiếu ${r.mediaReport.missing})`,
    );

    console.log(
      `Code Refs: ${r.codeRefReport.totalRefs} file (${r.codeRefReport.iosCount} iOS, ${r.codeRefReport.androidCount} Android)`,
    );
    for (const w of r.codeRefReport.warnings) {
      console.log(`ℹ️  ${w}`);
    }
    if (r.codeRefReport.missingIos.length > 0) {
      console.warn(`⚠️  Missing iOS codeRefs (${r.codeRefReport.missingIos.length}):`);
      r.codeRefReport.missingIos.forEach((m) => {
        console.warn(`  - ${m.ref} (nodes: ${m.nodeIds.join(', ')})`);
      });
    }
    if (r.codeRefReport.missingAndroid.length > 0) {
      console.warn(`⚠️  Missing Android codeRefs (${r.codeRefReport.missingAndroid.length}):`);
      r.codeRefReport.missingAndroid.forEach((m) => {
        console.warn(`  - ${m.ref} (nodes: ${m.nodeIds.join(', ')})`);
      });
    }

    if (!r.failed) {
      console.log(`✅ [${r.branchId}] Audit hoàn tất — dữ liệu đồng bộ.`);
    }
  }
}

if (failed) {
  process.exit(1);
}

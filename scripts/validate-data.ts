// scripts/validate-data.ts
import {
  listAvailableBranches,
  loadCodebaseRegistryForBranch,
  loadHostApiRegistryForBranch,
  loadRealtimeEventsRegistryForBranch,
  loadMergedDatasetForBranch,
  loadMiniAppRegistry,
  loadMiniAppUiCatalog,
  loadSdkRegistryForBranch,
} from '../plugins/flowDataPlugin';
import { validateCodebaseRegistry } from '../src/data/codebaseSchema';
import { validateHostApiRegistry } from '../src/data/hostApiSchema';
import { validateRealtimeEventsRegistry } from '../src/data/realtimeEventSchema';
import { validateMiniAppRegistry } from '../src/data/miniAppRegistrySchema';
import { MINI_APP_CATALOG } from '../src/data/miniAppBridgeCatalog';
import { validateMiniAppUiCatalog } from '../src/data/miniAppUiSchema';
import type { MergedFlowDataset } from '../src/data/schema';
import { validateSdkRegistry } from '../src/data/sdkSchema';

function collectDatasetNodeIds(dataset: MergedFlowDataset): Set<string> {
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
const branches = listAvailableBranches(rootDir);
let hasError = false;

for (const branch of branches) {
  let knownNodeIds: Set<string> | undefined;
  let knownSdkIds: Set<string> | undefined;
  try {
    const merged = loadMergedDatasetForBranch(rootDir, branch.id);
    knownNodeIds = collectDatasetNodeIds(merged);
    const branchCount = merged.branches.length;
    const subtreeCount = Object.keys(merged.subtreesByParentId).length;
    console.log(
      `✅ [${branch.id}] Flow dataset hợp lệ (${branchCount} nhánh chính, ${subtreeCount} subtree).`,
    );
  } catch (err) {
    hasError = true;
    console.error(
      `❌ [${branch.id}] Data validation failed:\n  - ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  try {
    const sdkReg = loadSdkRegistryForBranch(rootDir, branch.id);
    knownSdkIds = new Set(sdkReg.sdks.map((s) => s.id));
    const sdkValidation = validateSdkRegistry(sdkReg, knownNodeIds);
    if (!sdkValidation.ok) {
      hasError = true;
      console.error(
        `❌ [${branch.id}] SDK registry validation failed:\n  - ${sdkValidation.errors.join('\n  - ')}`,
      );
    } else {
      const releaseCount = sdkValidation.data.sdks.reduce((sum, s) => sum + s.releases.length, 0);
      console.log(
        `✅ [${branch.id}] SDK registry hợp lệ (${sdkValidation.data.sdks.length} SDK, ${releaseCount} release, ${sdkValidation.data.compatibilityMatrix.length} dòng tương thích).`,
      );
      for (const warn of sdkValidation.warnings) {
        console.warn(`⚠️  [${branch.id}] SDK warning: ${warn}`);
      }
    }
  } catch (err) {
    hasError = true;
    console.error(
      `❌ [${branch.id}] SDK registry validation failed:\n  - ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  try {
    const codebaseReg = loadCodebaseRegistryForBranch(rootDir, branch.id);
    const codebaseValidation = validateCodebaseRegistry(codebaseReg, knownNodeIds, knownSdkIds);
    if (!codebaseValidation.ok) {
      hasError = true;
      console.error(
        `❌ [${branch.id}] Codebase registry validation failed:\n  - ${codebaseValidation.errors.join('\n  - ')}`,
      );
    } else {
      const symCount = codebaseValidation.data.files.reduce((sum, f) => sum + f.symbols.length, 0);
      console.log(
        `✅ [${branch.id}] Codebase registry hợp lệ (${codebaseValidation.data.files.length} file, ${symCount} symbol, ${codebaseValidation.data.playbooks.length} playbook).`,
      );
      for (const warn of codebaseValidation.warnings) {
        console.warn(`⚠️  [${branch.id}] Codebase warning: ${warn}`);
      }
    }
  } catch (err) {
    hasError = true;
    console.error(
      `❌ [${branch.id}] Codebase registry validation failed:\n  - ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  try {
    const hostApiReg = loadHostApiRegistryForBranch(rootDir, branch.id);
    if (!hostApiReg) {
      console.log(`ℹ️  [${branch.id}] Chưa có snapshot host-apis.json (bỏ qua).`);
    } else {
      const hostApiValidation = validateHostApiRegistry(hostApiReg, knownNodeIds);
      if (!hostApiValidation.ok) {
        hasError = true;
        console.error(
          `❌ [${branch.id}] Host API registry validation failed:\n  - ${hostApiValidation.errors.join('\n  - ')}`,
        );
      } else {
        console.log(
          `✅ [${branch.id}] Host API registry hợp lệ (${hostApiValidation.data.entries.length} endpoint, mode ${hostApiValidation.data.scanMeta.mode}).`,
        );
        for (const warn of hostApiValidation.warnings) {
          console.warn(`⚠️  [${branch.id}] Host API warning: ${warn}`);
        }
      }
    }
  } catch (err) {
    hasError = true;
    console.error(
      `❌ [${branch.id}] Host API registry validation failed:\n  - ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  try {
    const rtReg = loadRealtimeEventsRegistryForBranch(rootDir, branch.id);
    if (!rtReg) {
      console.log(`ℹ️  [${branch.id}] Chưa có snapshot realtime-events.json (bỏ qua).`);
    } else {
      const rtValidation = validateRealtimeEventsRegistry(rtReg);
      if (!rtValidation.ok) {
        hasError = true;
        console.error(
          `❌ [${branch.id}] Realtime Events registry validation failed:\n  - ${rtValidation.errors.join('\n  - ')}`,
        );
      } else {
        console.log(
          `✅ [${branch.id}] Realtime Events registry hợp lệ (${rtValidation.data.entries.length} mục).`,
        );
      }
    }
  } catch (err) {
    hasError = true;
    console.error(
      `❌ [${branch.id}] Realtime Events validation failed:\n  - ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

try {
  const uiCatalog = loadMiniAppUiCatalog(rootDir);
  if (uiCatalog) {
    const uiValidation = validateMiniAppUiCatalog(uiCatalog);
    if (!uiValidation.ok) {
      hasError = true;
      console.error(
        `❌ Mini App UI catalog validation failed:\n  - ${uiValidation.errors.join('\n  - ')}`,
      );
    } else {
      console.log(
        `✅ Mini App UI catalog hợp lệ (${uiValidation.data.packageName}@${uiValidation.data.version}, ${uiValidation.data.components.length} component).`,
      );
    }
  }
} catch (err) {
  hasError = true;
  console.error(
    `❌ Mini App UI catalog validation failed:\n  - ${err instanceof Error ? err.message : String(err)}`,
  );
}

try {
  const maReg = loadMiniAppRegistry(rootDir);
  if (maReg) {
    const maValidation = validateMiniAppRegistry(maReg);
    if (!maValidation.ok) {
      hasError = true;
      console.error(
        `❌ Mini App registry validation failed:\n  - ${maValidation.errors.join('\n  - ')}`,
      );
    } else {
      const regIds = new Set(maValidation.data.apps.map((a) => a.id));
      const missingCatalog = MINI_APP_CATALOG.filter((c) => !regIds.has(c.id)).map((c) => c.id);
      if (missingCatalog.length > 0) {
        console.warn(
          `⚠️  data/miniapps.json thiếu ${missingCatalog.length} app so với MINI_APP_CATALOG (legacy): ${missingCatalog.join(', ')}`,
        );
      }
      console.log(
        `✅ Mini App registry hợp lệ (${maValidation.data.apps.length} app, target SDK ${maValidation.data.targetSdkVersions.webSdk} / UI ${maValidation.data.targetSdkVersions.uiKit}).`,
      );
      for (const warn of maValidation.warnings) {
        console.warn(`⚠️  Mini App registry warning: ${warn}`);
      }
    }
  }
} catch (err) {
  hasError = true;
  console.error(
    `❌ Mini App registry validation failed:\n  - ${err instanceof Error ? err.message : String(err)}`,
  );
}

if (hasError) {
  process.exit(1);
}

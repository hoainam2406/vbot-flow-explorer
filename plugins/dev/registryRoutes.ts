// plugins/dev/registryRoutes.ts
import fs from 'node:fs';
import path from 'node:path';
import type { ViteDevServer } from 'vite';
import {
  applyDraftPatchesToRawFiles,
  DraftPatchSchema,
  type DraftPatch,
} from '../../src/core/datasetDraftStore.ts';
import { mergeDataset } from '../../src/core/graphEngine.ts';
import {
  validateCodebaseRegistry,
  type CodebaseRegistryFile,
} from '../../src/data/codebaseSchema.ts';
import {
  isSafeHostApiBranchId,
  validateHostApiRegistry,
  type HostApiRegistryFile,
} from '../../src/data/hostApiSchema.ts';
import {
  validateRealtimeEventsRegistry,
  type RealtimeEventsRegistryFile,
} from '../../src/data/realtimeEventSchema.ts';
import {
  validateMiniAppRegistry,
  type MiniAppRegistryFile,
} from '../../src/data/miniAppRegistrySchema.ts';
import {
  validateMiniAppUiCatalog,
  type MiniAppUiCatalogFile,
} from '../../src/data/miniAppUiSchema.ts';
import {
  BranchManifestSchema,
  type AppManifest,
  type BranchManifest,
  type FlowBranchInfo,
  type FlowModuleFile,
  type FlowNodeData,
  type MergedFlowDataset,
  type SourceFileMap,
} from '../../src/data/schema.ts';
import { validateSdkRegistry, type SdkRegistryFile } from '../../src/data/sdkSchema.ts';
import { validateDataset } from '../../src/data/validateDataset.ts';
import {
  DevPatchError,
  getServerPort,
  handleDevJsonPost,
  readJsonBodyWithLimit,
  sendJson,
  validateDevRequest,
  writeFileAtomic,
} from './httpUtils.ts';

export const SAFE_BRANCH_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const SAFE_MODULE_NAME_RE = /^[a-z0-9-]+$/i;
const MAX_PATCH_BODY_BYTES = 5 * 1024 * 1024;
const MAX_SDK_SAVE_BODY_BYTES = 2 * 1024 * 1024;
const MAX_HOST_API_SAVE_BODY_BYTES = 2 * 1024 * 1024;

export function collectTechOnlyMediaPaths(dataset: MergedFlowDataset): string[] {
  const publicSrcs = new Set<string>();
  const techSrcs = new Set<string>();
  const visitedParents = new Set<string>();

  const inspectNode = (node: FlowNodeData, parentIsTech = false) => {
    const nodeIsTech = parentIsTech || node.audience === 'tech';
    for (const m of node.media ?? []) {
      if (nodeIsTech || m.audience === 'tech') {
        techSrcs.add(m.src);
      } else {
        publicSrcs.add(m.src);
      }
    }
    const childSubtree = dataset.subtreesByParentId[node.id];
    if (childSubtree && !visitedParents.has(node.id)) {
      visitedParents.add(node.id);
      for (const child of childSubtree.nodes) {
        inspectNode(child, nodeIsTech);
      }
    }
  };

  inspectNode(dataset.rootNode);
  for (const branch of dataset.branches) {
    inspectNode(branch);
  }
  for (const [parentId, sub] of Object.entries(dataset.subtreesByParentId)) {
    if (visitedParents.has(parentId)) continue;
    visitedParents.add(parentId);
    for (const node of sub.nodes) {
      inspectNode(node, false);
    }
  }

  return [...techSrcs].filter((src) => !publicSrcs.has(src));
}

export function collectExistingMediaPaths(
  rootDir: string,
  dataset: MergedFlowDataset,
): string[] {
  const publicDir = path.resolve(rootDir, 'public');
  const found = new Set<string>();

  const inspectNodes = (nodes: FlowNodeData[]) => {
    for (const node of nodes) {
      for (const m of node.media ?? []) {
        const cleanRel = m.src.replace(/^\/+/, '');
        if (!cleanRel) continue;
        const fullPath = path.resolve(publicDir, cleanRel);
        if (fullPath.startsWith(publicDir + path.sep) && fs.existsSync(fullPath)) {
          found.add(`/${cleanRel.replace(/\\/g, '/')}`);
        }
      }
    }
  };

  inspectNodes([dataset.rootNode, ...dataset.branches]);
  for (const sub of Object.values(dataset.subtreesByParentId)) {
    inspectNodes(sub.nodes);
  }
  return [...found].sort();
}

export function hasRealMediaFiles(rootDir: string, dataset: MergedFlowDataset): boolean {
  return collectExistingMediaPaths(rootDir, dataset).length > 0;
}

export function buildSourceFileMap(
  manifest: AppManifest,
  modules: FlowModuleFile[],
): SourceFileMap {
  const subtrees: Record<string, string> = {};
  for (const parentId of Object.keys(manifest.inlineSubtrees ?? {})) {
    subtrees[parentId] = 'app.json';
  }
  modules.forEach((mod, idx) => {
    const modNameFromIndex =
      manifest.moduleFiles.length === modules.length ? manifest.moduleFiles[idx] : undefined;
    const modNameFromId = manifest.moduleFiles.find(
      (f) => f === mod.moduleId || `mod-${f}` === mod.moduleId,
    );
    const fileBase = modNameFromIndex ?? modNameFromId ?? mod.moduleId;
    for (const parentId of Object.keys(mod.subtrees)) {
      subtrees[parentId] = `modules/${fileBase}.json`;
    }
  });
  return {
    subtrees,
    moduleFiles: [...manifest.moduleFiles],
  };
}

function readBaseManifest(dataDir: string): AppManifest {
  return JSON.parse(fs.readFileSync(path.join(dataDir, 'app.json'), 'utf8')) as AppManifest;
}

export function resolveDefaultBranchId(manifest: AppManifest): string {
  return manifest.app.techBranch?.trim() || 'Nam-dev';
}

export function resolveBranchDir(dataDir: string, branchId: string): string {
  const cleanId = branchId.trim();
  if (!isSafeHostApiBranchId(cleanId)) {
    throw new DevPatchError(`Tên nhánh không hợp lệ: "${branchId}"`, 400);
  }
  const branchesRoot = path.resolve(dataDir, 'branches');
  const branchDir = path.resolve(branchesRoot, cleanId);
  if (!branchDir.startsWith(branchesRoot + path.sep)) {
    throw new DevPatchError(`Đường dẫn nhánh vượt phạm vi cho phép: "${branchId}"`, 400);
  }
  if (fs.existsSync(branchDir)) {
    if (fs.lstatSync(branchDir).isSymbolicLink()) {
      throw new DevPatchError(`Thư mục nhánh "${branchId}" không được là symlink.`, 400);
    }
    const realBranchesRoot = fs.realpathSync(branchesRoot);
    const realBranchDir = fs.realpathSync(branchDir);
    if (!realBranchDir.startsWith(realBranchesRoot + path.sep)) {
      throw new DevPatchError(`Thư mục nhánh "${branchId}" vượt phạm vi cho phép.`, 400);
    }
  }
  return branchDir;
}

export function readBranchManifest(branchDir: string, expectedId: string): BranchManifest {
  const branchJsonPath = path.join(branchDir, 'branch.json');
  if (!fs.existsSync(branchJsonPath)) {
    throw new DevPatchError(`Không tìm thấy cấu hình nhánh "${expectedId}/branch.json".`, 404);
  }
  const raw = JSON.parse(fs.readFileSync(branchJsonPath, 'utf8')) as unknown;
  const parsed = BranchManifestSchema.parse(raw);
  if (parsed.id !== expectedId) {
    throw new Error(
      `Branch id mismatch: directory "${expectedId}" contains branch.json with id "${parsed.id}"`,
    );
  }
  return parsed;
}

export function listAvailableBranches(rootDir: string): FlowBranchInfo[] {
  const dataDir = path.join(rootDir, 'data');
  const baseManifest = readBaseManifest(dataDir);
  const defaultId = resolveDefaultBranchId(baseManifest);
  const result: FlowBranchInfo[] = [
    {
      id: defaultId,
      label: defaultId,
      description: 'Nhánh chuẩn mặc định (iOS & Android)',
      isDefault: true,
    },
  ];

  const branchesDir = path.join(dataDir, 'branches');
  if (!fs.existsSync(branchesDir)) {
    return result;
  }

  const entries = fs
    .readdirSync(branchesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && SAFE_BRANCH_ID_RE.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    const branchDir = path.join(branchesDir, entry.name);
    const branchJsonPath = path.join(branchDir, 'branch.json');
    if (!fs.existsSync(branchJsonPath)) continue;
    const branchManifest = readBranchManifest(branchDir, entry.name);
    if (branchManifest.id === defaultId) continue;
    result.push({
      id: branchManifest.id,
      label: branchManifest.label,
      ...(branchManifest.description ? { description: branchManifest.description } : {}),
      isDefault: false,
    });
  }

  return result;
}

export function loadMergedDatasetForBranch(
  rootDir: string,
  branchId?: string,
): MergedFlowDataset {
  const dataDir = path.join(rootDir, 'data');
  const baseManifest = readBaseManifest(dataDir);
  const defaultId = resolveDefaultBranchId(baseManifest);
  const cleanBranchId = branchId?.trim();

  if (!cleanBranchId || cleanBranchId === defaultId) {
    const modules = baseManifest.moduleFiles.map((name) => {
      if (!SAFE_MODULE_NAME_RE.test(name)) {
        throw new Error(`Invalid module filename "${name}"`);
      }
      return JSON.parse(
        fs.readFileSync(path.join(dataDir, 'modules', `${name}.json`), 'utf8'),
      ) as FlowModuleFile;
    });

    const errors = validateDataset(baseManifest, modules);
    if (errors.length > 0) {
      throw new Error(`Flow dataset validation error:\n${errors.join('\n')}`);
    }
    return {
      ...mergeDataset(baseManifest, modules),
      sourceFileMap: buildSourceFileMap(baseManifest, modules),
    };
  }

  const branchDir = resolveBranchDir(dataDir, cleanBranchId);
  if (!fs.existsSync(branchDir)) {
    throw new DevPatchError(`Không tìm thấy thư mục nhánh "${cleanBranchId}".`, 404);
  }
  const branchManifest = readBranchManifest(branchDir, cleanBranchId);

  const branchAppPath = path.join(branchDir, 'app.json');
  const rawManifest = fs.existsSync(branchAppPath)
    ? (JSON.parse(fs.readFileSync(branchAppPath, 'utf8')) as AppManifest)
    : baseManifest;

  const effectiveManifest: AppManifest = {
    ...rawManifest,
    app: {
      ...rawManifest.app,
      ...(branchManifest.appOverrides ?? {}),
      techBranch: branchManifest.appOverrides?.techBranch ?? branchManifest.id,
    },
  };

  const modules = effectiveManifest.moduleFiles.map((name) => {
    if (!SAFE_MODULE_NAME_RE.test(name)) {
      throw new Error(`Invalid module filename "${name}"`);
    }
    const branchModPath = path.join(branchDir, 'modules', `${name}.json`);
    const baseModPath = path.join(dataDir, 'modules', `${name}.json`);
    const targetModPath = fs.existsSync(branchModPath) ? branchModPath : baseModPath;
    return JSON.parse(fs.readFileSync(targetModPath, 'utf8')) as FlowModuleFile;
  });

  const errors = validateDataset(effectiveManifest, modules);
  if (errors.length > 0) {
    throw new Error(`Flow dataset validation error (${cleanBranchId}):\n${errors.join('\n')}`);
  }
  return {
    ...mergeDataset(effectiveManifest, modules),
    sourceFileMap: buildSourceFileMap(effectiveManifest, modules),
  };
}

export function loadMergedDataset(rootDir: string): MergedFlowDataset {
  return loadMergedDatasetForBranch(rootDir);
}

export function applyDevPatchesToDisk(
  rootDir: string,
  rawPatches: unknown,
  branchId?: string,
): { ok: true; changedFiles: string[]; appliedCount: number } {
  if (!Array.isArray(rawPatches) || rawPatches.length === 0) {
    throw new DevPatchError('Danh sách patch phải là mảng không rỗng.', 400);
  }

  const patches: DraftPatch[] = [];
  for (let i = 0; i < rawPatches.length; i += 1) {
    const parsed = DraftPatchSchema.safeParse(rawPatches[i]);
    if (!parsed.success) {
      throw new DevPatchError(
        `Patch thứ ${i + 1} không đúng định dạng: ${parsed.error.message}`,
        400,
      );
    }
    patches.push(parsed.data);
  }

  const dataDir = path.resolve(rootDir, 'data');
  const modulesDir = path.resolve(dataDir, 'modules');
  const manifestPath = path.resolve(dataDir, 'app.json');
  if (!fs.existsSync(manifestPath)) {
    throw new DevPatchError('Không tìm thấy data/app.json.', 404);
  }

  const baseManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as AppManifest;
  const defaultBranchId = resolveDefaultBranchId(baseManifest);
  const cleanBranchId = branchId?.trim();
  const isBranchOverride = Boolean(cleanBranchId && cleanBranchId !== defaultBranchId);

  let targetManifestPath = manifestPath;
  let targetModulesDir = modulesDir;
  let manifest: AppManifest = baseManifest;

  if (isBranchOverride && cleanBranchId) {
    const branchDir = resolveBranchDir(dataDir, cleanBranchId);
    if (!fs.existsSync(branchDir)) {
      throw new DevPatchError(`Không tìm thấy thư mục nhánh "${cleanBranchId}".`, 404);
    }
    const branchManifest = readBranchManifest(branchDir, cleanBranchId);
    const branchAppPath = path.resolve(branchDir, 'app.json');
    const rawBranchManifest = fs.existsSync(branchAppPath)
      ? (JSON.parse(fs.readFileSync(branchAppPath, 'utf8')) as AppManifest)
      : baseManifest;
    manifest = {
      ...rawBranchManifest,
      app: {
        ...rawBranchManifest.app,
        ...(branchManifest.appOverrides ?? {}),
        techBranch: branchManifest.appOverrides?.techBranch ?? branchManifest.id,
      },
    };
    targetManifestPath = branchAppPath;
    targetModulesDir = path.resolve(branchDir, 'modules');
  }

  const whitelistedModules = new Set(manifest.moduleFiles);
  const modulesByFile: Record<string, FlowModuleFile> = {};

  for (const modName of manifest.moduleFiles) {
    if (!SAFE_MODULE_NAME_RE.test(modName)) {
      throw new DevPatchError(`Tên module không hợp lệ: "${modName}"`, 400);
    }
    const baseModPath = path.resolve(modulesDir, `${modName}.json`);
    if (!baseModPath.startsWith(modulesDir + path.sep)) {
      throw new DevPatchError(`Đường dẫn module vượt phạm vi cho phép: "${modName}"`, 400);
    }
    let sourceModPath = baseModPath;
    if (isBranchOverride) {
      const branchModPath = path.resolve(targetModulesDir, `${modName}.json`);
      if (!branchModPath.startsWith(targetModulesDir + path.sep)) {
        throw new DevPatchError(`Đường dẫn module nhánh vượt phạm vi cho phép: "${modName}"`, 400);
      }
      if (fs.existsSync(branchModPath)) {
        sourceModPath = branchModPath;
      }
    }
    modulesByFile[modName] = JSON.parse(fs.readFileSync(sourceModPath, 'utf8')) as FlowModuleFile;
  }

  const applied = applyDraftPatchesToRawFiles(manifest, modulesByFile, patches);
  if (applied.errors.length > 0) {
    throw new DevPatchError(applied.errors[0], 400, applied.errors);
  }

  const reportedChangedFiles: string[] = [];
  for (const relFile of applied.changedFiles) {
    if (relFile === 'app.json') {
      writeFileAtomic(targetManifestPath, JSON.stringify(applied.manifest, null, 2) + '\n');
      reportedChangedFiles.push(
        isBranchOverride ? `branches/${cleanBranchId}/app.json` : 'app.json',
      );
      continue;
    }
    const match = /^modules\/([a-z0-9-]+)\.json$/i.exec(relFile);
    if (!match || !whitelistedModules.has(match[1])) {
      throw new DevPatchError(`File đích không nằm trong danh sách cho phép: "${relFile}"`, 400);
    }
    const modName = match[1];
    const targetPath = path.resolve(targetModulesDir, `${modName}.json`);
    if (!targetPath.startsWith(targetModulesDir + path.sep)) {
      throw new DevPatchError(`Đường dẫn ghi file không hợp lệ: "${relFile}"`, 400);
    }
    const modContent = applied.modulesByFile[modName];
    if (!modContent) {
      throw new DevPatchError(`Thiếu dữ liệu module "${modName}" để ghi.`, 400);
    }
    writeFileAtomic(targetPath, JSON.stringify(modContent, null, 2) + '\n');
    reportedChangedFiles.push(
      isBranchOverride
        ? `branches/${cleanBranchId}/modules/${modName}.json`
        : `modules/${modName}.json`,
    );
  }

  return {
    ok: true,
    changedFiles: reportedChangedFiles,
    appliedCount: patches.length,
  };
}

export function loadSdkRegistryForBranch(
  rootDir: string,
  branchId?: string,
): SdkRegistryFile {
  const dataDir = path.join(rootDir, 'data');
  const baseManifest = readBaseManifest(dataDir);
  const defaultId = resolveDefaultBranchId(baseManifest);
  const cleanBranchId = branchId?.trim();

  let targetPath = path.join(dataDir, 'sdks.json');
  if (cleanBranchId && cleanBranchId !== defaultId) {
    const branchDir = resolveBranchDir(dataDir, cleanBranchId);
    if (!fs.existsSync(branchDir)) {
      throw new DevPatchError(`Không tìm thấy thư mục nhánh "${cleanBranchId}".`, 404);
    }
    const branchSdksPath = path.join(branchDir, 'sdks.json');
    if (fs.existsSync(branchSdksPath)) {
      targetPath = branchSdksPath;
    }
  }

  if (!fs.existsSync(targetPath)) {
    throw new DevPatchError('Không tìm thấy dữ liệu data/sdks.json.', 404);
  }

  const raw = JSON.parse(fs.readFileSync(targetPath, 'utf8')) as unknown;
  const validated = validateSdkRegistry(raw);
  if (!validated.ok) {
    throw new Error(`SDK registry validation error:\n${validated.errors.join('\n')}`);
  }
  return validated.data;
}

export function loadMiniAppUiCatalog(rootDir: string): MiniAppUiCatalogFile | null {
  const targetPath = path.join(rootDir, 'data', 'miniapp-ui-catalog.json');
  if (!fs.existsSync(targetPath)) {
    return null;
  }
  const raw = JSON.parse(fs.readFileSync(targetPath, 'utf8')) as unknown;
  const validated = validateMiniAppUiCatalog(raw);
  if (!validated.ok) {
    throw new Error(`Mini App UI catalog validation error:\n${validated.errors.join('\n')}`);
  }
  return validated.data;
}

export function loadMiniAppRegistry(rootDir: string): MiniAppRegistryFile | null {
  const targetPath = path.join(rootDir, 'data', 'miniapps.json');
  if (!fs.existsSync(targetPath)) {
    return null;
  }
  const raw = JSON.parse(fs.readFileSync(targetPath, 'utf8')) as unknown;
  const validated = validateMiniAppRegistry(raw);
  if (!validated.ok) {
    throw new Error(`Mini App registry validation error:\n${validated.errors.join('\n')}`);
  }
  return validated.data;
}

export function saveMiniAppRegistryToDisk(
  rootDir: string,
  rawRegistry: unknown,
): { ok: true; file: string; appCount: number; updatedAt: string } {
  const validated = validateMiniAppRegistry(rawRegistry);
  if (!validated.ok) {
    throw new DevPatchError(
      validated.errors[0] ?? 'Dữ liệu Mini App registry không hợp lệ.',
      400,
      validated.errors,
    );
  }
  const targetPath = path.resolve(rootDir, 'data', 'miniapps.json');
  writeFileAtomic(targetPath, JSON.stringify(validated.data, null, 2) + '\n');
  return {
    ok: true,
    file: 'data/miniapps.json',
    appCount: validated.data.apps.length,
    updatedAt: validated.data.updatedAt,
  };
}

export function saveSdkRegistryToDisk(
  rootDir: string,
  rawRegistry: unknown,
  branchId?: string,
): { ok: true; file: string; sdkCount: number; releaseCount: number } {
  const validated = validateSdkRegistry(rawRegistry);
  if (!validated.ok) {
    throw new DevPatchError(validated.errors[0] ?? 'Dữ liệu SDK không hợp lệ.', 400, validated.errors);
  }

  const dataDir = path.resolve(rootDir, 'data');
  const manifestPath = path.resolve(dataDir, 'app.json');
  if (!fs.existsSync(manifestPath)) {
    throw new DevPatchError('Không tìm thấy data/app.json.', 404);
  }

  const baseManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as AppManifest;
  const defaultBranchId = resolveDefaultBranchId(baseManifest);
  const cleanBranchId = branchId?.trim();
  const isBranchOverride = Boolean(cleanBranchId && cleanBranchId !== defaultBranchId);

  let targetPath = path.resolve(dataDir, 'sdks.json');
  let reportedFile = 'sdks.json';

  if (isBranchOverride && cleanBranchId) {
    const branchDir = resolveBranchDir(dataDir, cleanBranchId);
    if (!fs.existsSync(branchDir)) {
      throw new DevPatchError(`Không tìm thấy thư mục nhánh "${cleanBranchId}".`, 404);
    }
    readBranchManifest(branchDir, cleanBranchId);
    targetPath = path.resolve(branchDir, 'sdks.json');
    if (!targetPath.startsWith(branchDir + path.sep)) {
      throw new DevPatchError(`Đường dẫn lưu SDK vượt phạm vi nhánh "${cleanBranchId}".`, 400);
    }
    reportedFile = `branches/${cleanBranchId}/sdks.json`;
  }

  writeFileAtomic(targetPath, JSON.stringify(validated.data, null, 2) + '\n');
  const releaseCount = validated.data.sdks.reduce((sum, s) => sum + s.releases.length, 0);
  return {
    ok: true,
    file: reportedFile,
    sdkCount: validated.data.sdks.length,
    releaseCount,
  };
}

export function loadCodebaseRegistryForBranch(
  rootDir: string,
  branchId?: string,
): CodebaseRegistryFile {
  const dataDir = path.join(rootDir, 'data');
  const baseManifest = readBaseManifest(dataDir);
  const defaultId = resolveDefaultBranchId(baseManifest);
  const cleanBranchId = branchId?.trim();

  let targetPath = path.join(dataDir, 'codebase.json');
  if (cleanBranchId && cleanBranchId !== defaultId) {
    const branchDir = resolveBranchDir(dataDir, cleanBranchId);
    if (!fs.existsSync(branchDir)) {
      throw new DevPatchError(`Không tìm thấy thư mục nhánh "${cleanBranchId}".`, 404);
    }
    const branchCodebasePath = path.join(branchDir, 'codebase.json');
    if (fs.existsSync(branchCodebasePath)) {
      targetPath = branchCodebasePath;
    }
  }

  if (!fs.existsSync(targetPath)) {
    throw new DevPatchError('Không tìm thấy dữ liệu data/codebase.json.', 404);
  }

  const raw = JSON.parse(fs.readFileSync(targetPath, 'utf8')) as unknown;
  const validated = validateCodebaseRegistry(raw);
  if (!validated.ok) {
    throw new Error(`Codebase registry validation error:\n${validated.errors.join('\n')}`);
  }
  return validated.data;
}

export function saveCodebaseRegistryToDisk(
  rootDir: string,
  rawRegistry: unknown,
  branchId?: string,
): { ok: true; file: string; fileCount: number; playbookCount: number } {
  const validated = validateCodebaseRegistry(rawRegistry);
  if (!validated.ok) {
    throw new DevPatchError(
      validated.errors[0] ?? 'Dữ liệu Codebase không hợp lệ.',
      400,
      validated.errors,
    );
  }

  const dataDir = path.resolve(rootDir, 'data');
  const manifestPath = path.resolve(dataDir, 'app.json');
  if (!fs.existsSync(manifestPath)) {
    throw new DevPatchError('Không tìm thấy data/app.json.', 404);
  }

  const baseManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as AppManifest;
  const defaultBranchId = resolveDefaultBranchId(baseManifest);
  const cleanBranchId = branchId?.trim();
  const isBranchOverride = Boolean(cleanBranchId && cleanBranchId !== defaultBranchId);

  let targetPath = path.resolve(dataDir, 'codebase.json');
  let reportedFile = 'codebase.json';

  if (isBranchOverride && cleanBranchId) {
    const branchDir = resolveBranchDir(dataDir, cleanBranchId);
    if (!fs.existsSync(branchDir)) {
      throw new DevPatchError(`Không tìm thấy thư mục nhánh "${cleanBranchId}".`, 404);
    }
    readBranchManifest(branchDir, cleanBranchId);
    targetPath = path.resolve(branchDir, 'codebase.json');
    if (!targetPath.startsWith(branchDir + path.sep)) {
      throw new DevPatchError(
        `Đường dẫn lưu Codebase vượt phạm vi nhánh "${cleanBranchId}".`,
        400,
      );
    }
    reportedFile = `branches/${cleanBranchId}/codebase.json`;
  }

  writeFileAtomic(targetPath, JSON.stringify(validated.data, null, 2) + '\n');
  return {
    ok: true,
    file: reportedFile,
    fileCount: validated.data.files.length,
    playbookCount: validated.data.playbooks.length,
  };
}

export function loadHostApiRegistryForBranch(
  rootDir: string,
  branchId?: string,
): HostApiRegistryFile | null {
  const dataDir = path.resolve(rootDir, 'data');
  const manifestPath = path.resolve(dataDir, 'app.json');
  if (!fs.existsSync(manifestPath)) {
    return null;
  }
  const baseManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as AppManifest;
  const defaultBranchId = resolveDefaultBranchId(baseManifest);
  const cleanBranchId = branchId?.trim();
  const isBranchOverride = Boolean(cleanBranchId && cleanBranchId !== defaultBranchId);

  let targetPath = path.resolve(dataDir, 'host-apis.json');
  if (isBranchOverride && cleanBranchId) {
    const branchDir = resolveBranchDir(dataDir, cleanBranchId);
    if (!fs.existsSync(branchDir)) {
      throw new DevPatchError(`Không tìm thấy thư mục nhánh "${cleanBranchId}".`, 404);
    }
    readBranchManifest(branchDir, cleanBranchId);
    targetPath = path.resolve(branchDir, 'host-apis.json');
  }

  // No silent fallback across branches: return null when snapshot file does not exist
  if (!fs.existsSync(targetPath)) {
    return null;
  }
  if (fs.lstatSync(targetPath).isSymbolicLink()) {
    throw new DevPatchError('File host-apis.json không được là symlink.', 400);
  }
  const raw = JSON.parse(fs.readFileSync(targetPath, 'utf8')) as unknown;
  const validated = validateHostApiRegistry(raw);
  if (!validated.ok) {
    throw new DevPatchError(
      `Dữ liệu Host API (${targetPath}) không hợp lệ: ${validated.errors[0]}`,
      500,
      validated.errors,
    );
  }
  return validated.data;
}

export function saveHostApiRegistryToDisk(
  rootDir: string,
  rawRegistry: unknown,
  branchId?: string,
): { ok: true; file: string; entryCount: number } {
  const validated = validateHostApiRegistry(rawRegistry);
  if (!validated.ok) {
    throw new DevPatchError(
      validated.errors[0] ?? 'Dữ liệu Host API không hợp lệ.',
      400,
      validated.errors,
    );
  }

  const dataDir = path.resolve(rootDir, 'data');
  const manifestPath = path.resolve(dataDir, 'app.json');
  if (!fs.existsSync(manifestPath)) {
    throw new DevPatchError('Không tìm thấy data/app.json.', 404);
  }
  const baseManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as AppManifest;
  const defaultBranchId = resolveDefaultBranchId(baseManifest);
  const cleanBranchId = branchId?.trim();
  const effectiveBranchId = cleanBranchId || defaultBranchId;
  if (!isSafeHostApiBranchId(effectiveBranchId)) {
    throw new DevPatchError(`Tên nhánh không hợp lệ: "${effectiveBranchId}"`, 400);
  }
  if (validated.data.branchId !== effectiveBranchId) {
    throw new DevPatchError(
      `branchId trong payload ("${validated.data.branchId}") không khớp nhánh đang lưu ("${effectiveBranchId}").`,
      400,
    );
  }

  const isBranchOverride = effectiveBranchId !== defaultBranchId;
  let targetPath = path.resolve(dataDir, 'host-apis.json');
  let reportedFile = 'host-apis.json';

  if (isBranchOverride) {
    const branchDir = resolveBranchDir(dataDir, effectiveBranchId);
    if (!fs.existsSync(branchDir)) {
      throw new DevPatchError(`Không tìm thấy thư mục nhánh "${effectiveBranchId}".`, 404);
    }
    readBranchManifest(branchDir, effectiveBranchId);
    targetPath = path.resolve(branchDir, 'host-apis.json');
    if (!targetPath.startsWith(branchDir + path.sep)) {
      throw new DevPatchError(
        `Đường dẫn lưu Host API vượt phạm vi nhánh "${effectiveBranchId}".`,
        400,
      );
    }
    reportedFile = `branches/${effectiveBranchId}/host-apis.json`;
  }

  if (fs.existsSync(targetPath) && fs.lstatSync(targetPath).isSymbolicLink()) {
    throw new DevPatchError('Không thể ghi đè file symlink host-apis.json.', 400);
  }

  writeFileAtomic(targetPath, `${JSON.stringify(validated.data, null, 2)}\n`);
  return {
    ok: true,
    file: reportedFile,
    entryCount: validated.data.entries.length,
  };
}

export function loadRealtimeEventsRegistryForBranch(
  rootDir: string,
  branchId?: string,
): RealtimeEventsRegistryFile | null {
  const dataDir = path.resolve(rootDir, 'data');
  const manifestPath = path.resolve(dataDir, 'app.json');
  if (!fs.existsSync(manifestPath)) {
    return null;
  }
  const baseManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as AppManifest;
  const defaultBranchId = resolveDefaultBranchId(baseManifest);
  const cleanBranchId = branchId?.trim();
  const isBranchOverride = Boolean(cleanBranchId && cleanBranchId !== defaultBranchId);

  let targetPath = path.resolve(dataDir, 'realtime-events.json');
  if (isBranchOverride && cleanBranchId) {
    const branchDir = resolveBranchDir(dataDir, cleanBranchId);
    if (!fs.existsSync(branchDir)) {
      throw new DevPatchError(`Không tìm thấy thư mục nhánh "${cleanBranchId}".`, 404);
    }
    readBranchManifest(branchDir, cleanBranchId);
    targetPath = path.resolve(branchDir, 'realtime-events.json');
  }

  if (!fs.existsSync(targetPath)) {
    return null;
  }
  if (fs.lstatSync(targetPath).isSymbolicLink()) {
    throw new DevPatchError('File realtime-events.json không được là symlink.', 400);
  }
  const raw = JSON.parse(fs.readFileSync(targetPath, 'utf8')) as unknown;
  const validated = validateRealtimeEventsRegistry(raw);
  if (!validated.ok) {
    throw new DevPatchError(
      `Dữ liệu Realtime Events (${targetPath}) không hợp lệ: ${validated.errors[0]}`,
      500,
      validated.errors,
    );
  }
  return validated.data;
}

export function saveRealtimeEventsRegistryToDisk(
  rootDir: string,
  rawRegistry: unknown,
  branchId?: string,
): { ok: true; file: string; entryCount: number } {
  const validated = validateRealtimeEventsRegistry(rawRegistry);
  if (!validated.ok) {
    throw new DevPatchError(
      validated.errors[0] ?? 'Dữ liệu Realtime Events không hợp lệ.',
      400,
      validated.errors,
    );
  }

  const dataDir = path.resolve(rootDir, 'data');
  const manifestPath = path.resolve(dataDir, 'app.json');
  if (!fs.existsSync(manifestPath)) {
    throw new DevPatchError('Không tìm thấy data/app.json.', 404);
  }
  const baseManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as AppManifest;
  const defaultBranchId = resolveDefaultBranchId(baseManifest);
  const cleanBranchId = branchId?.trim();
  const effectiveBranchId = cleanBranchId || defaultBranchId;
  if (!isSafeHostApiBranchId(effectiveBranchId)) {
    throw new DevPatchError(`Tên nhánh không hợp lệ: "${effectiveBranchId}"`, 400);
  }
  if (validated.data.branchId !== effectiveBranchId) {
    throw new DevPatchError(
      `branchId trong payload ("${validated.data.branchId}") không khớp nhánh đang lưu ("${effectiveBranchId}").`,
      400,
    );
  }

  const isBranchOverride = effectiveBranchId !== defaultBranchId;
  let targetPath = path.resolve(dataDir, 'realtime-events.json');
  let reportedFile = 'realtime-events.json';

  if (isBranchOverride) {
    const branchDir = resolveBranchDir(dataDir, effectiveBranchId);
    if (!fs.existsSync(branchDir)) {
      throw new DevPatchError(`Không tìm thấy thư mục nhánh "${effectiveBranchId}".`, 404);
    }
    readBranchManifest(branchDir, effectiveBranchId);
    targetPath = path.resolve(branchDir, 'realtime-events.json');
    if (!targetPath.startsWith(branchDir + path.sep)) {
      throw new DevPatchError(
        `Đường dẫn lưu Realtime Events vượt phạm vi nhánh "${effectiveBranchId}".`,
        400,
      );
    }
    reportedFile = `branches/${effectiveBranchId}/realtime-events.json`;
  }

  if (fs.existsSync(targetPath) && fs.lstatSync(targetPath).isSymbolicLink()) {
    throw new DevPatchError('Không thể ghi đè file symlink realtime-events.json.', 400);
  }

  writeFileAtomic(targetPath, `${JSON.stringify(validated.data, null, 2)}\n`);
  return {
    ok: true,
    file: reportedFile,
    entryCount: validated.data.entries.length,
  };
}

export function registerRegistryRoutes(
  server: ViteDevServer,
  rootDir: string,
  onChanged: () => void,
): void {
  server.middlewares.use('/__vbot-dev/apply-patches', (req, res, next) => {
    if (req.method !== 'POST') return next();
    if (
      !validateDevRequest(req, res, {
        requireJsonPost: true,
        allowedPort: getServerPort(server),
      })
    ) {
      return;
    }
    void (async () => {
      const parsedBody = await readJsonBodyWithLimit(req, res, MAX_PATCH_BODY_BYTES);
      if (parsedBody === undefined) return;
      try {
        const rawPatches = Array.isArray(parsedBody)
          ? parsedBody
          : (parsedBody as { patches?: unknown } | null)?.patches;
        const rawBranchId =
          !Array.isArray(parsedBody) && parsedBody && typeof parsedBody === 'object'
            ? (parsedBody as { branchId?: unknown }).branchId
            : undefined;
        const branchId = typeof rawBranchId === 'string' ? rawBranchId : undefined;
        const result = applyDevPatchesToDisk(rootDir, rawPatches, branchId);

        onChanged();

        sendJson(res, 200, result);
      } catch (err) {
        if (err instanceof DevPatchError) {
          sendJson(res, err.statusCode, {
            ok: false,
            error: err.message,
            errors: err.details ?? [err.message],
          });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Lỗi không xác định khi ghi patch.';
        sendJson(res, 400, { ok: false, error: msg, errors: [msg] });
      }
    })();
  });

  server.middlewares.use('/__vbot-dev/save-sdks', (req, res, next) => {
    if (req.method !== 'POST') return next();
    if (
      !validateDevRequest(req, res, {
        requireJsonPost: true,
        allowedPort: getServerPort(server),
      })
    ) {
      return;
    }
    void (async () => {
      const parsedBody = await readJsonBodyWithLimit(req, res, MAX_SDK_SAVE_BODY_BYTES);
      if (parsedBody === undefined) return;
      try {
        const rawRegistry =
          parsedBody && typeof parsedBody === 'object' && 'registry' in parsedBody
            ? (parsedBody as { registry?: unknown }).registry
            : parsedBody;
        const rawBranchId =
          parsedBody && typeof parsedBody === 'object'
            ? (parsedBody as { branchId?: unknown }).branchId
            : undefined;
        const branchId = typeof rawBranchId === 'string' ? rawBranchId : undefined;
        const result = saveSdkRegistryToDisk(rootDir, rawRegistry, branchId);

        onChanged();

        sendJson(res, 200, result);
      } catch (err) {
        if (err instanceof DevPatchError) {
          sendJson(res, err.statusCode, {
            ok: false,
            error: err.message,
            errors: err.details ?? [err.message],
          });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Lỗi không xác định khi lưu SDK.';
        sendJson(res, 400, { ok: false, error: msg, errors: [msg] });
      }
    })();
  });

  server.middlewares.use('/__vbot-dev/save-miniapps', (req, res, next) => {
    if (req.method !== 'POST') return next();
    if (
      !validateDevRequest(req, res, {
        requireJsonPost: true,
        allowedPort: getServerPort(server),
      })
    ) {
      return;
    }
    void (async () => {
      const raw = await readJsonBodyWithLimit(req, res, MAX_SDK_SAVE_BODY_BYTES);
      if (raw === undefined) return;
      try {
        const result = saveMiniAppRegistryToDisk(rootDir, raw);
        onChanged();
        sendJson(res, 200, result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Lỗi khi lưu data/miniapps.json.';
        sendJson(res, err instanceof DevPatchError ? err.statusCode : 400, {
          ok: false,
          error: msg,
        });
      }
    })();
  });

  server.middlewares.use('/__vbot-dev/save-codebase', (req, res, next) => {
    if (req.method !== 'POST') return next();
    if (
      !validateDevRequest(req, res, {
        requireJsonPost: true,
        allowedPort: getServerPort(server),
      })
    ) {
      return;
    }
    void (async () => {
      const parsedBody = await readJsonBodyWithLimit(req, res, MAX_SDK_SAVE_BODY_BYTES);
      if (parsedBody === undefined) return;
      try {
        const rawRegistry =
          parsedBody && typeof parsedBody === 'object' && 'registry' in parsedBody
            ? (parsedBody as { registry?: unknown }).registry
            : parsedBody;
        const rawBranchId =
          parsedBody && typeof parsedBody === 'object'
            ? (parsedBody as { branchId?: unknown }).branchId
            : undefined;
        const branchId = typeof rawBranchId === 'string' ? rawBranchId : undefined;
        const result = saveCodebaseRegistryToDisk(rootDir, rawRegistry, branchId);

        onChanged();

        sendJson(res, 200, result);
      } catch (err) {
        if (err instanceof DevPatchError) {
          sendJson(res, err.statusCode, {
            ok: false,
            error: err.message,
            errors: err.details ?? [err.message],
          });
          return;
        }
        const msg =
          err instanceof Error ? err.message : 'Lỗi không xác định khi lưu Codebase.';
        sendJson(res, 400, { ok: false, error: msg, errors: [msg] });
      }
    })();
  });

  server.middlewares.use('/__vbot-dev/host-apis/save', (req, res, next) => {
    if (req.method !== 'POST') return next();
    handleDevJsonPost(
      req,
      res,
      MAX_HOST_API_SAVE_BODY_BYTES,
      getServerPort(server),
      (parsedBody) => {
        const rawRegistry =
          parsedBody && typeof parsedBody === 'object' && 'registry' in parsedBody
            ? (parsedBody as { registry?: unknown }).registry
            : parsedBody;
        const rawBranchId =
          parsedBody && typeof parsedBody === 'object'
            ? (parsedBody as { branchId?: unknown }).branchId
            : undefined;
        const branchId = typeof rawBranchId === 'string' ? rawBranchId : undefined;
        try {
          const result = saveHostApiRegistryToDisk(rootDir, rawRegistry, branchId);
          onChanged();
          sendJson(res, 200, result);
        } catch (err) {
          if (err instanceof DevPatchError) {
            sendJson(res, err.statusCode, {
              ok: false,
              error: err.message,
              errors: err.details ?? [err.message],
            });
            return;
          }
          sendJson(res, 400, {
            ok: false,
            error: 'Lỗi khi lưu snapshot Host API.',
          });
        }
      },
      { strictOrigin: true, failClosedPort: true },
    );
  });
}

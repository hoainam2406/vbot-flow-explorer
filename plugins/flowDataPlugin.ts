// plugins/flowDataPlugin.ts
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin, ResolvedConfig, ViteDevServer } from 'vite';
import { sanitizeForPublic } from '../src/core/graphEngine.ts';
import {
  VPMEDIA_DEFAULT_ASSIGNEE_NAME,
  VPMEDIA_DEFAULT_PROJECT_NAME,
  VPMEDIA_DEFAULT_PROJECT_SLUG,
} from '../src/core/vbotWorkCatalog.ts';
import type { MergedFlowDataset } from '../src/data/schema.ts';
import {
  DevPatchError,
  getServerPort,
  sendJson,
  validateDevRequest,
} from './dev/httpUtils.ts';
import {
  applyDevPatchesToDisk,
  buildSourceFileMap,
  collectExistingMediaPaths,
  collectTechOnlyMediaPaths,
  hasRealMediaFiles,
  listAvailableBranches,
  loadCodebaseRegistryForBranch,
  loadHostApiRegistryForBranch,
  loadRealtimeEventsRegistryForBranch,
  loadMergedDataset,
  loadMergedDatasetForBranch,
  loadMiniAppRegistry,
  loadMiniAppUiCatalog,
  loadSdkRegistryForBranch,
  registerRegistryRoutes,
  SAFE_BRANCH_ID_RE,
  saveCodebaseRegistryToDisk,
  saveHostApiRegistryToDisk,
  saveRealtimeEventsRegistryToDisk,
  saveMiniAppRegistryToDisk,
  saveSdkRegistryToDisk,
} from './dev/registryRoutes.ts';
import {
  createVbotWorkTaskOnServer,
  fetchVbotWorkMetaOnServer,
  isSafeVbotApiBaseUrl,
  registerVbotWorkRoutes,
  resetVbotWorkMetaCache,
  resolveVbotWorkAuthHeader,
  SAFE_VBOT_ID_RE,
  syncVbotWorkTasksOnServer,
  type SyncedVbotWorkTaskItem,
  type VbotWorkMetaResponse,
} from './dev/vbotWorkRoutes.ts';
import { registerDevWorkspaceMiddleware } from './devWorkspaceMiddleware.ts';

export {
  DevPatchError,
  collectTechOnlyMediaPaths,
  collectExistingMediaPaths,
  hasRealMediaFiles,
  buildSourceFileMap,
  listAvailableBranches,
  loadMergedDatasetForBranch,
  loadMergedDataset,
  SAFE_VBOT_ID_RE,
  isSafeVbotApiBaseUrl,
  resetVbotWorkMetaCache,
  type VbotWorkMetaResponse,
  type SyncedVbotWorkTaskItem,
  resolveVbotWorkAuthHeader,
  fetchVbotWorkMetaOnServer,
  createVbotWorkTaskOnServer,
  syncVbotWorkTasksOnServer,
  applyDevPatchesToDisk,
  loadSdkRegistryForBranch,
  loadMiniAppUiCatalog,
  loadMiniAppRegistry,
  saveMiniAppRegistryToDisk,
  saveSdkRegistryToDisk,
  loadCodebaseRegistryForBranch,
  saveCodebaseRegistryToDisk,
  loadHostApiRegistryForBranch,
  saveHostApiRegistryToDisk,
  loadRealtimeEventsRegistryForBranch,
  saveRealtimeEventsRegistryToDisk,
};

const VIRTUAL_ID = 'virtual:flow-dataset';
const RESOLVED_VIRTUAL_ID = '\0' + VIRTUAL_ID;
const VIRTUAL_BRANCHES_ID = 'virtual:flow-branches';
const RESOLVED_VIRTUAL_BRANCHES_ID = '\0' + VIRTUAL_BRANCHES_ID;
const VIRTUAL_BRANCH_PREFIX = 'virtual:flow-dataset-branch/';
const RESOLVED_VIRTUAL_BRANCH_PREFIX = '\0' + VIRTUAL_BRANCH_PREFIX;
const VIRTUAL_SDK_REGISTRY_ID = 'virtual:sdk-registry';
const RESOLVED_VIRTUAL_SDK_REGISTRY_ID = '\0' + VIRTUAL_SDK_REGISTRY_ID;
const VIRTUAL_SDK_BRANCH_PREFIX = 'virtual:sdk-registry-branch/';
const RESOLVED_VIRTUAL_SDK_BRANCH_PREFIX = '\0' + VIRTUAL_SDK_BRANCH_PREFIX;
const VIRTUAL_CODEBASE_REGISTRY_ID = 'virtual:codebase-registry';
const RESOLVED_VIRTUAL_CODEBASE_REGISTRY_ID = '\0' + VIRTUAL_CODEBASE_REGISTRY_ID;
const VIRTUAL_CODEBASE_BRANCH_PREFIX = 'virtual:codebase-registry-branch/';
const RESOLVED_VIRTUAL_CODEBASE_BRANCH_PREFIX = '\0' + VIRTUAL_CODEBASE_BRANCH_PREFIX;
const VIRTUAL_MA_UI_CATALOG_ID = 'virtual:miniapp-ui-catalog';
const RESOLVED_VIRTUAL_MA_UI_CATALOG_ID = '\0' + VIRTUAL_MA_UI_CATALOG_ID;
const VIRTUAL_MINIAPP_REGISTRY_ID = 'virtual:miniapp-registry';
const RESOLVED_VIRTUAL_MINIAPP_REGISTRY_ID = '\0' + VIRTUAL_MINIAPP_REGISTRY_ID;
const VIRTUAL_HOST_API_REGISTRY_ID = 'virtual:host-api-registry';
const RESOLVED_VIRTUAL_HOST_API_REGISTRY_ID = '\0' + VIRTUAL_HOST_API_REGISTRY_ID;
const VIRTUAL_HOST_API_BRANCH_PREFIX = 'virtual:host-api-registry-branch/';
const RESOLVED_VIRTUAL_HOST_API_BRANCH_PREFIX = '\0' + VIRTUAL_HOST_API_BRANCH_PREFIX;
const VIRTUAL_REALTIME_EVENTS_ID = 'virtual:realtime-events';
const RESOLVED_VIRTUAL_REALTIME_EVENTS_ID = '\0' + VIRTUAL_REALTIME_EVENTS_ID;
const VIRTUAL_REALTIME_EVENTS_BRANCH_PREFIX = 'virtual:realtime-events-branch/';
const RESOLVED_VIRTUAL_REALTIME_EVENTS_BRANCH_PREFIX = '\0' + VIRTUAL_REALTIME_EVENTS_BRANCH_PREFIX;

export function flowDataPlugin(buildTarget: 'public' | 'internal'): Plugin {
  let resolvedConfig: ResolvedConfig;
  let techOnlyMedia: string[] = [];

  const invalidateFlowModules = (server: ViteDevServer) => {
    for (const id of [
      RESOLVED_VIRTUAL_ID,
      RESOLVED_VIRTUAL_BRANCHES_ID,
      RESOLVED_VIRTUAL_SDK_REGISTRY_ID,
      RESOLVED_VIRTUAL_CODEBASE_REGISTRY_ID,
      RESOLVED_VIRTUAL_MA_UI_CATALOG_ID,
      RESOLVED_VIRTUAL_MINIAPP_REGISTRY_ID,
      RESOLVED_VIRTUAL_HOST_API_REGISTRY_ID,
      RESOLVED_VIRTUAL_REALTIME_EVENTS_ID,
    ]) {
      const mod = server.moduleGraph.getModuleById(id);
      if (mod) {
        server.moduleGraph.invalidateModule(mod);
      }
    }
    for (const [id, mod] of server.moduleGraph.idToModuleMap.entries()) {
      if (
        id.startsWith(RESOLVED_VIRTUAL_BRANCH_PREFIX) ||
        id.startsWith(RESOLVED_VIRTUAL_SDK_BRANCH_PREFIX) ||
        id.startsWith(RESOLVED_VIRTUAL_CODEBASE_BRANCH_PREFIX) ||
        id.startsWith(RESOLVED_VIRTUAL_HOST_API_BRANCH_PREFIX) ||
        id.startsWith(RESOLVED_VIRTUAL_REALTIME_EVENTS_BRANCH_PREFIX)
      ) {
        server.moduleGraph.invalidateModule(mod);
      }
    }
  };

  return {
    name: 'vbot-flow-data',
    configResolved(config) {
      resolvedConfig = config;
    },
    configureServer(server) {
      if (buildTarget !== 'internal') return;

      server.middlewares.use('/__vbot-dev/status', (req, res, next) => {
        if (req.method !== 'GET') return next();
        if (!validateDevRequest(req, res, { allowedPort: getServerPort(server) })) return;
        sendJson(res, 200, {
          ok: true,
          writable: true,
          buildTarget,
          capabilities: {
            hostFetchProxy: true,
            gitInspect: true,
            mediaUpload: true,
            gitSnapshot: true,
            sourcePeek: true,
            gitStatus: true,
            sdkRegistrySave: true,
            codebaseRegistrySave: true,
            codebaseScan: true,
            miniAppRegistrySave: true,
            miniAppLocalScan: true,
            hostApiRegistrySave: true,
            hostApiScan: true,
            vbotWorkSync: true,
          },
          vbotWork: {
            configured: Boolean(resolveVbotWorkAuthHeader(resolvedConfig.root)),
            projectName: VPMEDIA_DEFAULT_PROJECT_NAME,
            projectSlug: VPMEDIA_DEFAULT_PROJECT_SLUG,
            assigneeName: VPMEDIA_DEFAULT_ASSIGNEE_NAME,
          },
        });
      });

      registerDevWorkspaceMiddleware(server, resolvedConfig.root, () => {
        invalidateFlowModules(server);
        const merged = loadMergedDataset(resolvedConfig.root);
        return collectExistingMediaPaths(resolvedConfig.root, merged);
      });

      registerVbotWorkRoutes(server, resolvedConfig.root);

      registerRegistryRoutes(server, resolvedConfig.root, () => {
        invalidateFlowModules(server);
      });
    },
    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_VIRTUAL_ID;
      if (id === VIRTUAL_BRANCHES_ID) return RESOLVED_VIRTUAL_BRANCHES_ID;
      if (id === VIRTUAL_SDK_REGISTRY_ID) return RESOLVED_VIRTUAL_SDK_REGISTRY_ID;
      if (id === VIRTUAL_CODEBASE_REGISTRY_ID) return RESOLVED_VIRTUAL_CODEBASE_REGISTRY_ID;
      if (id === VIRTUAL_MA_UI_CATALOG_ID) return RESOLVED_VIRTUAL_MA_UI_CATALOG_ID;
      if (id === VIRTUAL_MINIAPP_REGISTRY_ID) return RESOLVED_VIRTUAL_MINIAPP_REGISTRY_ID;
      if (id === VIRTUAL_HOST_API_REGISTRY_ID) return RESOLVED_VIRTUAL_HOST_API_REGISTRY_ID;
      if (id === VIRTUAL_REALTIME_EVENTS_ID) return RESOLVED_VIRTUAL_REALTIME_EVENTS_ID;
      if (id.startsWith(VIRTUAL_REALTIME_EVENTS_BRANCH_PREFIX)) {
        return `\0${id}`;
      }
      if (id.startsWith(VIRTUAL_BRANCH_PREFIX) && buildTarget === 'internal') {
        const branchId = id.slice(VIRTUAL_BRANCH_PREFIX.length);
        if (SAFE_BRANCH_ID_RE.test(branchId)) {
          return '\0' + id;
        }
      }
      if (id.startsWith(VIRTUAL_SDK_BRANCH_PREFIX) && buildTarget === 'internal') {
        const branchId = id.slice(VIRTUAL_SDK_BRANCH_PREFIX.length);
        if (SAFE_BRANCH_ID_RE.test(branchId)) {
          return '\0' + id;
        }
      }
      if (id.startsWith(VIRTUAL_CODEBASE_BRANCH_PREFIX) && buildTarget === 'internal') {
        const branchId = id.slice(VIRTUAL_CODEBASE_BRANCH_PREFIX.length);
        if (SAFE_BRANCH_ID_RE.test(branchId)) {
          return '\0' + id;
        }
      }
      if (id.startsWith(VIRTUAL_HOST_API_BRANCH_PREFIX) && buildTarget === 'internal') {
        const branchId = id.slice(VIRTUAL_HOST_API_BRANCH_PREFIX.length);
        if (SAFE_BRANCH_ID_RE.test(branchId) && !branchId.includes('..')) {
          return '\0' + id;
        }
      }
    },
    load(id) {
      if (id === RESOLVED_VIRTUAL_MA_UI_CATALOG_ID) {
        if (buildTarget === 'public') {
          return 'export const miniAppUiCatalog = null;';
        }
        const catalog = loadMiniAppUiCatalog(resolvedConfig.root);
        return `export const miniAppUiCatalog = ${JSON.stringify(catalog)};`;
      }
      if (id === RESOLVED_VIRTUAL_MINIAPP_REGISTRY_ID) {
        if (buildTarget === 'public') {
          return 'export const miniAppRegistry = null;';
        }
        const registry = loadMiniAppRegistry(resolvedConfig.root);
        return `export const miniAppRegistry = ${JSON.stringify(registry)};`;
      }
      if (id === RESOLVED_VIRTUAL_HOST_API_REGISTRY_ID) {
        if (buildTarget === 'public') {
          return [
            'export const defaultHostApiRegistry = null;',
            'export async function loadBranchHostApiRegistry() {',
            '  return null;',
            '}',
          ].join('\n');
        }
        const defaultHostApiRegistry = loadHostApiRegistryForBranch(resolvedConfig.root);
        const branches = listAvailableBranches(resolvedConfig.root);
        const defaultBranchId = branches[0]?.id ?? 'Nam-dev';
        const cases = branches
          .map((b) => {
            if (b.id === defaultBranchId) {
              return `    case ${JSON.stringify(b.id)}:\n      return defaultHostApiRegistry;`;
            }
            const importTarget = `${VIRTUAL_HOST_API_BRANCH_PREFIX}${b.id}`;
            return `    case ${JSON.stringify(b.id)}:\n      return (await import(${JSON.stringify(importTarget)})).default;`;
          })
          .join('\n');
        return [
          `export const defaultHostApiRegistry = ${JSON.stringify(defaultHostApiRegistry)};`,
          'export async function loadBranchHostApiRegistry(branchId) {',
          '  switch (branchId) {',
          cases,
          '    default:',
          '      return null;',
          '  }',
          '}',
        ].join('\n');
      }
      if (id.startsWith(RESOLVED_VIRTUAL_HOST_API_BRANCH_PREFIX)) {
        if (buildTarget !== 'internal') return;
        const branchId = id.slice(RESOLVED_VIRTUAL_HOST_API_BRANCH_PREFIX.length);
        const hostApiRegistry = loadHostApiRegistryForBranch(resolvedConfig.root, branchId);
        return `export default ${JSON.stringify(hostApiRegistry)};`;
      }
      if (id === RESOLVED_VIRTUAL_REALTIME_EVENTS_ID) {
        if (buildTarget === 'public') {
          return [
            'export const defaultRealtimeEventsRegistry = null;',
            'export async function loadBranchRealtimeEventsRegistry() {',
            '  return null;',
            '}',
          ].join('\n');
        }
        const defaultRealtimeEventsRegistry = loadRealtimeEventsRegistryForBranch(
          resolvedConfig.root,
        );
        const branches = listAvailableBranches(resolvedConfig.root);
        const defaultBranchId = branches[0]?.id ?? 'Nam-dev';
        const cases = branches
          .map((b) => {
            if (b.id === defaultBranchId) {
              return `    case ${JSON.stringify(b.id)}:\n      return defaultRealtimeEventsRegistry;`;
            }
            const importTarget = `${VIRTUAL_REALTIME_EVENTS_BRANCH_PREFIX}${b.id}`;
            return `    case ${JSON.stringify(b.id)}:\n      return (await import(${JSON.stringify(importTarget)})).default;`;
          })
          .join('\n');
        return [
          `export const defaultRealtimeEventsRegistry = ${JSON.stringify(defaultRealtimeEventsRegistry)};`,
          'export async function loadBranchRealtimeEventsRegistry(branchId) {',
          '  switch (branchId) {',
          cases,
          '    default:',
          '      return null;',
          '  }',
          '}',
        ].join('\n');
      }
      if (id.startsWith(RESOLVED_VIRTUAL_REALTIME_EVENTS_BRANCH_PREFIX)) {
        if (buildTarget !== 'internal') return;
        const branchId = id.slice(RESOLVED_VIRTUAL_REALTIME_EVENTS_BRANCH_PREFIX.length);
        const realtimeEvents = loadRealtimeEventsRegistryForBranch(resolvedConfig.root, branchId);
        return `export default ${JSON.stringify(realtimeEvents)};`;
      }
      if (id === RESOLVED_VIRTUAL_CODEBASE_REGISTRY_ID) {
        if (buildTarget === 'public') {
          return [
            'export const defaultCodebaseRegistry = null;',
            'export async function loadBranchCodebaseRegistry() {',
            '  return null;',
            '}',
          ].join('\n');
        }
        const defaultCodebaseRegistry = loadCodebaseRegistryForBranch(resolvedConfig.root);
        const branches = listAvailableBranches(resolvedConfig.root);
        const defaultBranchId = branches[0]?.id ?? 'Nam-dev';
        const cases = branches
          .map((b) => {
            if (b.id === defaultBranchId) {
              return `    case ${JSON.stringify(b.id)}:\n      return defaultCodebaseRegistry;`;
            }
            const importTarget = `${VIRTUAL_CODEBASE_BRANCH_PREFIX}${b.id}`;
            return `    case ${JSON.stringify(b.id)}:\n      return (await import(${JSON.stringify(importTarget)})).default;`;
          })
          .join('\n');
        return [
          `export const defaultCodebaseRegistry = ${JSON.stringify(defaultCodebaseRegistry)};`,
          'export async function loadBranchCodebaseRegistry(branchId) {',
          '  switch (branchId) {',
          cases,
          '    default:',
          '      return defaultCodebaseRegistry;',
          '  }',
          '}',
        ].join('\n');
      }

      if (id.startsWith(RESOLVED_VIRTUAL_CODEBASE_BRANCH_PREFIX)) {
        if (buildTarget !== 'internal') return;
        const branchId = id.slice(RESOLVED_VIRTUAL_CODEBASE_BRANCH_PREFIX.length);
        const codebaseRegistry = loadCodebaseRegistryForBranch(resolvedConfig.root, branchId);
        return `export default ${JSON.stringify(codebaseRegistry)};`;
      }
      if (id === RESOLVED_VIRTUAL_SDK_REGISTRY_ID) {
        if (buildTarget === 'public') {
          return [
            'export const defaultSdkRegistry = null;',
            'export async function loadBranchSdkRegistry() {',
            '  return null;',
            '}',
          ].join('\n');
        }
        const defaultSdkRegistry = loadSdkRegistryForBranch(resolvedConfig.root);
        const branches = listAvailableBranches(resolvedConfig.root);
        const defaultBranchId = branches[0]?.id ?? 'Nam-dev';
        const cases = branches
          .map((b) => {
            if (b.id === defaultBranchId) {
              return `    case ${JSON.stringify(b.id)}:\n      return defaultSdkRegistry;`;
            }
            const importTarget = `${VIRTUAL_SDK_BRANCH_PREFIX}${b.id}`;
            return `    case ${JSON.stringify(b.id)}:\n      return (await import(${JSON.stringify(importTarget)})).default;`;
          })
          .join('\n');
        return [
          `export const defaultSdkRegistry = ${JSON.stringify(defaultSdkRegistry)};`,
          'export async function loadBranchSdkRegistry(branchId) {',
          '  switch (branchId) {',
          cases,
          '    default:',
          '      return defaultSdkRegistry;',
          '  }',
          '}',
        ].join('\n');
      }

      if (id.startsWith(RESOLVED_VIRTUAL_SDK_BRANCH_PREFIX)) {
        if (buildTarget !== 'internal') return;
        const branchId = id.slice(RESOLVED_VIRTUAL_SDK_BRANCH_PREFIX.length);
        const sdkRegistry = loadSdkRegistryForBranch(resolvedConfig.root, branchId);
        return `export default ${JSON.stringify(sdkRegistry)};`;
      }

      if (id === RESOLVED_VIRTUAL_BRANCHES_ID) {
        if (buildTarget === 'public') {
          return [
            "export const defaultBranchId = '';",
            'export const branches = [];',
            'export async function loadBranchDataset() {',
            "  throw new Error('Branch switching is disabled in public build');",
            '}',
          ].join('\n');
        }
        const branches = listAvailableBranches(resolvedConfig.root);
        const defaultBranchId = branches[0]?.id ?? 'Nam-dev';
        const cases = branches
          .map((b) => {
            const importTarget =
              b.id === defaultBranchId ? VIRTUAL_ID : `${VIRTUAL_BRANCH_PREFIX}${b.id}`;
            return `    case ${JSON.stringify(b.id)}:\n      return (await import(${JSON.stringify(importTarget)})).default;`;
          })
          .join('\n');
        return [
          `export const defaultBranchId = ${JSON.stringify(defaultBranchId)};`,
          `export const branches = ${JSON.stringify(branches)};`,
          'export async function loadBranchDataset(branchId) {',
          '  switch (branchId) {',
          cases,
          '    default:',
          '      throw new Error(`Unknown branch: ${branchId}`);',
          '  }',
          '}',
        ].join('\n');
      }

      if (id.startsWith(RESOLVED_VIRTUAL_BRANCH_PREFIX)) {
        if (buildTarget !== 'internal') return;
        const branchId = id.slice(RESOLVED_VIRTUAL_BRANCH_PREFIX.length);
        const merged = loadMergedDatasetForBranch(resolvedConfig.root, branchId);
        const existingMediaPaths = collectExistingMediaPaths(resolvedConfig.root, merged);
        const payload: MergedFlowDataset = {
          ...merged,
          hasRealMedia: existingMediaPaths.length > 0,
          existingMediaPaths,
          sourceFileMap: merged.sourceFileMap,
        };
        return `export default ${JSON.stringify(payload)};`;
      }

      if (id !== RESOLVED_VIRTUAL_ID) return;
      const merged = loadMergedDataset(resolvedConfig.root);
      techOnlyMedia = collectTechOnlyMediaPaths(merged);
      const output = buildTarget === 'public' ? sanitizeForPublic(merged) : merged;
      const existingMediaPaths = collectExistingMediaPaths(resolvedConfig.root, output);
      const payload: MergedFlowDataset =
        buildTarget === 'internal'
          ? {
              ...output,
              hasRealMedia: existingMediaPaths.length > 0,
              existingMediaPaths,
              sourceFileMap: merged.sourceFileMap,
            }
          : {
              ...output,
              hasRealMedia: existingMediaPaths.length > 0,
            };
      return `export default ${JSON.stringify(payload)};`;
    },
    handleHotUpdate({ file, server }) {
      const dataPrefix = path.join(resolvedConfig.root, 'data') + path.sep;
      if (file.startsWith(dataPrefix) && file.endsWith('.json')) {
        invalidateFlowModules(server);
        server.ws.send({ type: 'full-reload' });
        return [];
      }
    },
    closeBundle() {
      if (buildTarget !== 'public') return;
      const outDir = path.resolve(resolvedConfig.root, resolvedConfig.build.outDir);
      const internalSandboxDir = path.resolve(outDir, 'internal-ma-ui-sandbox');
      if (
        internalSandboxDir.startsWith(outDir + path.sep) &&
        fs.existsSync(internalSandboxDir)
      ) {
        fs.rmSync(internalSandboxDir, { recursive: true, force: true });
      }
      for (const relSrc of techOnlyMedia) {
        const cleanRel = relSrc.replace(/^\/+/, '');
        const targetFile = path.resolve(outDir, cleanRel);
        if (targetFile.startsWith(outDir + path.sep) && fs.existsSync(targetFile)) {
          fs.unlinkSync(targetFile);
        }
      }
    },
  };
}

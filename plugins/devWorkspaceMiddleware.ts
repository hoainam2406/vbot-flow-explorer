// plugins/devWorkspaceMiddleware.ts
import type { ViteDevServer } from 'vite';
import { DevMiddlewareError } from './dev/httpUtils.ts';
import {
  extractSourceSymbols,
  inspectLocalGitRepo,
  inspectLocalGitStatus,
  listRecentDatasetCommits,
  readDatasetSnapshotFromGit,
  readLocalSourceFile,
  registerGitRoutes,
  scanLocalCodebaseRepos,
  validateGitRef,
  type ExtractedSourceSymbol,
  type LocalCodebaseScanResult,
  type RepoGitStatusSummary,
  type ScannedManagedFileItem,
  type ScannedUntrackedFlowRefItem,
} from './dev/gitRoutes.ts';
import {
  registerHostApiRoutes,
  scanHostApisFromLocalRepos,
} from './dev/hostApiRoutes.ts';
import {
  isAllowedProxyUrl,
  registerMiniAppRoutes,
  saveUploadedMediaFile,
  scanLocalMiniAppRepos,
} from './dev/miniAppRoutes.ts';

export {
  DevMiddlewareError,
  scanLocalMiniAppRepos,
  scanHostApisFromLocalRepos,
  isAllowedProxyUrl,
  validateGitRef,
  inspectLocalGitRepo,
  readLocalSourceFile,
  type RepoGitStatusSummary,
  inspectLocalGitStatus,
  listRecentDatasetCommits,
  readDatasetSnapshotFromGit,
  saveUploadedMediaFile,
  type ExtractedSourceSymbol,
  type ScannedManagedFileItem,
  type ScannedUntrackedFlowRefItem,
  type LocalCodebaseScanResult,
  extractSourceSymbols,
  scanLocalCodebaseRepos,
};

export function registerDevWorkspaceMiddleware(
  server: ViteDevServer,
  rootDir: string,
  onMediaUpdated?: () => string[],
): void {
  registerMiniAppRoutes(server, rootDir, onMediaUpdated);
  registerGitRoutes(server, rootDir);
  registerHostApiRoutes(server, rootDir);
}

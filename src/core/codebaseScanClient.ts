// src/core/codebaseScanClient.ts
import { loadDevWorkspaceSettings } from './workspaceSettings';
import type { CodebaseRegistryFile, CodebaseSymbolKind } from '../data/codebaseSchema';

export interface ScannedSourceSymbol {
  name: string;
  kind: CodebaseSymbolKind;
  line: number;
}

export interface ScannedManagedFileItem {
  fileId: string;
  path: string;
  platform: string;
  exists: boolean;
  resolvedRelPath?: string;
  suggestedMovedPath?: string;
  missingSymbols: string[];
  matchedSymbols: Array<{ name: string; line: number }>;
  discoveredSymbols: ScannedSourceSymbol[];
}

export interface ScannedUntrackedFlowRefItem {
  ref: string;
  platform: 'ios' | 'android';
  exists: boolean;
  resolvedRelPath?: string;
  discoveredSymbols: ScannedSourceSymbol[];
}

export interface CodebaseScanReport {
  ok: true;
  checkedIos: boolean;
  checkedAndroid: boolean;
  iosBranch?: string;
  androidBranch?: string;
  managedResults: ScannedManagedFileItem[];
  untrackedFlowRefs: ScannedUntrackedFlowRefItem[];
  untrackedRepoFiles: Array<{ path: string; platform: 'ios' | 'android' }>;
  totalUntrackedRepoCount: number;
}

export async function scanLocalCodebase(
  registry: CodebaseRegistryFile,
  flowCodeRefs: string[],
): Promise<{ ok: true; data: CodebaseScanReport } | { ok: false; error: string }> {
  const settings = loadDevWorkspaceSettings();
  const iosRepoPath = settings.localIosRepoPath.trim();
  const androidRepoPath = settings.localAndroidRepoPath.trim();

  if (!iosRepoPath && !androidRepoPath) {
    return {
      ok: false,
      error:
        'Chưa cấu hình đường dẫn local VBot-iOS hoặc VBot-Android trong Cài đặt Dev.',
    };
  }

  try {
    const resp = await fetch('/__vbot-dev/codebase/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        iosRepoPath,
        androidRepoPath,
        registry,
        flowCodeRefs,
      }),
    });
    const data = (await resp.json()) as Partial<CodebaseScanReport> & {
      ok?: boolean;
      error?: string;
    };
    if (!resp.ok || !data.ok) {
      return {
        ok: false,
        error: data.error ?? `Quét codebase thất bại (${resp.status}).`,
      };
    }
    return { ok: true, data: data as CodebaseScanReport };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Không kết nối được local dev middleware (cần chạy pnpm dev).',
    };
  }
}

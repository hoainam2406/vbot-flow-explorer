// src/core/hostApiClient.ts
import type { HostApiRegistryFile } from '../data/hostApiSchema.ts';

export interface HostApiScanClientParams {
  mode: 'git_ref' | 'working_tree';
  branchId: string;
  iosRepoPath?: string;
  androidRepoPath?: string;
  iosRef?: string;
  androidRef?: string;
  signal?: AbortSignal;
}

export interface HostApiScanClientResponse {
  ok: true;
  scanned: HostApiRegistryFile;
  scannedPlatforms: { ios: boolean; android: boolean };
  durationMs: number;
  skippedFilesCount: number;
  warnings: string[];
  iosError?: string;
  androidError?: string;
}

export async function probeHostApiDevCapabilities(): Promise<{
  scan: boolean;
  save: boolean;
}> {
  if (typeof window === 'undefined') {
    return { scan: false, save: false };
  }
  try {
    const res = await fetch('/__vbot-dev/status', { method: 'GET' });
    if (!res.ok) return { scan: false, save: false };
    const data = (await res.json()) as {
      writable?: boolean;
      capabilities?: { hostApiScan?: boolean; hostApiRegistrySave?: boolean };
    };
    if (!data.writable) return { scan: false, save: false };
    return {
      scan: Boolean(data.capabilities?.hostApiScan),
      save: Boolean(data.capabilities?.hostApiRegistrySave),
    };
  } catch {
    return { scan: false, save: false };
  }
}

export async function scanHostApisViaDevServer(
  params: HostApiScanClientParams,
): Promise<{ ok: true; data: HostApiScanClientResponse } | { ok: false; error: string }> {
  try {
    const res = await fetch('/__vbot-dev/host-apis/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: params.signal,
      body: JSON.stringify({
        mode: params.mode,
        branchId: params.branchId,
        ...(params.iosRepoPath?.trim() ? { iosRepoPath: params.iosRepoPath.trim() } : {}),
        ...(params.androidRepoPath?.trim()
          ? { androidRepoPath: params.androidRepoPath.trim() }
          : {}),
        ...(params.iosRef?.trim() ? { iosRef: params.iosRef.trim() } : {}),
        ...(params.androidRef?.trim() ? { androidRef: params.androidRef.trim() } : {}),
      }),
    });
    const data = (await res.json()) as Partial<HostApiScanClientResponse> & {
      ok?: boolean;
      error?: string;
    };
    if (!res.ok || !data.ok || !data.scanned || !data.scannedPlatforms) {
      return { ok: false, error: data.error ?? `Lỗi quét Host API (HTTP ${res.status}).` };
    }
    return { ok: true, data: data as HostApiScanClientResponse };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'Đã hủy phiên quét Host API.' };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Không thể kết nối dev server để quét Host API.',
    };
  }
}

export async function saveHostApiRegistryViaDevServer(
  branchId: string,
  registry: HostApiRegistryFile,
): Promise<{ ok: true; file: string; entryCount: number } | { ok: false; error: string }> {
  try {
    const res = await fetch('/__vbot-dev/host-apis/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branchId, registry }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      file?: string;
      entryCount?: number;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error ?? `Không thể lưu Host API (HTTP ${res.status}).` };
    }
    return {
      ok: true,
      file: data.file ?? 'host-apis.json',
      entryCount: data.entryCount ?? registry.entries.length,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Lỗi kết nối khi lưu Host API.',
    };
  }
}

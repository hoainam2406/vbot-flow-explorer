// plugins/dev/hostApiRoutes.ts
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { ViteDevServer } from 'vite';
import { z } from 'zod';
import {
  buildFlowEndpointIndex,
  scanHostApis,
  type HostApiSourceFile,
} from '../../src/core/hostApiScanner.ts';
import { isSafeCodebaseRelativePath } from '../../src/data/codebaseSchema.ts';
import { isSafeHostApiBranchId, type HostApiRegistryFile } from '../../src/data/hostApiSchema.ts';
import { assertValidGitRepo, GIT_SAFE_FLAGS, SKIP_WALK_DIRS, validateGitRef } from './gitRoutes.ts';
import { DevMiddlewareError, getServerPort, handleDevJsonPost, sendJson } from './httpUtils.ts';
import { loadMergedDatasetForBranch } from './registryRoutes.ts';

export const MAX_SCAN_BODY_BYTES = 64 * 1024;
export const MAX_SINGLE_SOURCE_BYTES = 1024 * 1024;
export const MAX_TOTAL_SCAN_BYTES = 32 * 1024 * 1024;
export const MAX_SCAN_FILES = 4000;
const GIT_TIMEOUT_MS = 15000;
const CAT_FILE_CHUNK_SIZE = 200;
const HEX_SHA_RE = /^[0-9a-f]{40,64}$/i;

const IOS_SUBDIR = 'VBot';
const ANDROID_SUBDIR = 'app/src/main';
const IOS_EXTS = new Set(['.swift']);
const ANDROID_EXTS = new Set(['.kt', '.java']);

export const HostApiScanRequestSchema = z
  .object({
    mode: z.enum(['git_ref', 'working_tree']),
    branchId: z.string().trim().refine(isSafeHostApiBranchId, 'branchId không hợp lệ'),
    iosRepoPath: z.string().trim().max(1024).optional(),
    androidRepoPath: z.string().trim().max(1024).optional(),
    iosRef: z.string().trim().max(120).optional(),
    androidRef: z.string().trim().max(120).optional(),
  })
  .strict()
  .refine(
    (v) => Boolean(v.iosRepoPath || v.androidRepoPath),
    'Cần cung cấp ít nhất một đường dẫn repo (iosRepoPath hoặc androidRepoPath).',
  );

export type HostApiScanRequest = z.infer<typeof HostApiScanRequestSchema>;

export interface HostApiScanResponse {
  ok: true;
  scanned: HostApiRegistryFile;
  scannedPlatforms: { ios: boolean; android: boolean };
  durationMs: number;
  skippedFilesCount: number;
  warnings: string[];
  iosError?: string;
  androidError?: string;
}

function assertAllowedRepoRoot(repoRoot: string): string {
  const realRepo = fs.realpathSync(repoRoot);
  const rawAllow = process.env.VBOT_ALLOWED_REPO_ROOTS?.trim();
  if (!rawAllow) return realRepo;
  const roots = rawAllow
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (roots.length === 0) return realRepo;
  const allowed = roots.some((r) => {
    try {
      const realAllowed = fs.realpathSync(r);
      return realRepo === realAllowed || realRepo.startsWith(realAllowed + path.sep);
    } catch {
      return false;
    }
  });
  if (!allowed) {
    throw new DevMiddlewareError('Đường dẫn repo nằm ngoài VBOT_ALLOWED_REPO_ROOTS.', 403);
  }
  return realRepo;
}

function hasNullBytePrefix(buf: Buffer): boolean {
  const limit = Math.min(buf.byteLength, 4096);
  for (let i = 0; i < limit; i += 1) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function hasSkippedDirSegment(relPath: string): boolean {
  const parts = relPath.split('/');
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (SKIP_WALK_DIRS.has(parts[i])) return true;
  }
  return false;
}

function runGitAsyncBuffer(
  repoRoot: string,
  args: string[],
  input?: Buffer | string,
  timeoutMs = GIT_TIMEOUT_MS,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', [...GIT_SAFE_FLAGS, ...args], {
      cwd: repoRoot,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    let totalOut = 0;
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGTERM');
      reject(new DevMiddlewareError('Lệnh git quá thời gian cho phép.', 504));
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      totalOut += chunk.byteLength;
      if (totalOut > MAX_TOTAL_SCAN_BYTES * 2) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          child.kill('SIGTERM');
          reject(new DevMiddlewareError('Dữ liệu git vượt quá giới hạn bộ nhớ.', 413));
        }
        return;
      }
      outChunks.push(chunk);
    });

    child.stderr.on('data', (chunk: Buffer) => {
      if (errChunks.length < 8) errChunks.push(chunk);
    });

    child.on('error', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new DevMiddlewareError('Không thể thực thi lệnh git.', 500));
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        reject(
          new DevMiddlewareError('Lệnh git thất bại (ref không tồn tại hoặc không hợp lệ).', 400),
        );
        return;
      }
      resolve(Buffer.concat(outChunks));
    });

    if (input !== undefined) {
      child.stdin.write(input);
    }
    child.stdin.end();
  });
}

function parseCatFileBatch(
  buf: Buffer,
  expectedPathsBySha: Map<string, string[]>,
): {
  files: HostApiSourceFile[];
  skipped: number;
} {
  const files: HostApiSourceFile[] = [];
  let skipped = 0;
  let offset = 0;

  while (offset < buf.byteLength) {
    const nl = buf.indexOf(0x0a, offset);
    if (nl === -1) break;
    const header = buf.subarray(offset, nl).toString('utf8');
    offset = nl + 1;

    if (!header) continue;
    const parts = header.split(' ');
    const sha = parts[0];
    if (parts[1] === 'missing') {
      skipped += 1;
      continue;
    }
    const type = parts[1];
    const size = Number(parts[2]);
    if (
      !HEX_SHA_RE.test(sha) ||
      type !== 'blob' ||
      !Number.isSafeInteger(size) ||
      size < 0 ||
      offset + size > buf.byteLength
    ) {
      break;
    }
    const blob = buf.subarray(offset, offset + size);
    offset += size;
    if (offset < buf.byteLength && buf[offset] === 0x0a) {
      offset += 1;
    }

    if (hasNullBytePrefix(blob)) {
      skipped += 1;
      continue;
    }
    const content = blob.toString('utf8');
    for (const relPath of expectedPathsBySha.get(sha) ?? []) {
      files.push({ path: relPath, content });
    }
  }

  return { files, skipped };
}

export async function readRepoFilesAtGitRef(
  repoPath: string,
  ref: string,
  hardcodedSubdir: string,
  allowedExtensions: ReadonlySet<string>,
): Promise<{ files: HostApiSourceFile[]; commit: string; skippedFilesCount: number }> {
  if (!validateGitRef(ref)) {
    throw new DevMiddlewareError(`Git ref không hợp lệ: "${ref}"`, 400);
  }
  const repoRoot = assertAllowedRepoRoot(assertValidGitRepo(repoPath));
  const commitBuf = await runGitAsyncBuffer(repoRoot, [
    'rev-parse',
    '--verify',
    '--end-of-options',
    `${ref}^{commit}`,
  ]);
  const commit = commitBuf.toString('utf8').trim();
  if (!HEX_SHA_RE.test(commit)) {
    throw new DevMiddlewareError('Không thể xác minh commit SHA của ref.', 400);
  }

  const treeBuf = await runGitAsyncBuffer(repoRoot, [
    'ls-tree',
    '-r',
    '-l',
    '-z',
    commit,
    '--',
    hardcodedSubdir,
  ]);

  let totalBytes = 0;
  let skippedFilesCount = 0;
  const shaQueue: string[] = [];
  const pathsBySha = new Map<string, string[]>();
  const seenFiles: number[] = [0];

  let start = 0;
  while (start < treeBuf.byteLength) {
    const nul = treeBuf.indexOf(0x00, start);
    const end = nul === -1 ? treeBuf.byteLength : nul;
    const rec = treeBuf.subarray(start, end);
    start = end + 1;
    if (rec.byteLength === 0) continue;

    const tab = rec.indexOf(0x09);
    if (tab === -1) continue;
    const meta = rec.subarray(0, tab).toString('utf8');
    const rawPath = rec
      .subarray(tab + 1)
      .toString('utf8')
      .replace(/\\/g, '/');

    const metaMatch = /^(\d{6})\s+(\S+)\s+([0-9a-f]{40,64})\s+(.+)$/i.exec(meta);
    if (!metaMatch) continue;
    const [, mode, type, sha, rawSize] = metaMatch;

    if (type !== 'blob' || (mode !== '100644' && mode !== '100755')) {
      skippedFilesCount += 1;
      continue;
    }

    const ext = path.extname(rawPath).toLowerCase();
    if (!allowedExtensions.has(ext) || hasSkippedDirSegment(rawPath)) {
      continue;
    }
    if (!isSafeCodebaseRelativePath(rawPath)) {
      skippedFilesCount += 1;
      continue;
    }

    const size = Number(rawSize.trim());
    if (!Number.isSafeInteger(size) || size < 0 || size > MAX_SINGLE_SOURCE_BYTES) {
      skippedFilesCount += 1;
      continue;
    }
    if (seenFiles[0] >= MAX_SCAN_FILES || totalBytes + size > MAX_TOTAL_SCAN_BYTES) {
      skippedFilesCount += 1;
      continue;
    }

    seenFiles[0] += 1;
    totalBytes += size;
    const existing = pathsBySha.get(sha);
    if (existing) {
      existing.push(rawPath);
    } else {
      pathsBySha.set(sha, [rawPath]);
      shaQueue.push(sha);
    }
  }

  const files: HostApiSourceFile[] = [];
  for (let i = 0; i < shaQueue.length; i += CAT_FILE_CHUNK_SIZE) {
    const chunk = shaQueue.slice(i, i + CAT_FILE_CHUNK_SIZE);
    const stdinBuf = Buffer.from(`${chunk.join('\n')}\n`, 'utf8');
    const outBuf = await runGitAsyncBuffer(repoRoot, ['cat-file', '--batch'], stdinBuf);
    const parsed = parseCatFileBatch(outBuf, pathsBySha);
    files.push(...parsed.files);
    skippedFilesCount += parsed.skipped;
  }

  return { files, commit, skippedFilesCount };
}

export function readRepoFilesFromWorkingTree(
  repoPath: string,
  hardcodedSubdir: string,
  allowedExtensions: ReadonlySet<string>,
): { files: HostApiSourceFile[]; skippedFilesCount: number } {
  const realRepoRoot = assertAllowedRepoRoot(assertValidGitRepo(repoPath));
  const candidateSubdir = path.join(realRepoRoot, hardcodedSubdir);
  if (!fs.existsSync(candidateSubdir)) {
    throw new DevMiddlewareError(
      `Không tìm thấy thư mục con "${hardcodedSubdir}" trong repo.`,
      400,
    );
  }
  if (fs.lstatSync(candidateSubdir).isSymbolicLink()) {
    throw new DevMiddlewareError(`Thư mục "${hardcodedSubdir}" không được là symlink.`, 400);
  }
  const realSubdir = fs.realpathSync(candidateSubdir);
  if (!realSubdir.startsWith(realRepoRoot + path.sep)) {
    throw new DevMiddlewareError(`Thư mục "${hardcodedSubdir}" vượt phạm vi repo.`, 400);
  }
  if (!fs.statSync(realSubdir).isDirectory()) {
    throw new DevMiddlewareError(`Đường dẫn "${hardcodedSubdir}" không phải thư mục.`, 400);
  }

  const files: HostApiSourceFile[] = [];
  let totalBytes = 0;
  let skippedFilesCount = 0;

  const walk = (dir: string) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) {
        skippedFilesCount += 1;
        continue;
      }
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_WALK_DIRS.has(entry.name)) continue;
        walk(fullPath);
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!allowedExtensions.has(ext)) continue;

      const relPath = path.relative(realRepoRoot, fullPath).replace(/\\/g, '/');
      if (hasSkippedDirSegment(relPath) || !isSafeCodebaseRelativePath(relPath)) {
        skippedFilesCount += 1;
        continue;
      }

      const realFile = fs.realpathSync(fullPath);
      if (!realFile.startsWith(realSubdir + path.sep)) {
        skippedFilesCount += 1;
        continue;
      }
      const stat = fs.statSync(realFile);
      if (
        stat.size > MAX_SINGLE_SOURCE_BYTES ||
        files.length >= MAX_SCAN_FILES ||
        totalBytes + stat.size > MAX_TOTAL_SCAN_BYTES
      ) {
        skippedFilesCount += 1;
        continue;
      }

      const raw = fs.readFileSync(realFile);
      if (hasNullBytePrefix(raw)) {
        skippedFilesCount += 1;
        continue;
      }
      totalBytes += raw.byteLength;
      files.push({ path: relPath, content: raw.toString('utf8') });
    }
  };

  walk(realSubdir);
  return { files, skippedFilesCount };
}

export interface CollectedHostSourceFiles {
  iosFiles: HostApiSourceFile[];
  androidFiles: HostApiSourceFile[];
  iosCommit?: string;
  androidCommit?: string;
  iosOk: boolean;
  androidOk: boolean;
  skippedFilesCount: number;
  warnings: string[];
  iosError?: string;
  androidError?: string;
}

export async function collectHostSourceFilesFromLocalRepos(options: {
  mode: 'git_ref' | 'working_tree';
  branchId: string;
  iosRepoPath?: string;
  androidRepoPath?: string;
  iosRef?: string;
  androidRef?: string;
}): Promise<CollectedHostSourceFiles> {
  const warnings: string[] = [];
  let skippedFilesCount = 0;
  let iosFiles: HostApiSourceFile[] = [];
  let androidFiles: HostApiSourceFile[] = [];
  let iosCommit: string | undefined;
  let androidCommit: string | undefined;
  let iosOk = false;
  let androidOk = false;
  let iosError: string | undefined;
  let androidError: string | undefined;

  if (options.iosRepoPath) {
    try {
      if (options.mode === 'git_ref') {
        const ref = options.iosRef?.trim() || options.branchId;
        const r = await readRepoFilesAtGitRef(options.iosRepoPath, ref, IOS_SUBDIR, IOS_EXTS);
        iosFiles = r.files;
        iosCommit = r.commit;
        skippedFilesCount += r.skippedFilesCount;
      } else {
        const r = readRepoFilesFromWorkingTree(options.iosRepoPath, IOS_SUBDIR, IOS_EXTS);
        iosFiles = r.files;
        skippedFilesCount += r.skippedFilesCount;
      }
      iosOk = true;
    } catch (err) {
      if (err instanceof DevMiddlewareError) {
        throw err;
      }
      iosError = 'Không thể quét repo iOS.';
      warnings.push(iosError);
    }
  }

  if (options.androidRepoPath) {
    try {
      if (options.mode === 'git_ref') {
        const ref = options.androidRef?.trim() || options.branchId;
        const r = await readRepoFilesAtGitRef(
          options.androidRepoPath,
          ref,
          ANDROID_SUBDIR,
          ANDROID_EXTS,
        );
        androidFiles = r.files;
        androidCommit = r.commit;
        skippedFilesCount += r.skippedFilesCount;
      } else {
        const r = readRepoFilesFromWorkingTree(
          options.androidRepoPath,
          ANDROID_SUBDIR,
          ANDROID_EXTS,
        );
        androidFiles = r.files;
        skippedFilesCount += r.skippedFilesCount;
      }
      androidOk = true;
    } catch (err) {
      if (err instanceof DevMiddlewareError) {
        throw err;
      }
      androidError = 'Không thể quét repo Android.';
      warnings.push(androidError);
    }
  }

  return {
    iosFiles,
    androidFiles,
    iosCommit,
    androidCommit,
    iosOk,
    androidOk,
    skippedFilesCount,
    warnings,
    ...(iosError ? { iosError } : {}),
    ...(androidError ? { androidError } : {}),
  };
}

export async function scanHostApisFromLocalRepos(
  options: HostApiScanRequest & { explorerRootDir?: string },
): Promise<HostApiScanResponse> {
  const startedAt = Date.now();
  const collected = await collectHostSourceFilesFromLocalRepos(options);
  const {
    iosFiles,
    androidFiles,
    iosCommit,
    androidCommit,
    iosOk,
    androidOk,
    skippedFilesCount,
    warnings,
    iosError,
    androidError,
  } = collected;

  let flowEndpoints: Map<string, string[]> | undefined;
  if (options.explorerRootDir) {
    try {
      const ds = loadMergedDatasetForBranch(options.explorerRootDir, options.branchId);
      flowEndpoints = buildFlowEndpointIndex(ds);
    } catch {
      warnings.push(`Không thể đọc sơ đồ luồng nhánh "${options.branchId}" để map flowNodeIds.`);
    }
  }

  const scanned = scanHostApis({
    branchId: options.branchId,
    mode: options.mode,
    iosRef:
      iosOk && options.mode === 'git_ref' ? options.iosRef?.trim() || options.branchId : undefined,
    iosCommit,
    androidRef:
      androidOk && options.mode === 'git_ref'
        ? options.androidRef?.trim() || options.branchId
        : undefined,
    androidCommit,
    iosFiles,
    androidFiles,
    flowEndpoints,
  });

  return {
    ok: true,
    scanned,
    scannedPlatforms: { ios: iosOk, android: androidOk },
    durationMs: Date.now() - startedAt,
    skippedFilesCount,
    warnings,
    ...(iosError ? { iosError } : {}),
    ...(androidError ? { androidError } : {}),
  };
}

let scanInFlight = false;

export function registerHostApiRoutes(server: ViteDevServer, rootDir: string): void {
  server.middlewares.use('/__vbot-dev/host-apis/scan', (req, res, next) => {
    if (req.method !== 'POST') return next();
    handleDevJsonPost(
      req,
      res,
      MAX_SCAN_BODY_BYTES,
      getServerPort(server),
      async (parsed) => {
        if (scanInFlight) {
          sendJson(res, 429, {
            ok: false,
            error: 'Đang có một phiên quét Host API khác đang chạy. Vui lòng thử lại sau.',
          });
          return;
        }
        const validated = HostApiScanRequestSchema.safeParse(parsed);
        if (!validated.success) {
          sendJson(res, 400, {
            ok: false,
            error: validated.error.issues[0]?.message ?? 'Tham số quét Host API không hợp lệ.',
          });
          return;
        }
        scanInFlight = true;
        try {
          const result = await scanHostApisFromLocalRepos({
            ...validated.data,
            explorerRootDir: rootDir,
          });
          sendJson(res, 200, result);
        } finally {
          scanInFlight = false;
        }
      },
      { strictOrigin: true, failClosedPort: true },
    );
  });
}

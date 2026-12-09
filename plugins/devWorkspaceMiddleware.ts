// plugins/devWorkspaceMiddleware.ts
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ViteDevServer } from 'vite';
import { z } from 'zod';
import { mergeDataset } from '../src/core/graphEngine';
import {
  normalizeCodebasePath,
  validateCodebaseRegistry,
  type CodebaseRegistryFile,
} from '../src/data/codebaseSchema';
import type { AppManifest, FlowModuleFile, MergedFlowDataset } from '../src/data/schema';

export class DevMiddlewareError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

const MAX_PROXY_BODY_BYTES = 2 * 1024 * 1024;
const MAX_GIT_INSPECT_BODY_BYTES = 256 * 1024;
const MAX_GIT_SNAPSHOT_BODY_BYTES = 64 * 1024;
const MAX_SOURCE_READ_BODY_BYTES = 64 * 1024;
const MAX_GIT_STATUS_BODY_BYTES = 32 * 1024;
const MAX_SOURCE_READ_BYTES = 300 * 1024;
const MAX_SOURCE_LINES = 4000;
const MAX_CODEBASE_SCAN_BODY_BYTES = 512 * 1024;
const MAX_REPO_WALK_FILES = 4000;
const SKIP_WALK_DIRS = new Set([
  '.git',
  'Pods',
  'build',
  '.build',
  'DerivedData',
  'node_modules',
  '.gradle',
  'Carthage',
  'Tests',
  'UITests',
  'test',
  'androidTest',
]);
const MAX_GIT_DIFF_BYTES = 40 * 1024;
const MAX_MEDIA_UPLOAD_RAW_BYTES = 10 * 1024 * 1024;
const MAX_MEDIA_UPLOAD_BODY_BYTES = 14 * 1024 * 1024;

const ALLOWED_MEDIA_EXTENSIONS = new Set(['.webp', '.png', '.jpg', '.jpeg', '.mp4', '.webm']);
const SAFE_MODULE_NAME_RE = /^[a-z0-9-]+$/i;
const SAFE_GIT_REF_RE = /^[a-zA-Z0-9][a-zA-Z0-9._/@~^-]{0,119}$/;

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // IPv6 loopback, link-local, unique local, IPv4-mapped
  if (host.includes(':')) {
    if (
      host === '::' ||
      host === '::1' ||
      host.startsWith('fe80:') ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('::ffff:')
    ) {
      const v4Suffix = host.startsWith('::ffff:') ? host.slice('::ffff:'.length) : '';
      if (!v4Suffix || isPrivateOrLocalHostname(v4Suffix)) {
        return true;
      }
      return false;
    }
    return false;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!ipv4Match) return false;
  const octets = ipv4Match.slice(1).map((n) => Number(n));
  if (octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;

  const [a, b] = octets;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function isAllowedProxyUrl(
  rawUrl: string,
  extraAllowedOrigins: readonly string[] = [],
): { ok: true; url: URL } | { ok: false; reason: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, reason: 'URL đích không được để trống.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'URL proxy không đúng định dạng.' };
  }

  const proto = parsed.protocol.toLowerCase();
  if (proto !== 'http:' && proto !== 'https:') {
    return { ok: false, reason: 'Chỉ hỗ trợ giao thức http/https.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Không cho phép nhúng username/password trong URL.' };
  }

  const allowedOriginSet = new Set<string>();
  for (const originCandidate of extraAllowedOrigins) {
    const cleaned = originCandidate.trim();
    if (!cleaned) continue;
    try {
      const originUrl = new URL(cleaned);
      if (originUrl.protocol === 'http:' || originUrl.protocol === 'https:') {
        allowedOriginSet.add(originUrl.origin);
      }
    } catch {
      // Bỏ qua origin không hợp lệ
    }
  }

  const explicitlyAllowed = allowedOriginSet.has(parsed.origin);
  if (isPrivateOrLocalHostname(parsed.hostname)) {
    if (!explicitlyAllowed) {
      return {
        ok: false,
        reason: 'Chặn truy cập địa chỉ nội bộ/localhost nếu chưa khai báo rõ trong Allowed Origins.',
      };
    }
    return { ok: true, url: parsed };
  }

  if (explicitlyAllowed) {
    return { ok: true, url: parsed };
  }

  const hostLower = parsed.hostname.toLowerCase();
  const isVbotDomain =
    proto === 'https:' && (/(^|\.)vbot\.vn$/i.test(hostLower) || /(^|\.)vpmedia\.vn$/i.test(hostLower));
  if (isVbotDomain) {
    return { ok: true, url: parsed };
  }

  return {
    ok: false,
    reason: `Domain "${parsed.hostname}" chưa nằm trong allowlist (*.vbot.vn, *.vpmedia.vn hoặc Allowed Origins).`,
  };
}

export function validateGitRef(ref: string): boolean {
  const trimmed = ref.trim();
  if (!trimmed || trimmed.startsWith('-')) return false;
  if (trimmed.includes('..') || trimmed.includes('@{') || trimmed.includes('\\') || /\s/.test(trimmed)) {
    return false;
  }
  return SAFE_GIT_REF_RE.test(trimmed);
}

function runGit(repoPath: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd: repoPath,
    encoding: 'utf8',
    timeout: 10000,
    maxBuffer: 4 * 1024 * 1024,
  });
}

function assertValidGitRepo(repoPath: string): string {
  const resolved = path.resolve(repoPath.trim());
  if (!resolved || !fs.existsSync(resolved)) {
    throw new DevMiddlewareError(`Không tìm thấy thư mục repo: "${repoPath}"`, 400);
  }
  const stat = fs.statSync(resolved);
  if (!stat.isDirectory()) {
    throw new DevMiddlewareError(`Đường dẫn không phải thư mục: "${repoPath}"`, 400);
  }
  if (!fs.existsSync(path.join(resolved, '.git'))) {
    throw new DevMiddlewareError(`Thư mục chưa khởi tạo git (.git): "${repoPath}"`, 400);
  }
  return resolved;
}

function parsePorcelainLine(line: string): string | null {
  if (!line || line.length < 4) return null;
  let pathPart = line.slice(3).trim();
  if (!pathPart) return null;
  const renameIdx = pathPart.indexOf(' -> ');
  if (renameIdx >= 0) {
    pathPart = pathPart.slice(renameIdx + 4).trim();
  }
  if (pathPart.startsWith('"') && pathPart.endsWith('"')) {
    pathPart = pathPart.slice(1, -1);
  }
  return pathPart.replace(/\\/g, '/');
}

function buildCodeRefCandidates(rawRef: string, platform?: 'ios' | 'android'): string[] {
  const normalized = rawRef.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  const candidates = new Set<string>();
  if (normalized) candidates.add(normalized);
  if (platform === 'android' || normalized.startsWith('VBot-Android/')) {
    candidates.add(normalized.replace(/^VBot-Android\//, ''));
  }
  if (platform === 'ios' || normalized.startsWith('VBot-iOS/')) {
    candidates.add(normalized.replace(/^VBot-iOS\//, ''));
  }
  return [...candidates].filter(Boolean);
}

export function inspectLocalGitRepo(options: {
  repoPath: string;
  mode: 'diff' | 'drift';
  baseRef?: string;
  codeRefs?: string[];
  platform?: 'ios' | 'android';
}):
  | { ok: true; mode: 'diff'; branch: string; changedFiles: string[] }
  | {
      ok: true;
      mode: 'drift';
      branch: string;
      files: Record<string, { exists: boolean; lastCommitDate?: string }>;
    } {
  const repoRoot = assertValidGitRepo(options.repoPath);

  let branch = 'HEAD';
  try {
    branch = runGit(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD']).trim() || 'HEAD';
  } catch {
    branch = 'HEAD';
  }

  if (options.mode === 'diff') {
    const fileSet = new Set<string>();
    const baseRef = options.baseRef?.trim();
    if (baseRef) {
      if (!validateGitRef(baseRef)) {
        throw new DevMiddlewareError(`Git ref không hợp lệ: "${baseRef}"`, 400);
      }
      let diffOut = '';
      try {
        diffOut = runGit(repoRoot, ['diff', '--name-only', `${baseRef}...HEAD`]);
      } catch {
        try {
          diffOut = runGit(repoRoot, ['diff', '--name-only', baseRef]);
        } catch (err) {
          throw new DevMiddlewareError(
            `Không thể chạy git diff với ref "${baseRef}": ${err instanceof Error ? err.message : 'lỗi git'}`,
            400,
          );
        }
      }
      for (const line of diffOut.split(/\r?\n/)) {
        const clean = line.trim().replace(/\\/g, '/');
        if (clean) fileSet.add(clean);
      }
    }

    try {
      const statusOut = runGit(repoRoot, ['status', '--porcelain']);
      for (const line of statusOut.split(/\r?\n/)) {
        const parsed = parsePorcelainLine(line);
        if (parsed) fileSet.add(parsed);
      }
    } catch {
      // Bỏ qua nếu repo bare hoặc không có working tree
    }

    const prefix =
      options.platform === 'android'
        ? 'VBot-Android/'
        : options.platform === 'ios'
          ? ''
          : '';
    const changedFiles = [...fileSet]
      .sort()
      .map((f) => (prefix && !f.startsWith(prefix) && !f.startsWith('vb-ma-') ? `${prefix}${f}` : f));

    return {
      ok: true,
      mode: 'diff',
      branch,
      changedFiles,
    };
  }

  const latestDateByRel = new Map<string, string>();
  try {
    const logOut = runGit(repoRoot, ['log', '-n', '250', '--name-only', '--format=COMMIT:%cs']);
    let currentDate = '';
    for (const rawLine of logOut.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.startsWith('COMMIT:')) {
        currentDate = line.slice('COMMIT:'.length).trim();
        continue;
      }
      const norm = line.replace(/\\/g, '/');
      if (currentDate && !latestDateByRel.has(norm)) {
        latestDateByRel.set(norm, currentDate);
      }
    }
  } catch {
    // Repo mới chưa có commit
  }

  const files: Record<string, { exists: boolean; lastCommitDate?: string }> = {};
  for (const rawRef of options.codeRefs ?? []) {
    const candidates = buildCodeRefCandidates(rawRef, options.platform);
    let exists = false;
    let lastCommitDate: string | undefined;

    for (const rel of candidates) {
      const resolved = path.resolve(repoRoot, rel);
      if (resolved.startsWith(repoRoot + path.sep) && fs.existsSync(resolved)) {
        exists = true;
      }
      const commitDate = latestDateByRel.get(rel);
      if (commitDate && (!lastCommitDate || commitDate > lastCommitDate)) {
        lastCommitDate = commitDate;
      }
    }

    files[rawRef] = {
      exists,
      ...(lastCommitDate ? { lastCommitDate } : {}),
    };
  }

  return {
    ok: true,
    mode: 'drift',
    branch,
    files,
  };
}

function detectSourceLanguage(relPath: string): 'swift' | 'kotlin' | 'ts' | 'json' | 'text' {
  const lower = relPath.toLowerCase();
  if (lower.endsWith('.swift')) return 'swift';
  if (lower.endsWith('.kt') || lower.endsWith('.kts') || lower.endsWith('.java')) return 'kotlin';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx') || lower.endsWith('.js') || lower.endsWith('.jsx')) {
    return 'ts';
  }
  if (lower.endsWith('.json')) return 'json';
  return 'text';
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findMatchedLinesInSource(lines: readonly string[], symbolQuery: string): {
  matchedLines: number[];
  primaryLine: number | null;
} {
  const query = symbolQuery.trim();
  if (!query) return { matchedLines: [], primaryLine: null };

  const queryLower = query.toLowerCase();
  const defPattern = new RegExp(
    `\\b(?:func|fun|class|struct|enum|protocol|interface|object|const|let|var|val|override|case)\\b[^\\n]*\\b${escapeRegExp(query)}\\b`,
    'i',
  );
  const matchedLines: number[] = [];
  let primaryDefLine: number | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const lineText = lines[i] ?? '';
    if (lineText.toLowerCase().includes(queryLower)) {
      const lineNum = i + 1;
      matchedLines.push(lineNum);
      if (primaryDefLine === null && defPattern.test(lineText)) {
        primaryDefLine = lineNum;
      }
      if (matchedLines.length >= 200) break;
    }
  }

  return {
    matchedLines,
    primaryLine: primaryDefLine ?? matchedLines[0] ?? null,
  };
}

/**
 * Đọc an toàn một file mã nguồn cục bộ trong repo git iOS/Android (chống symlink/path traversal).
 */
export function readLocalSourceFile(options: {
  repoPath: string;
  codeRef: string;
  platform?: 'ios' | 'android';
  symbolQuery?: string;
  includeGitDiff?: boolean;
}): {
  ok: true;
  platform: 'ios' | 'android';
  resolvedRelPath: string;
  language: 'swift' | 'kotlin' | 'ts' | 'json' | 'text';
  totalLines: number;
  truncated: boolean;
  content: string;
  matchedLines: number[];
  primaryLine: number | null;
  gitDiff?: string;
} {
  const repoRoot = assertValidGitRepo(options.repoPath);
  const realRepoRoot = fs.realpathSync(repoRoot);
  const platform: 'ios' | 'android' =
    options.platform ??
    (/\.(kt|java|xml|gradle)(\b|$)/i.test(options.codeRef) || options.codeRef.startsWith('VBot-Android/')
      ? 'android'
      : 'ios');

  const candidates = buildCodeRefCandidates(options.codeRef, platform);
  let resolvedRelPath: string | null = null;
  let realTargetPath: string | null = null;

  for (const rel of candidates) {
    const candidateAbs = path.resolve(realRepoRoot, rel);
    if (!candidateAbs.startsWith(realRepoRoot + path.sep)) {
      continue;
    }
    if (!fs.existsSync(candidateAbs)) {
      continue;
    }
    const realTarget = fs.realpathSync(candidateAbs);
    if (!realTarget.startsWith(realRepoRoot + path.sep)) {
      throw new DevMiddlewareError(
        `Từ chối đọc file nằm ngoài thư mục repo (symlink escape): "${options.codeRef}"`,
        403,
      );
    }
    const stat = fs.statSync(realTarget);
    if (!stat.isFile()) {
      continue;
    }
    resolvedRelPath = path.relative(realRepoRoot, realTarget).replace(/\\/g, '/');
    realTargetPath = realTarget;
    break;
  }

  if (!realTargetPath || !resolvedRelPath) {
    throw new DevMiddlewareError(
      `Không tìm thấy file "${options.codeRef}" trong repo ${platform === 'ios' ? 'VBot-iOS' : 'VBot-Android'}.`,
      404,
    );
  }

  const fileStat = fs.statSync(realTargetPath);
  if (fileStat.size > MAX_SOURCE_READ_BYTES) {
    throw new DevMiddlewareError(
      `File vượt quá giới hạn đọc ${Math.round(MAX_SOURCE_READ_BYTES / 1024)}KB (${Math.round(fileStat.size / 1024)}KB).`,
      413,
    );
  }

  const rawBuf = fs.readFileSync(realTargetPath);
  const probeSlice = rawBuf.subarray(0, Math.min(rawBuf.length, 4096));
  if (probeSlice.includes(0)) {
    throw new DevMiddlewareError('Không hỗ trợ đọc file nhị phân trong Source Peek.', 400);
  }

  const rawText = rawBuf.toString('utf8');
  const allLines = rawText.split(/\r?\n/);
  const truncated = allLines.length > MAX_SOURCE_LINES;
  const visibleLines = truncated ? allLines.slice(0, MAX_SOURCE_LINES) : allLines;
  const { matchedLines, primaryLine } = options.symbolQuery
    ? findMatchedLinesInSource(visibleLines, options.symbolQuery)
    : { matchedLines: [], primaryLine: null };

  let gitDiff: string | undefined;
  if (options.includeGitDiff) {
    try {
      const rawDiff = runGit(realRepoRoot, ['diff', 'HEAD', '--', resolvedRelPath]);
      if (rawDiff.trim()) {
        gitDiff =
          rawDiff.length > MAX_GIT_DIFF_BYTES
            ? `${rawDiff.slice(0, MAX_GIT_DIFF_BYTES)}\n... (diff bị cắt bớt do vượt ${Math.round(MAX_GIT_DIFF_BYTES / 1024)}KB)`
            : rawDiff;
      }
    } catch {
      gitDiff = undefined;
    }
  }

  return {
    ok: true,
    platform,
    resolvedRelPath,
    language: detectSourceLanguage(resolvedRelPath),
    totalLines: allLines.length,
    truncated,
    content: visibleLines.join('\n'),
    matchedLines,
    primaryLine,
    ...(gitDiff !== undefined ? { gitDiff } : {}),
  };
}

export interface RepoGitStatusSummary {
  branch: string;
  dirtyCount: number;
  changedFiles: string[];
  error?: string;
}

/**
 * Đọc nhánh git hiện tại và danh sách file đang sửa cho cả VBot-iOS và VBot-Android (không throw nếu 1 repo lỗi).
 */
export function inspectLocalGitStatus(options: {
  iosRepoPath?: string;
  androidRepoPath?: string;
}): {
  ok: true;
  ios?: RepoGitStatusSummary;
  android?: RepoGitStatusSummary;
} {
  const readSingle = (rawPath: string | undefined, platform: 'ios' | 'android'): RepoGitStatusSummary | undefined => {
    const trimmed = rawPath?.trim();
    if (!trimmed) return undefined;
    try {
      const res = inspectLocalGitRepo({ repoPath: trimmed, mode: 'diff', platform });
      if (res.mode === 'diff') {
        return {
          branch: res.branch,
          dirtyCount: res.changedFiles.length,
          changedFiles: res.changedFiles,
        };
      }
      return { branch: 'HEAD', dirtyCount: 0, changedFiles: [] };
    } catch (err) {
      return {
        branch: '',
        dirtyCount: 0,
        changedFiles: [],
        error: err instanceof Error ? err.message : 'Không đọc được git status',
      };
    }
  };

  return {
    ok: true,
    ...(options.iosRepoPath?.trim() ? { ios: readSingle(options.iosRepoPath, 'ios') } : {}),
    ...(options.androidRepoPath?.trim() ? { android: readSingle(options.androidRepoPath, 'android') } : {}),
  };
}

export function listRecentDatasetCommits(
  rootDir: string,
  limit = 15,
): Array<{ hash: string; date: string; subject: string }> {
  try {
    const out = runGit(rootDir, [
      'log',
      '-n',
      String(Math.min(Math.max(limit, 1), 30)),
      '--format=%h|%cs|%s',
      '--',
      'data/',
    ]);
    return out
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [hash = '', date = '', ...rest] = line.split('|');
        return { hash, date, subject: rest.join('|') };
      })
      .filter((item) => Boolean(item.hash));
  } catch {
    return [];
  }
}

export function readDatasetSnapshotFromGit(
  rootDir: string,
  gitRef: string,
): { ok: true; ref: string; commitDate?: string; dataset: MergedFlowDataset } {
  const cleanRef = gitRef.trim();
  if (!validateGitRef(cleanRef)) {
    throw new DevMiddlewareError(`Git ref không hợp lệ: "${gitRef}"`, 400);
  }

  let manifestRaw: string;
  try {
    manifestRaw = runGit(rootDir, ['show', `${cleanRef}:data/app.json`]);
  } catch (err) {
    throw new DevMiddlewareError(
      `Không đọc được data/app.json tại ref "${cleanRef}": ${err instanceof Error ? err.message : 'lỗi git'}`,
      404,
    );
  }

  const manifest = JSON.parse(manifestRaw) as AppManifest;
  const modules: FlowModuleFile[] = [];
  for (const modName of manifest.moduleFiles) {
    if (!SAFE_MODULE_NAME_RE.test(modName)) {
      throw new DevMiddlewareError(`Tên module không hợp lệ: "${modName}"`, 400);
    }
    try {
      const modRaw = runGit(rootDir, ['show', `${cleanRef}:data/modules/${modName}.json`]);
      modules.push(JSON.parse(modRaw) as FlowModuleFile);
    } catch (err) {
      throw new DevMiddlewareError(
        `Không đọc được data/modules/${modName}.json tại ref "${cleanRef}": ${err instanceof Error ? err.message : 'lỗi git'}`,
        404,
      );
    }
  }

  let commitDate: string | undefined;
  try {
    commitDate = runGit(rootDir, ['show', '-s', '--format=%cs', cleanRef]).trim() || undefined;
  } catch {
    commitDate = undefined;
  }

  return {
    ok: true,
    ref: cleanRef,
    ...(commitDate ? { commitDate } : {}),
    dataset: mergeDataset(manifest, modules),
  };
}

function writeBufferAtomic(targetPath: string, data: Buffer): void {
  const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(tmpPath, data);
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    if (fs.existsSync(tmpPath)) {
      fs.unlinkSync(tmpPath);
    }
    throw err;
  }
}

function isWebpBuffer(buf: Buffer): boolean {
  return (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  );
}

function isPngOrJpegBuffer(buf: Buffer): boolean {
  if (buf.length < 4) return false;
  const isPng =
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  return isPng || isJpeg;
}

export function saveUploadedMediaFile(
  rootDir: string,
  input: { targetSrc: string; dataBase64: string; mimeType?: string },
): { ok: true; src: string; bytes: number; convertedWithCwebp: boolean } {
  const normalizedInput = input.targetSrc.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalizedInput.startsWith('media/')) {
    throw new DevMiddlewareError('Đường dẫn media phải nằm trong /media/.', 400);
  }

  const mediaRoot = path.resolve(rootDir, 'public', 'media');
  const targetAbs = path.resolve(rootDir, 'public', normalizedInput);
  if (!targetAbs.startsWith(mediaRoot + path.sep)) {
    throw new DevMiddlewareError('Đường dẫn lưu media vượt phạm vi public/media/.', 400);
  }

  const ext = path.extname(targetAbs).toLowerCase();
  if (!ALLOWED_MEDIA_EXTENSIONS.has(ext)) {
    throw new DevMiddlewareError(`Định dạng media không được hỗ trợ: "${ext}"`, 400);
  }

  const strippedBase64 = input.dataBase64
    .trim()
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/\s+/g, '');
  if (!strippedBase64) {
    throw new DevMiddlewareError('Nội dung file media trống.', 400);
  }

  const buffer = Buffer.from(strippedBase64, 'base64');
  if (buffer.byteLength === 0) {
    throw new DevMiddlewareError('Dữ liệu base64 không hợp lệ.', 400);
  }
  if (buffer.byteLength > MAX_MEDIA_UPLOAD_RAW_BYTES) {
    throw new DevMiddlewareError('Kích thước file media vượt quá giới hạn 10MB.', 413);
  }

  fs.mkdirSync(path.dirname(targetAbs), { recursive: true });

  let convertedWithCwebp = false;
  if (ext === '.webp' && !isWebpBuffer(buffer) && isPngOrJpegBuffer(buffer)) {
    const tmpIn = path.join(os.tmpdir(), `vbot-media-in-${process.pid}-${Date.now()}`);
    const tmpOut = `${targetAbs}.cwebp-${process.pid}-${Date.now()}.webp`;
    try {
      fs.writeFileSync(tmpIn, buffer);
      execFileSync('cwebp', ['-q', '84', tmpIn, '-o', tmpOut], {
        stdio: 'ignore',
        timeout: 15000,
      });
      if (fs.existsSync(tmpOut)) {
        fs.renameSync(tmpOut, targetAbs);
        convertedWithCwebp = true;
      }
    } catch {
      if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
    } finally {
      if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn);
    }
  }

  if (!convertedWithCwebp) {
    writeBufferAtomic(targetAbs, buffer);
  }

  const finalStat = fs.statSync(targetAbs);
  return {
    ok: true,
    src: `/${normalizedInput}`,
    bytes: finalStat.size,
    convertedWithCwebp,
  };
}

function readJsonBody(
  req: IncomingMessage,
  res: ServerResponse,
  maxBytes: number,
  handler: (parsed: unknown) => Promise<void> | void,
): void {
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let overflowed = false;

  req.on('data', (chunk: Uint8Array | string) => {
    if (overflowed) return;
    const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
    totalBytes += buf.byteLength;
    if (totalBytes > maxBytes) {
      overflowed = true;
      res.statusCode = 413;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: 'Payload vượt quá giới hạn kích thước.' }));
      return;
    }
    chunks.push(buf);
  });

  req.on('end', () => {
    if (overflowed) return;
    void (async () => {
      try {
        const rawText = Buffer.concat(chunks).toString('utf8');
        const parsed = rawText ? (JSON.parse(rawText) as unknown) : {};
        await handler(parsed);
      } catch (err) {
        if (err instanceof DevMiddlewareError) {
          res.statusCode = err.statusCode;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err.message }));
          return;
        }
        const msg = err instanceof Error ? err.message : 'Lỗi xử lý yêu cầu local dev.';
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: false, error: msg }));
      }
    })();
  });
}

const ProxyInputSchema = z.object({
  url: z.string().min(1),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']).default('GET'),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.unknown().optional(),
  allowedOrigins: z.array(z.string()).optional(),
});

const GitInspectInputSchema = z.object({
  mode: z.enum(['diff', 'drift']),
  iosRepoPath: z.string().optional(),
  androidRepoPath: z.string().optional(),
  baseRef: z.string().optional(),
  codeRefs: z.array(z.string()).optional(),
});

const GitSnapshotInputSchema = z.object({
  mode: z.enum(['snapshot', 'list_refs']).default('snapshot'),
  gitRef: z.string().optional(),
});

const MediaUploadInputSchema = z.object({
  targetSrc: z.string().min(1),
  dataBase64: z.string().min(1),
  mimeType: z.string().optional(),
});

const SourceReadInputSchema = z.object({
  iosRepoPath: z.string().optional(),
  androidRepoPath: z.string().optional(),
  codeRef: z.string().min(1),
  platform: z.enum(['ios', 'android']).optional(),
  symbolQuery: z.string().optional(),
  includeGitDiff: z.boolean().optional(),
});

const GitStatusInputSchema = z.object({
  iosRepoPath: z.string().optional(),
  androidRepoPath: z.string().optional(),
});

const CodebaseScanInputSchema = z.object({
  iosRepoPath: z.string().optional(),
  androidRepoPath: z.string().optional(),
  registry: z.unknown(),
  flowCodeRefs: z.array(z.string()).optional(),
});

export interface ExtractedSourceSymbol {
  name: string;
  kind: 'class' | 'struct' | 'protocol' | 'interface' | 'func' | 'enum' | 'extension' | 'object';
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
  discoveredSymbols: ExtractedSourceSymbol[];
}

export interface ScannedUntrackedFlowRefItem {
  ref: string;
  platform: 'ios' | 'android';
  exists: boolean;
  resolvedRelPath?: string;
  discoveredSymbols: ExtractedSourceSymbol[];
}

export interface LocalCodebaseScanResult {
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

export function extractSourceSymbols(
  content: string,
  language: 'swift' | 'kotlin',
): ExtractedSourceSymbol[] {
  const results: ExtractedSourceSymbol[] = [];
  const seen = new Set<string>();
  const lines = content.split(/\r?\n/);
  let inBlockComment = false;

  const swiftDeclRe =
    /^(?:@(?:objc|MainActor|available\([^)]*\)|discardableResult|inline\([^)]*\))\s+)*(?:(?:public|private|fileprivate|internal|open|final|override|static|class|convenience|required|mutating|nonmutating|weak|unowned)\s+)*(class|struct|enum|protocol|extension|func)\s+([A-Za-z_][A-Za-z0-9_]*)/;
  const kotlinDeclRe =
    /^(?:@[A-Za-z_][A-Za-z0-9_]*(?:\([^)]*\))?\s+)*(?:(?:public|private|protected|internal|open|abstract|sealed|data|inline|value|inner|enum|annotation|override|suspend|tailrec|operator|infix|external)\s+)*(class|object|interface|fun)\s+(?:<[^>]+>\s*)?(?:[A-Za-z_][A-Za-z0-9_]*\.)?([A-Za-z_][A-Za-z0-9_]*)/;

  for (let i = 0; i < lines.length; i += 1) {
    let trimmed = (lines[i] ?? '').trim();
    if (!trimmed) continue;

    if (inBlockComment) {
      const endIdx = trimmed.indexOf('*/');
      if (endIdx < 0) continue;
      trimmed = trimmed.slice(endIdx + 2).trim();
      inBlockComment = false;
      if (!trimmed) continue;
    }

    if (trimmed.startsWith('/*')) {
      const endIdx = trimmed.indexOf('*/', 2);
      if (endIdx < 0) {
        inBlockComment = true;
        continue;
      }
      trimmed = trimmed.slice(endIdx + 2).trim();
      if (!trimmed) continue;
    }

    if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;

    if (language === 'swift') {
      const m = swiftDeclRe.exec(trimmed);
      if (!m) continue;
      const kind = m[1] as ExtractedSourceSymbol['kind'];
      const name = m[2];
      const key = `${kind}:${name}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push({ name, kind, line: i + 1 });
      }
    } else {
      const m = kotlinDeclRe.exec(trimmed);
      if (!m) continue;
      const rawKind = m[1];
      const kind: ExtractedSourceSymbol['kind'] = rawKind === 'fun' ? 'func' : (rawKind as ExtractedSourceSymbol['kind']);
      const name = m[2];
      const key = `${kind}:${name}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push({ name, kind, line: i + 1 });
      }
    }
  }

  return results;
}

function walkRepoSourceFiles(
  realRepoRoot: string,
  extensions: ReadonlySet<string>,
): { files: string[]; byBasename: Map<string, string[]> } {
  const files: string[] = [];
  const byBasename = new Map<string, string[]>();
  const stack: string[] = [realRepoRoot];

  while (stack.length > 0 && files.length < MAX_REPO_WALK_FILES) {
    const dir = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (files.length >= MAX_REPO_WALK_FILES) break;
      if (entry.isDirectory()) {
        if (SKIP_WALK_DIRS.has(entry.name)) continue;
        stack.push(path.join(dir, entry.name));
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!extensions.has(ext)) continue;
        const full = path.join(dir, entry.name);
        const rel = path.relative(realRepoRoot, full).replace(/\\/g, '/');
        files.push(rel);
        const baseLower = entry.name.toLowerCase();
        const list = byBasename.get(baseLower) ?? [];
        list.push(rel);
        byBasename.set(baseLower, list);
      }
    }
  }

  files.sort();
  return { files, byBasename };
}

function resolveRepoFileForScan(
  realRepoRoot: string,
  rawRef: string,
  platform: 'ios' | 'android',
): { exists: boolean; resolvedRelPath?: string; realTargetPath?: string } {
  const candidates = buildCodeRefCandidates(rawRef, platform);
  for (const rel of candidates) {
    const candidateAbs = path.resolve(realRepoRoot, rel);
    if (!candidateAbs.startsWith(realRepoRoot + path.sep)) continue;
    if (!fs.existsSync(candidateAbs)) continue;
    try {
      const realTarget = fs.realpathSync(candidateAbs);
      if (!realTarget.startsWith(realRepoRoot + path.sep)) continue;
      if (!fs.statSync(realTarget).isFile()) continue;
      return {
        exists: true,
        resolvedRelPath: path.relative(realRepoRoot, realTarget).replace(/\\/g, '/'),
        realTargetPath: realTarget,
      };
    } catch {
      continue;
    }
  }
  return { exists: false };
}

function safeExtractFileSymbols(
  realTargetPath: string,
  language: 'swift' | 'kotlin',
): ExtractedSourceSymbol[] {
  try {
    const stat = fs.statSync(realTargetPath);
    if (stat.size > MAX_SOURCE_READ_BYTES) return [];
    const content = fs.readFileSync(realTargetPath, 'utf8');
    return extractSourceSymbols(content, language);
  } catch {
    return [];
  }
}

export function scanLocalCodebaseRepos(options: {
  iosRepoPath?: string;
  androidRepoPath?: string;
  registry: CodebaseRegistryFile;
  flowCodeRefs?: string[];
}): LocalCodebaseScanResult {
  const iosPathRaw = options.iosRepoPath?.trim();
  const androidPathRaw = options.androidRepoPath?.trim();

  if (!iosPathRaw && !androidPathRaw) {
    throw new DevMiddlewareError(
      'Cần cấu hình ít nhất một đường dẫn local VBot-iOS hoặc VBot-Android trong Cài đặt Dev.',
      400,
    );
  }

  const iosRepo = iosPathRaw ? fs.realpathSync(assertValidGitRepo(iosPathRaw)) : null;
  const androidRepo = androidPathRaw ? fs.realpathSync(assertValidGitRepo(androidPathRaw)) : null;

  let iosBranch: string | undefined;
  let androidBranch: string | undefined;
  if (iosRepo) {
    try {
      iosBranch = runGit(iosRepo, ['rev-parse', '--abbrev-ref', 'HEAD']).trim() || 'HEAD';
    } catch {
      iosBranch = 'HEAD';
    }
  }
  if (androidRepo) {
    try {
      androidBranch = runGit(androidRepo, ['rev-parse', '--abbrev-ref', 'HEAD']).trim() || 'HEAD';
    } catch {
      androidBranch = 'HEAD';
    }
  }

  const iosWalk = iosRepo ? walkRepoSourceFiles(iosRepo, new Set(['.swift'])) : null;
  const androidWalk = androidRepo
    ? walkRepoSourceFiles(androidRepo, new Set(['.kt', '.java']))
    : null;

  const managedResults: ScannedManagedFileItem[] = [];
  const coveredNormPaths = new Set<string>();

  for (const file of options.registry.files) {
    const isAndroid = file.platform === 'android' || file.platform === 'sdk_android';
    const isIos = file.platform === 'ios' || file.platform === 'sdk_ios';
    if (!isIos && !isAndroid) continue;

    const repoRoot = isAndroid ? androidRepo : iosRepo;
    const walk = isAndroid ? androidWalk : iosWalk;
    if (!repoRoot || !walk) continue;

    const plat: 'ios' | 'android' = isAndroid ? 'android' : 'ios';
    const resolved = resolveRepoFileForScan(repoRoot, file.path, plat);
    const normManaged = normalizeCodebasePath(file.path).replace(/^(vbot-ios|vbot-android)\//, '');
    coveredNormPaths.add(`${plat}::${normManaged}`);

    if (!resolved.exists || !resolved.realTargetPath) {
      const baseLower = (file.path.split('/').pop() ?? '').toLowerCase();
      const candidates = walk.byBasename.get(baseLower) ?? [];
      managedResults.push({
        fileId: file.id,
        path: file.path,
        platform: file.platform,
        exists: false,
        suggestedMovedPath: candidates[0],
        missingSymbols: file.symbols.map((s) => s.name),
        matchedSymbols: [],
        discoveredSymbols: [],
      });
      continue;
    }

    if (resolved.resolvedRelPath) {
      coveredNormPaths.add(`${plat}::${normalizeCodebasePath(resolved.resolvedRelPath)}`);
    }

    const discoveredSymbols = safeExtractFileSymbols(
      resolved.realTargetPath,
      plat === 'ios' ? 'swift' : 'kotlin',
    );
    const symbolLineMap = new Map<string, number>();
    for (const ds of discoveredSymbols) {
      if (!symbolLineMap.has(ds.name)) {
        symbolLineMap.set(ds.name, ds.line);
      }
    }

    const missingSymbols: string[] = [];
    const matchedSymbols: Array<{ name: string; line: number }> = [];
    for (const sym of file.symbols) {
      const line = symbolLineMap.get(sym.name);
      if (line !== undefined) {
        matchedSymbols.push({ name: sym.name, line });
      } else {
        missingSymbols.push(sym.name);
      }
    }

    managedResults.push({
      fileId: file.id,
      path: file.path,
      platform: file.platform,
      exists: true,
      resolvedRelPath: resolved.resolvedRelPath,
      missingSymbols,
      matchedSymbols,
      discoveredSymbols: discoveredSymbols.slice(0, 20),
    });
  }

  const untrackedFlowRefs: ScannedUntrackedFlowRefItem[] = [];
  const seenFlowKeys = new Set<string>();
  for (const rawRef of options.flowCodeRefs ?? []) {
    const cleanRef = rawRef.trim();
    if (!cleanRef) continue;
    const isAndroid =
      /\.(kt|java|xml|gradle)(\b|$)/i.test(cleanRef) ||
      cleanRef.startsWith('VBot-Android/') ||
      cleanRef.startsWith('vb-ma-android-sdk/');
    const plat: 'ios' | 'android' = isAndroid ? 'android' : 'ios';
    const norm = normalizeCodebasePath(cleanRef).replace(/^(vbot-ios|vbot-android)\//, '');
    const key = `${plat}::${norm}`;
    if (coveredNormPaths.has(key) || seenFlowKeys.has(key)) continue;
    seenFlowKeys.add(key);

    const repoRoot = plat === 'android' ? androidRepo : iosRepo;
    if (!repoRoot) continue;

    const resolved = resolveRepoFileForScan(repoRoot, cleanRef, plat);
    const discoveredSymbols =
      resolved.exists && resolved.realTargetPath
        ? safeExtractFileSymbols(
            resolved.realTargetPath,
            plat === 'ios' ? 'swift' : 'kotlin',
          ).slice(0, 12)
        : [];
    if (resolved.resolvedRelPath) {
      coveredNormPaths.add(`${plat}::${normalizeCodebasePath(resolved.resolvedRelPath)}`);
    }
    untrackedFlowRefs.push({
      ref: cleanRef,
      platform: plat,
      exists: resolved.exists,
      resolvedRelPath: resolved.resolvedRelPath,
      discoveredSymbols,
    });
  }

  const allUntrackedRepo: Array<{ path: string; platform: 'ios' | 'android' }> = [];
  if (iosWalk) {
    for (const rel of iosWalk.files) {
      const key = `ios::${normalizeCodebasePath(rel)}`;
      if (!coveredNormPaths.has(key)) {
        allUntrackedRepo.push({ path: rel, platform: 'ios' });
      }
    }
  }
  if (androidWalk) {
    for (const rel of androidWalk.files) {
      const key = `android::${normalizeCodebasePath(rel)}`;
      if (!coveredNormPaths.has(key)) {
        allUntrackedRepo.push({ path: rel, platform: 'android' });
      }
    }
  }

  return {
    ok: true,
    checkedIos: Boolean(iosRepo),
    checkedAndroid: Boolean(androidRepo),
    iosBranch,
    androidBranch,
    managedResults,
    untrackedFlowRefs,
    untrackedRepoFiles: allUntrackedRepo.slice(0, 120),
    totalUntrackedRepoCount: allUntrackedRepo.length,
  };
}

export function registerDevWorkspaceMiddleware(
  server: ViteDevServer,
  rootDir: string,
  onMediaUpdated?: () => string[],
): void {
  server.middlewares.use('/__vbot-dev/host-fetch-proxy', (req, res, next) => {
    if (req.method !== 'POST') return next();
    readJsonBody(req, res, MAX_PROXY_BODY_BYTES, async (raw) => {
      const parsed = ProxyInputSchema.safeParse(raw);
      if (!parsed.success) {
        throw new DevMiddlewareError(parsed.error.issues[0]?.message ?? 'Yêu cầu proxy không hợp lệ.', 400);
      }

      const check = isAllowedProxyUrl(parsed.data.url, parsed.data.allowedOrigins);
      if (!check.ok) {
        throw new DevMiddlewareError(check.reason, 403);
      }

      const forwardHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed.data.headers ?? {})) {
        const lower = k.toLowerCase();
        if (lower === 'authorization' || lower === 'cookie' || lower === 'host') continue;
        forwardHeaders[k] = v;
      }

      const hasBody = parsed.data.method !== 'GET' && parsed.data.body !== undefined;
      let bodyPayload: string | undefined;
      if (hasBody) {
        bodyPayload =
          typeof parsed.data.body === 'string'
            ? parsed.data.body
            : JSON.stringify(parsed.data.body);
        if (!Object.keys(forwardHeaders).some((k) => k.toLowerCase() === 'content-type')) {
          forwardHeaders['Content-Type'] = 'application/json';
        }
      }

      const resp = await fetch(check.url.toString(), {
        method: parsed.data.method,
        headers: forwardHeaders,
        ...(bodyPayload !== undefined ? { body: bodyPayload } : {}),
        signal: AbortSignal.timeout(15000),
      });

      const contentType = resp.headers.get('content-type') ?? '';
      const rawText = await resp.text();
      let data: unknown = rawText;
      if (contentType.includes('application/json') || rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = rawText;
        }
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          ok: true,
          status: resp.status,
          url: check.url.toString(),
          headers: Object.fromEntries(resp.headers.entries()),
          data,
        }),
      );
    });
  });

  server.middlewares.use('/__vbot-dev/git/inspect', (req, res, next) => {
    if (req.method !== 'POST') return next();
    readJsonBody(req, res, MAX_GIT_INSPECT_BODY_BYTES, (raw) => {
      const parsed = GitInspectInputSchema.safeParse(raw);
      if (!parsed.success) {
        throw new DevMiddlewareError(parsed.error.issues[0]?.message ?? 'Tham số git inspect không hợp lệ.', 400);
      }

      const { mode, iosRepoPath, androidRepoPath, baseRef, codeRefs } = parsed.data;
      if (!iosRepoPath?.trim() && !androidRepoPath?.trim()) {
        throw new DevMiddlewareError(
          'Chưa cấu hình đường dẫn local VBot-iOS hoặc VBot-Android trong Cài đặt Dev.',
          400,
        );
      }

      if (mode === 'diff') {
        const changedSet = new Set<string>();
        const branches: Record<string, string> = {};
        if (iosRepoPath?.trim()) {
          const iosRes = inspectLocalGitRepo({
            repoPath: iosRepoPath,
            mode: 'diff',
            baseRef,
            platform: 'ios',
          });
          if (iosRes.mode === 'diff') {
            branches.ios = iosRes.branch;
            iosRes.changedFiles.forEach((f) => changedSet.add(f));
          }
        }
        if (androidRepoPath?.trim()) {
          const andRes = inspectLocalGitRepo({
            repoPath: androidRepoPath,
            mode: 'diff',
            baseRef,
            platform: 'android',
          });
          if (andRes.mode === 'diff') {
            branches.android = andRes.branch;
            andRes.changedFiles.forEach((f) => changedSet.add(f));
          }
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            ok: true,
            mode: 'diff',
            branches,
            changedFiles: [...changedSet].sort(),
          }),
        );
        return;
      }

      const mergedFiles: Record<string, { exists: boolean; lastCommitDate?: string }> = {};
      const branches: Record<string, string> = {};
      const allRefs = codeRefs ?? [];
      const iosRefs = allRefs.filter(
        (r) =>
          !r.startsWith('VBot-Android/') &&
          !r.startsWith('vb-ma-android-sdk/') &&
          !/\.(kt|java|xml|gradle)(\b|$)/i.test(r),
      );
      const androidRefs = allRefs.filter((r) => !iosRefs.includes(r));

      if (iosRepoPath?.trim() && iosRefs.length > 0) {
        const iosRes = inspectLocalGitRepo({
          repoPath: iosRepoPath,
          mode: 'drift',
          codeRefs: iosRefs,
          platform: 'ios',
        });
        if (iosRes.mode === 'drift') {
          branches.ios = iosRes.branch;
          Object.assign(mergedFiles, iosRes.files);
        }
      }
      if (androidRepoPath?.trim() && androidRefs.length > 0) {
        const andRes = inspectLocalGitRepo({
          repoPath: androidRepoPath,
          mode: 'drift',
          codeRefs: androidRefs,
          platform: 'android',
        });
        if (andRes.mode === 'drift') {
          branches.android = andRes.branch;
          Object.assign(mergedFiles, andRes.files);
        }
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          ok: true,
          mode: 'drift',
          branches,
          files: mergedFiles,
        }),
      );
    });
  });

  server.middlewares.use('/__vbot-dev/git/dataset-snapshot', (req, res, next) => {
    if (req.method !== 'POST') return next();
    readJsonBody(req, res, MAX_GIT_SNAPSHOT_BODY_BYTES, (raw) => {
      const parsed = GitSnapshotInputSchema.safeParse(raw);
      if (!parsed.success) {
        throw new DevMiddlewareError('Tham số snapshot không hợp lệ.', 400);
      }

      if (parsed.data.mode === 'list_refs') {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true, commits: listRecentDatasetCommits(rootDir) }));
        return;
      }

      if (!parsed.data.gitRef?.trim()) {
        throw new DevMiddlewareError('Thiếu gitRef cần đọc snapshot.', 400);
      }

      const snap = readDatasetSnapshotFromGit(rootDir, parsed.data.gitRef);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(snap));
    });
  });

  server.middlewares.use('/__vbot-dev/media/upload', (req, res, next) => {
    if (req.method !== 'POST') return next();
    readJsonBody(req, res, MAX_MEDIA_UPLOAD_BODY_BYTES, (raw) => {
      const parsed = MediaUploadInputSchema.safeParse(raw);
      if (!parsed.success) {
        throw new DevMiddlewareError(parsed.error.issues[0]?.message ?? 'Dữ liệu upload media không hợp lệ.', 400);
      }

      const result = saveUploadedMediaFile(rootDir, parsed.data);
      const existingMediaPaths = onMediaUpdated ? onMediaUpdated() : [];
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ...result, existingMediaPaths }));
    });
  });

  server.middlewares.use('/__vbot-dev/source/read', (req, res, next) => {
    if (req.method !== 'POST') return next();
    readJsonBody(req, res, MAX_SOURCE_READ_BODY_BYTES, (raw) => {
      const parsed = SourceReadInputSchema.safeParse(raw);
      if (!parsed.success) {
        throw new DevMiddlewareError(
          parsed.error.issues[0]?.message ?? 'Yêu cầu đọc mã nguồn không hợp lệ.',
          400,
        );
      }
      const { iosRepoPath, androidRepoPath, codeRef, platform, symbolQuery, includeGitDiff } =
        parsed.data;
      const inferredPlatform: 'ios' | 'android' =
        platform ??
        (/\.(kt|java|xml|gradle)(\b|$)/i.test(codeRef) ||
        codeRef.startsWith('VBot-Android/') ||
        codeRef.startsWith('vb-ma-android-sdk/')
          ? 'android'
          : 'ios');
      const repoPath =
        inferredPlatform === 'android' ? androidRepoPath?.trim() : iosRepoPath?.trim();
      if (!repoPath) {
        throw new DevMiddlewareError(
          `Chưa cấu hình đường dẫn local ${inferredPlatform === 'android' ? 'VBot-Android' : 'VBot-iOS'} trong Cài đặt Dev.`,
          400,
        );
      }

      const result = readLocalSourceFile({
        repoPath,
        codeRef,
        platform: inferredPlatform,
        symbolQuery,
        includeGitDiff,
      });
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(result));
    });
  });

  server.middlewares.use('/__vbot-dev/git/status', (req, res, next) => {
    if (req.method !== 'POST') return next();
    readJsonBody(req, res, MAX_GIT_STATUS_BODY_BYTES, (raw) => {
      const parsed = GitStatusInputSchema.safeParse(raw);
      if (!parsed.success) {
        throw new DevMiddlewareError('Tham số git status không hợp lệ.', 400);
      }
      const result = inspectLocalGitStatus({
        iosRepoPath: parsed.data.iosRepoPath,
        androidRepoPath: parsed.data.androidRepoPath,
      });
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(result));
    });
  });

  server.middlewares.use('/__vbot-dev/codebase/scan', (req, res, next) => {
    if (req.method !== 'POST') return next();
    readJsonBody(req, res, MAX_CODEBASE_SCAN_BODY_BYTES, (raw) => {
      const parsed = CodebaseScanInputSchema.safeParse(raw);
      if (!parsed.success) {
        throw new DevMiddlewareError('Tham số quét codebase local không hợp lệ.', 400);
      }
      const validatedRegistry = validateCodebaseRegistry(parsed.data.registry);
      if (!validatedRegistry.ok) {
        throw new DevMiddlewareError(
          validatedRegistry.errors[0] ?? 'Dữ liệu Codebase không hợp lệ để quét.',
          400,
        );
      }
      const result = scanLocalCodebaseRepos({
        iosRepoPath: parsed.data.iosRepoPath,
        androidRepoPath: parsed.data.androidRepoPath,
        registry: validatedRegistry.data,
        flowCodeRefs: parsed.data.flowCodeRefs,
      });
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(result));
    });
  });
}

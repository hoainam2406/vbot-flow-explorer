// plugins/dev/miniAppRoutes.ts
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ViteDevServer } from 'vite';
import { z } from 'zod';
import {
  validateMiniAppRegistry,
  type MiniAppLocalRepoScanItem,
  type MiniAppLocalScanReport,
  type MiniAppRegistryFile,
} from '../../src/data/miniAppRegistrySchema.ts';
import {
  DevMiddlewareError,
  getServerPort,
  handleDevJsonPost,
  sendJson,
  writeFileAtomic,
} from './httpUtils.ts';

const MAX_MINIAPP_SCAN_FILE_BYTES = 256 * 1024;
const MAX_PROXY_BODY_BYTES = 2 * 1024 * 1024;
const MAX_MINIAPP_SCAN_BODY_BYTES = 512 * 1024;
const MAX_MEDIA_UPLOAD_RAW_BYTES = 10 * 1024 * 1024;
const MAX_MEDIA_UPLOAD_BODY_BYTES = 14 * 1024 * 1024;

const ALLOWED_MEDIA_EXTENSIONS = new Set(['.webp', '.png', '.jpg', '.jpeg', '.mp4', '.webm']);
const SKIP_MINIAPP_SDK_REPOS = new Set([
  'vb-ma-sdk',
  'vb-ma-ui',
  'vb-ma-ios-sdk',
  'vb-ma-android-sdk',
]);

function extractSemver(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const m = raw.match(/(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/);
  return m?.[1];
}

function readSafeJsonInDir(
  rootReal: string,
  filePath: string,
): Record<string, unknown> | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const real = fs.realpathSync(filePath);
    if (!real.startsWith(rootReal + path.sep)) return null;
    const stat = fs.statSync(real);
    if (!stat.isFile() || stat.size > MAX_MINIAPP_SCAN_FILE_BYTES) return null;
    const parsed = JSON.parse(fs.readFileSync(real, 'utf8')) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function isOlderSemver(actual?: string, target?: string): boolean {
  if (!actual || !target) return false;
  const a = actual.split('-')[0].split('.').map((n) => Number(n) || 0);
  const b = target.split('-')[0].split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av !== bv) return av < bv;
  }
  return false;
}

export function scanLocalMiniAppRepos(params: {
  parentDir: string;
  registry?: MiniAppRegistryFile | null;
}): MiniAppLocalScanReport {
  const resolvedParent = path.resolve(params.parentDir);
  if (!fs.existsSync(resolvedParent)) {
    return {
      parentDir: resolvedParent,
      scannedAt: new Date().toISOString(),
      items: [],
      issueCount: 0,
    };
  }

  const rootReal = fs.realpathSync(resolvedParent);
  const sdkPkg = readSafeJsonInDir(rootReal, path.join(rootReal, 'vb-ma-sdk', 'package.json'));
  const uiPkg = readSafeJsonInDir(rootReal, path.join(rootReal, 'vb-ma-ui', 'package.json'));
  const targetWebSdk =
    extractSemver(typeof sdkPkg?.version === 'string' ? sdkPkg.version : undefined) ??
    params.registry?.targetSdkVersions.webSdk;
  const targetUiKit =
    extractSemver(typeof uiPkg?.version === 'string' ? uiPkg.version : undefined) ??
    params.registry?.targetSdkVersions.uiKit;

  const knownIds = new Set((params.registry?.apps ?? []).map((a) => a.id));
  const items: MiniAppLocalRepoScanItem[] = [];

  for (const entry of fs.readdirSync(rootReal, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('vb-ma-')) continue;
    if (SKIP_MINIAPP_SDK_REPOS.has(entry.name)) continue;

    const repoDir = path.join(rootReal, entry.name);
    let repoReal: string;
    try {
      repoReal = fs.realpathSync(repoDir);
      if (!repoReal.startsWith(rootReal + path.sep)) continue;
    } catch {
      continue;
    }

    const pkg = readSafeJsonInDir(rootReal, path.join(repoReal, 'package.json'));
    const manifest = readSafeJsonInDir(rootReal, path.join(repoReal, 'manifest.json'));
    const deps = {
      ...((pkg?.dependencies && typeof pkg.dependencies === 'object' ? pkg.dependencies : {}) as Record<string, string>),
      ...((pkg?.devDependencies && typeof pkg.devDependencies === 'object' ? pkg.devDependencies : {}) as Record<string, string>),
    };

    const appId =
      typeof manifest?.appId === 'string' && manifest.appId.trim()
        ? manifest.appId.trim()
        : entry.name;
    const packageVersion = typeof pkg?.version === 'string' ? pkg.version.trim() : undefined;
    const manifestVersion = typeof manifest?.version === 'string' ? manifest.version.trim() : undefined;
    const webSdkVersion = extractSemver(deps['@vbotma/sdk']);
    const uiKitVersion = extractSemver(deps['@vbotma/ui']);
    const sdkObj = manifest?.sdk && typeof manifest.sdk === 'object' ? (manifest.sdk as Record<string, unknown>) : null;
    const minSdkVersion = typeof sdkObj?.minVersion === 'string' ? sdkObj.minVersion.trim() : undefined;
    const hidden = typeof manifest?.hidden === 'boolean' ? manifest.hidden : undefined;
    const caps = manifest?.capabilities && typeof manifest.capabilities === 'object'
      ? (manifest.capabilities as Record<string, unknown>)
      : null;
    const moduleTokens = Array.isArray(caps?.moduleTokens)
      ? caps.moduleTokens.map((x) => String(x))
      : [];
    const permissionModules =
      caps?.permissions && typeof caps.permissions === 'object'
        ? Object.keys(caps.permissions as Record<string, unknown>)
        : [];
    const registeredInRegistry = knownIds.size > 0 ? knownIds.has(appId) : true;

    const driftIssues: string[] = [];
    if (!manifest) driftIssues.push('Thiếu file manifest.json');
    if (packageVersion && manifestVersion && packageVersion !== manifestVersion) {
      driftIssues.push(`Lệch version package.json (${packageVersion}) ≠ manifest.json (${manifestVersion})`);
    }
    if (webSdkVersion && targetWebSdk && isOlderSemver(webSdkVersion, targetWebSdk)) {
      driftIssues.push(`@vbotma/sdk cũ (${webSdkVersion} < ${targetWebSdk})`);
    }
    if (uiKitVersion && targetUiKit && isOlderSemver(uiKitVersion, targetUiKit)) {
      driftIssues.push(`@vbotma/ui cũ (${uiKitVersion} < ${targetUiKit})`);
    }
    if (!registeredInRegistry) {
      driftIssues.push(`Chưa đăng ký "${appId}" trong data/miniapps.json`);
    }

    items.push({
      repoName: entry.name,
      repoPath: repoReal,
      appId,
      hasPackageJson: Boolean(pkg),
      hasManifestJson: Boolean(manifest),
      packageVersion,
      manifestVersion,
      webSdkVersion,
      uiKitVersion,
      minSdkVersion,
      hidden,
      moduleTokens,
      permissionModules,
      registeredInRegistry,
      driftIssues,
    });
  }

  items.sort((a, b) => a.repoName.localeCompare(b.repoName));
  return {
    parentDir: rootReal,
    scannedAt: new Date().toISOString(),
    targetWebSdk,
    targetUiKit,
    items,
    issueCount: items.reduce((sum, it) => sum + it.driftIssues.length, 0),
  };
}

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

function writeBufferAtomic(targetPath: string, data: Buffer): void {
  writeFileAtomic(targetPath, data);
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

export function getServerProxyAllowedOrigins(
  env: Record<string, string | undefined> = process.env,
): string[] {
  const raw = env.VBOT_PROXY_ALLOWED_ORIGINS?.trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function isAllowedMiniAppParentDir(
  rootDir: string,
  candidateDir: string,
  env: Record<string, string | undefined> = process.env,
): string | null {
  const allowedCandidates = [path.resolve(rootDir, '..')];
  const envDir = env.VBOT_MINIAPPS_PARENT_DIR?.trim();
  if (envDir) {
    allowedCandidates.push(path.resolve(envDir));
  }

  let realCandidate: string;
  try {
    realCandidate = fs.realpathSync(path.resolve(candidateDir));
  } catch {
    return null;
  }

  for (const allowed of allowedCandidates) {
    try {
      const realAllowed = fs.realpathSync(allowed);
      const allowedPrefix = realAllowed === path.sep ? path.sep : realAllowed + path.sep;
      if (realCandidate === realAllowed || realCandidate.startsWith(allowedPrefix)) {
        return realCandidate;
      }
    } catch {
      continue;
    }
  }
  return null;
}

const ProxyInputSchema = z.object({
  url: z.string().min(1),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']).default('GET'),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.unknown().optional(),
  allowedOrigins: z.array(z.string()).optional(),
});

const MediaUploadInputSchema = z.object({
  targetSrc: z.string().min(1),
  dataBase64: z.string().min(1),
  mimeType: z.string().optional(),
});

export function registerMiniAppRoutes(
  server: ViteDevServer,
  rootDir: string,
  onMediaUpdated?: () => string[],
): void {
  server.middlewares.use('/__vbot-dev/host-fetch-proxy', (req, res, next) => {
    if (req.method !== 'POST') return next();
    handleDevJsonPost(req, res, MAX_PROXY_BODY_BYTES, getServerPort(server), async (raw) => {
      const parsed = ProxyInputSchema.safeParse(raw);
      if (!parsed.success) {
        throw new DevMiddlewareError(parsed.error.issues[0]?.message ?? 'Yêu cầu proxy không hợp lệ.', 400);
      }

      const check = isAllowedProxyUrl(parsed.data.url, getServerProxyAllowedOrigins());
      if (!check.ok) {
        throw new DevMiddlewareError(check.reason, 403);
      }

      const forwardHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed.data.headers ?? {})) {
        const lower = k.toLowerCase();
        if (
          lower === 'authorization' ||
          lower === 'proxy-authorization' ||
          lower === 'cookie' ||
          lower === 'host'
        ) {
          continue;
        }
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
        redirect: 'error',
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

      sendJson(res, 200, {
        ok: true,
        status: resp.status,
        url: check.url.toString(),
        headers: Object.fromEntries(resp.headers.entries()),
        data,
      });
    });
  });

  server.middlewares.use('/__vbot-dev/media/upload', (req, res, next) => {
    if (req.method !== 'POST') return next();
    handleDevJsonPost(req, res, MAX_MEDIA_UPLOAD_BODY_BYTES, getServerPort(server), (raw) => {
      const parsed = MediaUploadInputSchema.safeParse(raw);
      if (!parsed.success) {
        throw new DevMiddlewareError(parsed.error.issues[0]?.message ?? 'Dữ liệu upload media không hợp lệ.', 400);
      }

      const result = saveUploadedMediaFile(rootDir, parsed.data);
      const existingMediaPaths = onMediaUpdated ? onMediaUpdated() : [];
      sendJson(res, 200, { ...result, existingMediaPaths });
    });
  });

  server.middlewares.use('/__vbot-dev/miniapps/scan', (req, res, next) => {
    if (req.method !== 'POST') return next();
    handleDevJsonPost(req, res, MAX_MINIAPP_SCAN_BODY_BYTES, getServerPort(server), (raw) => {
      const body = (raw && typeof raw === 'object' ? raw : {}) as {
        parentDir?: string;
        registry?: unknown;
      };
      const parentDir =
        typeof body.parentDir === 'string' && body.parentDir.trim()
          ? path.resolve(body.parentDir.trim())
          : path.resolve(rootDir, '..');
      const realParentDir = isAllowedMiniAppParentDir(rootDir, parentDir);
      if (!realParentDir) {
        throw new DevMiddlewareError(
          'Đường dẫn parentDir nằm ngoài danh sách thư mục được phép quét.',
          403,
        );
      }
      let registry: MiniAppRegistryFile | null = null;
      if (body.registry !== undefined) {
        const validated = validateMiniAppRegistry(body.registry);
        if (!validated.ok) {
          throw new DevMiddlewareError(
            validated.errors[0] ?? 'Dữ liệu Mini App registry không hợp lệ.',
            400,
          );
        }
        registry = validated.data;
      } else {
        const diskPath = path.resolve(rootDir, 'data', 'miniapps.json');
        if (fs.existsSync(diskPath)) {
          try {
            const parsedDisk = validateMiniAppRegistry(JSON.parse(fs.readFileSync(diskPath, 'utf8')));
            if (parsedDisk.ok) registry = parsedDisk.data;
          } catch {
            // Ignore malformed disk file during ad-hoc scan
          }
        }
      }
      const report = scanLocalMiniAppRepos({ parentDir: realParentDir, registry });
      sendJson(res, 200, { ok: true, report });
    });
  });
}

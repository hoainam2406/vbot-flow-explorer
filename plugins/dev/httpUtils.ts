// plugins/dev/httpUtils.ts
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';

export class DevPatchError extends Error {
  statusCode: number;
  details?: string[];

  constructor(message: string, statusCode = 400, details?: string[]) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class DevMiddlewareError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);
const ALLOWED_SEC_FETCH_SITES = new Set(['same-origin', 'same-site', 'none']);

export interface DevRequestValidationOptions {
  requireJsonPost?: boolean;
  allowedPort?: number;
  strictOrigin?: boolean;
  failClosedPort?: boolean;
}

export function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  if (res.headersSent || res.writableEnded) return;
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
}

export function getServerPort(server: {
  httpServer?: { address(): unknown } | null;
}): number | undefined {
  const addr = server.httpServer?.address();
  if (addr && typeof addr === 'object' && 'port' in addr && typeof addr.port === 'number') {
    return addr.port;
  }
  return undefined;
}

export function writeFileAtomic(targetPath: string, content: string | Uint8Array): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.tmp-${process.pid}-${randomBytes(6).toString('hex')}`;
  try {
    if (typeof content === 'string') {
      fs.writeFileSync(tmpPath, content, { encoding: 'utf8', flag: 'wx' });
    } else {
      fs.writeFileSync(tmpPath, content, { flag: 'wx' });
    }
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // Ignore missing or already-removed temp file
    }
    throw err;
  }
}

export function validateDevRequest(
  req: IncomingMessage,
  res: ServerResponse,
  options?: DevRequestValidationOptions,
): boolean {
  const rawHost = typeof req.headers.host === 'string' ? req.headers.host.trim() : '';
  if (!rawHost) {
    sendJson(res, 403, { ok: false, error: 'Thiếu Host header.' });
    return false;
  }

  if (/[/?#@\s]/.test(rawHost)) {
    sendJson(res, 403, { ok: false, error: 'Host header không hợp lệ.' });
    return false;
  }

  let hostUrl: URL;
  try {
    hostUrl = new URL(`http://${rawHost}`);
  } catch {
    sendJson(res, 403, { ok: false, error: 'Host header không hợp lệ.' });
    return false;
  }

  if (
    hostUrl.pathname !== '/' ||
    hostUrl.search ||
    hostUrl.hash ||
    hostUrl.username ||
    hostUrl.password
  ) {
    sendJson(res, 403, { ok: false, error: 'Host header không hợp lệ.' });
    return false;
  }

  if (!LOOPBACK_HOSTNAMES.has(hostUrl.hostname.toLowerCase())) {
    sendJson(res, 403, { ok: false, error: 'Chỉ chấp nhận truy cập từ loopback host.' });
    return false;
  }

  if (options?.failClosedPort && options.allowedPort === undefined) {
    sendJson(res, 403, { ok: false, error: 'Không xác định được cổng dev server.' });
    return false;
  }

  const hostPort = hostUrl.port ? Number(hostUrl.port) : 80;
  if (options?.allowedPort !== undefined && hostPort !== options.allowedPort) {
    sendJson(res, 403, { ok: false, error: 'Cổng Host không khớp với dev server.' });
    return false;
  }

  const isPost = (req.method ?? '').toUpperCase() === 'POST';

  const secFetchSite =
    typeof req.headers['sec-fetch-site'] === 'string'
      ? req.headers['sec-fetch-site'].trim().toLowerCase()
      : '';
  const allowedSites = options?.strictOrigin
    ? new Set(['same-origin', 'none'])
    : ALLOWED_SEC_FETCH_SITES;
  if (secFetchSite && !allowedSites.has(secFetchSite)) {
    sendJson(res, 403, { ok: false, error: 'Từ chối yêu cầu cross-site.' });
    return false;
  }

  const rawOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (options?.strictOrigin && secFetchSite && !rawOrigin) {
    sendJson(res, 403, { ok: false, error: 'Thiếu Origin header cho yêu cầu trình duyệt.' });
    return false;
  }
  if (rawOrigin) {
    if (rawOrigin === 'null') {
      sendJson(res, 403, { ok: false, error: 'Từ chối Origin: null.' });
      return false;
    }

    let originUrl: URL;
    try {
      originUrl = new URL(rawOrigin);
    } catch {
      sendJson(res, 403, { ok: false, error: 'Origin header không hợp lệ.' });
      return false;
    }

    if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') {
      sendJson(res, 403, { ok: false, error: 'Giao thức Origin không được phép.' });
      return false;
    }

    if (rawOrigin !== originUrl.origin) {
      sendJson(res, 403, { ok: false, error: 'Origin header không hợp lệ.' });
      return false;
    }

    if (!LOOPBACK_HOSTNAMES.has(originUrl.hostname.toLowerCase())) {
      sendJson(res, 403, { ok: false, error: 'Origin không phải loopback host.' });
      return false;
    }

    const originPort = originUrl.port
      ? Number(originUrl.port)
      : originUrl.protocol === 'https:'
        ? 443
        : 80;
    const expectedPort = options?.allowedPort ?? hostPort;
    if (originPort !== expectedPort) {
      sendJson(res, 403, { ok: false, error: 'Cổng Origin không khớp với dev server.' });
      return false;
    }
  }

  if (options?.requireJsonPost && isPost) {
    const rawCt =
      typeof req.headers['content-type'] === 'string' ? req.headers['content-type'].trim() : '';
    const mimeType = rawCt.split(';')[0]?.trim().toLowerCase() ?? '';
    if (mimeType !== 'application/json') {
      sendJson(res, 415, { ok: false, error: 'Yêu cầu Content-Type: application/json.' });
      return false;
    }
  }

  return true;
}

export function readJsonBodyWithLimit(
  req: IncomingMessage,
  res: ServerResponse,
  maxBytes: number,
): Promise<unknown> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let overflowed = false;
    let settled = false;

    const cleanup = () => {
      req.off('data', onData);
      req.off('error', onError);
      req.off('end', onEnd);
      req.off('close', onClose);
    };

    const finish = (value: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    const onData = (chunk: Buffer | Uint8Array | string) => {
      if (overflowed || settled) return;
      const buf = Buffer.isBuffer(chunk)
        ? chunk
        : typeof chunk === 'string'
          ? Buffer.from(chunk, 'utf8')
          : Buffer.from(chunk);
      totalBytes += buf.byteLength;
      if (totalBytes > maxBytes) {
        overflowed = true;
        if (typeof req.pause === 'function') {
          req.pause();
        }
        if (typeof res.once === 'function') {
          res.once('finish', () => {
            req.destroy();
          });
          sendJson(res, 413, { ok: false, error: 'Payload vượt quá giới hạn kích thước.' });
        } else {
          sendJson(res, 413, { ok: false, error: 'Payload vượt quá giới hạn kích thước.' });
          req.destroy();
        }
        finish(undefined);
        return;
      }
      chunks.push(buf);
    };

    const onError = (err: Error) => {
      if (overflowed || settled) return;
      if (!res.headersSent && !res.writableEnded) {
        sendJson(res, 400, { ok: false, error: err.message || 'Lỗi đọc dữ liệu yêu cầu.' });
      }
      finish(undefined);
    };

    const onClose = () => {
      if (overflowed || settled) return;
      if (!res.headersSent && !res.writableEnded) {
        sendJson(res, 400, { ok: false, error: 'Kết nối đã đóng trước khi nhận đủ dữ liệu.' });
      }
      finish(undefined);
    };

    const onEnd = () => {
      if (overflowed || settled) return;
      try {
        const rawText = Buffer.concat(chunks).toString('utf8');
        const parsed = rawText ? (JSON.parse(rawText) as unknown) : {};
        finish(parsed);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'JSON không hợp lệ.';
        sendJson(res, 400, { ok: false, error: msg });
        finish(undefined);
      }
    };

    req.on('data', onData);
    req.on('error', onError);
    req.on('close', onClose);
    req.on('end', onEnd);
  });
}

export function handleDevJsonPost(
  req: IncomingMessage,
  res: ServerResponse,
  maxBytes: number,
  allowedPort: number | undefined,
  handler: (parsed: unknown) => Promise<void> | void,
  validationOptions?: Pick<DevRequestValidationOptions, 'strictOrigin' | 'failClosedPort'>,
): void {
  if (
    !validateDevRequest(req, res, {
      requireJsonPost: true,
      allowedPort,
      ...validationOptions,
    })
  ) {
    return;
  }
  void (async () => {
    const parsed = await readJsonBodyWithLimit(req, res, maxBytes);
    if (parsed === undefined) return;
    try {
      await handler(parsed);
    } catch (err) {
      if (err instanceof DevMiddlewareError) {
        sendJson(res, err.statusCode, { ok: false, error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Lỗi xử lý yêu cầu local dev.';
      sendJson(res, 400, { ok: false, error: msg });
    }
  })();
}

// plugins/dev/vbotWorkRoutes.ts
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ViteDevServer } from 'vite';
import { z } from 'zod';
import {
  mapVbotWorkStatusToWorkboard,
  VPMEDIA_DEFAULT_ASSIGNEE_ID,
  VPMEDIA_DEFAULT_ASSIGNEE_NAME,
  VPMEDIA_DEFAULT_PROJECT_ID,
  VPMEDIA_DEFAULT_PROJECT_NAME,
  VPMEDIA_DEFAULT_PROJECT_SLUG,
  VPMEDIA_DEFAULT_WORKSPACE_ID,
  VPMEDIA_MEMBERS,
  VPMEDIA_PROJECTS,
  type VbotWorkBoardColumn,
  type VbotWorkMemberCatalogItem,
  type VbotWorkProjectCatalogItem,
} from '../../src/core/vbotWorkCatalog.ts';
import {
  DevPatchError,
  getServerPort,
  readJsonBodyWithLimit,
  sendJson,
  validateDevRequest,
} from './httpUtils.ts';

const MAX_VBOT_WORK_BODY_BYTES = 256 * 1024;
const MAX_VBOT_WORK_SYNC_BODY_BYTES = 64 * 1024;
const MAX_VBOT_WORK_SYNC_IDS = 30;
const MAX_VBOT_WORK_CONCURRENCY = 4;
const VBOT_WORK_FETCH_TIMEOUT_MS = 10_000;
const VBOT_WORK_META_CACHE_TTL_MS = 60_000;
const MAX_VBOT_WORK_META_CACHE_ENTRIES = 20;

export const SAFE_VBOT_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;

const DEFAULT_VBOT_WORK_API_BASE = 'https://work.vpmedia.vn';

export function isSafeVbotApiBaseUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.username || parsed.password) return false;
    if (parsed.search || parsed.hash) return false;
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

let vbotWorkInFlight = 0;
const vbotWorkQueue: Array<() => void> = [];

async function withVbotWorkSemaphore<T>(fn: () => Promise<T>): Promise<T> {
  if (vbotWorkInFlight >= MAX_VBOT_WORK_CONCURRENCY) {
    await new Promise<void>((resolve) => {
      vbotWorkQueue.push(resolve);
    });
  } else {
    vbotWorkInFlight += 1;
  }
  try {
    return await fn();
  } finally {
    const next = vbotWorkQueue.shift();
    if (next) {
      next();
    } else {
      vbotWorkInFlight -= 1;
    }
  }
}

async function vbotWorkFetch(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  return withVbotWorkSemaphore(() => {
    const timeoutSignal = AbortSignal.timeout(VBOT_WORK_FETCH_TIMEOUT_MS);
    const signal = init.signal
      ? AbortSignal.any([init.signal, timeoutSignal])
      : timeoutSignal;
    return fetchImpl(url, {
      ...init,
      redirect: 'error',
      signal,
    });
  });
}

const CreateVbotWorkTaskInputSchema = z.object({
  title: z.string().trim().min(1, 'Tiêu đề task không được để trống').max(240),
  description: z.string().max(20000).default(''),
  priority: z
    .enum(['no-priority', 'low', 'medium', 'high', 'urgent'])
    .default('no-priority'),
  status: z
    .enum(['to-do', 'in-progress', 'in-review', 'done', 'pedding', 'archived'])
    .default('to-do'),
  projectId: z.string().trim().regex(SAFE_VBOT_ID_RE, 'projectId không hợp lệ').optional(),
  assigneeId: z.string().trim().regex(SAFE_VBOT_ID_RE, 'assigneeId không hợp lệ').optional(),
  labelIds: z
    .array(z.string().trim().regex(SAFE_VBOT_ID_RE, 'labelId không hợp lệ'))
    .max(10, 'Tối đa 10 labels cho mỗi task')
    .optional(),
});

const SyncVbotWorkTasksInputSchema = z.object({
  taskIds: z.array(z.string().max(64)).max(MAX_VBOT_WORK_SYNC_IDS * 4),
});

export interface VbotWorkMetaResponse {
  ok: true;
  source: 'live' | 'fallback';
  configured: boolean;
  workspaceId: string;
  defaultProjectId: string;
  defaultAssigneeId: string;
  projects: VbotWorkProjectCatalogItem[];
  members: VbotWorkMemberCatalogItem[];
}

export interface SyncedVbotWorkTaskItem {
  id: string;
  ok: boolean;
  status?: string;
  boardStatus?: VbotWorkBoardColumn;
  priority?: string;
  title?: string;
  key?: string;
  error?: string;
}

const vbotWorkMetaCache = new Map<
  string,
  { expiresAt: number; payload: VbotWorkMetaResponse }
>();

function cloneVbotWorkMeta(payload: VbotWorkMetaResponse): VbotWorkMetaResponse {
  return {
    ...payload,
    projects: payload.projects.map((p) => ({ ...p })),
    members: payload.members.map((m) => ({ ...m })),
  };
}

function buildVbotWorkMetaCacheKey(
  apiBase: string,
  workspaceId: string,
  defaultProjectId: string,
  defaultAssigneeId: string,
  authHeader: string,
): string {
  const tokenHash = createHash('sha256').update(authHeader).digest('hex').slice(0, 16);
  return `${apiBase}|${workspaceId}|${defaultProjectId}|${defaultAssigneeId}|${tokenHash}`;
}

function evictExpiredVbotWorkMetaCache(nowMs: number): void {
  for (const [key, entry] of vbotWorkMetaCache.entries()) {
    if (nowMs >= entry.expiresAt) {
      vbotWorkMetaCache.delete(key);
    }
  }
}

export function resetVbotWorkMetaCache(): void {
  vbotWorkMetaCache.clear();
}

function resolveVbotWorkConfig(env: Record<string, string | undefined>): {
  apiBase: string;
  workspaceId: string;
  defaultProjectId: string;
  defaultAssigneeId: string;
} {
  const apiBase = (env.VBOT_WORK_API_BASE?.trim() || DEFAULT_VBOT_WORK_API_BASE).replace(
    /\/+$/,
    '',
  );
  if (!isSafeVbotApiBaseUrl(apiBase)) {
    throw new DevPatchError('URL API VBot Work không hợp lệ hoặc không an toàn.', 400);
  }
  const workspaceId =
    env.VBOT_WORK_WORKSPACE_ID?.trim() || VPMEDIA_DEFAULT_WORKSPACE_ID;
  const defaultProjectId =
    env.VBOT_WORK_PROJECT_ID?.trim() || VPMEDIA_DEFAULT_PROJECT_ID;
  const defaultAssigneeId =
    env.VBOT_WORK_ASSIGNEE_ID?.trim() || VPMEDIA_DEFAULT_ASSIGNEE_ID;

  if (
    !SAFE_VBOT_ID_RE.test(workspaceId) ||
    !SAFE_VBOT_ID_RE.test(defaultProjectId) ||
    !SAFE_VBOT_ID_RE.test(defaultAssigneeId)
  ) {
    throw new DevPatchError('Cấu hình ID VBot Work không hợp lệ.', 400);
  }

  return { apiBase, workspaceId, defaultProjectId, defaultAssigneeId };
}

function sanitizeLiveMembers(raw: unknown): VbotWorkMemberCatalogItem[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.data)) list = obj.data;
    else if (Array.isArray(obj.members)) list = obj.members;
  }
  const result: VbotWorkMemberCatalogItem[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const nestedUser =
      rec.user && typeof rec.user === 'object'
        ? (rec.user as Record<string, unknown>)
        : undefined;
    const rawId = rec.id ?? rec.userId ?? nestedUser?.id;
    const rawName = rec.name ?? rec.displayName ?? nestedUser?.name;
    if (typeof rawId !== 'string' || typeof rawName !== 'string') continue;
    const id = rawId.trim();
    const name = rawName.trim();
    if (!SAFE_VBOT_ID_RE.test(id) || !name || seen.has(id)) continue;
    seen.add(id);
    // Allowlist strictly { id, name } — strip email/role/PII.
    result.push({ id, name });
  }
  return result;
}

function normalizeBearerToken(raw: string | undefined | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || /[\r\n]/.test(trimmed) || /^Bearer$/i.test(trimmed)) return null;
  if (/^Bearer\s+/i.test(trimmed)) {
    return trimmed;
  }
  return `Bearer ${trimmed}`;
}

function readTokenFromEnvFile(filePath: string): string | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      if (key !== 'VBOT_WORK_TOKEN') continue;
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      const normalized = normalizeBearerToken(val);
      if (normalized) return normalized;
    }
  } catch {
    return null;
  }
  return null;
}

export function resolveVbotWorkAuthHeader(
  rootDir: string,
  env: Record<string, string | undefined> = process.env,
  homeDir: string = os.homedir(),
): string | null {
  const fromEnv = normalizeBearerToken(env.VBOT_WORK_TOKEN);
  if (fromEnv) return fromEnv;

  const fromEnvLocal = readTokenFromEnvFile(path.join(rootDir, '.env.local'));
  if (fromEnvLocal) return fromEnvLocal;

  const mcpFiles = [
    path.join(homeDir, '.gemini', 'antigravity', 'mcp_config.json'),
    path.join(homeDir, '.cursor', 'mcp.json'),
    path.join(homeDir, '.claude.json'),
  ];
  for (const cfgPath of mcpFiles) {
    if (!fs.existsSync(cfgPath)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        mcpServers?: Record<string, { headers?: Record<string, string> }>;
      };
      const auth = parsed?.mcpServers?.['vbot-work']?.headers?.Authorization;
      const normalized = normalizeBearerToken(auth);
      if (normalized) return normalized;
    } catch {
      // ignore malformed external config
    }
  }
  return null;
}

export async function fetchVbotWorkMetaOnServer(
  rootDir: string,
  options?: {
    env?: Record<string, string | undefined>;
    homeDir?: string;
    fetchImpl?: typeof fetch;
    now?: () => number;
    bypassCache?: boolean;
  },
): Promise<VbotWorkMetaResponse> {
  const env = options?.env ?? process.env;
  const nowFn = options?.now ?? Date.now;
  const nowMs = nowFn();

  const workspaceId =
    env.VBOT_WORK_WORKSPACE_ID?.trim() || VPMEDIA_DEFAULT_WORKSPACE_ID;
  const defaultProjectId =
    env.VBOT_WORK_PROJECT_ID?.trim() || VPMEDIA_DEFAULT_PROJECT_ID;
  const defaultAssigneeId =
    env.VBOT_WORK_ASSIGNEE_ID?.trim() || VPMEDIA_DEFAULT_ASSIGNEE_ID;

  const buildFallback = (configured: boolean): VbotWorkMetaResponse => ({
    ok: true,
    source: 'fallback',
    configured,
    workspaceId: SAFE_VBOT_ID_RE.test(workspaceId) ? workspaceId : VPMEDIA_DEFAULT_WORKSPACE_ID,
    defaultProjectId: SAFE_VBOT_ID_RE.test(defaultProjectId)
      ? defaultProjectId
      : VPMEDIA_DEFAULT_PROJECT_ID,
    defaultAssigneeId: SAFE_VBOT_ID_RE.test(defaultAssigneeId)
      ? defaultAssigneeId
      : VPMEDIA_DEFAULT_ASSIGNEE_ID,
    projects: VPMEDIA_PROJECTS.map((p) => ({ id: p.id, name: p.name, slug: p.slug })),
    members: VPMEDIA_MEMBERS.map((m) => ({ id: m.id, name: m.name })),
  });

  const authHeader = resolveVbotWorkAuthHeader(rootDir, env, options?.homeDir);
  if (!authHeader) {
    return buildFallback(false);
  }

  const apiBase = (env.VBOT_WORK_API_BASE?.trim() || DEFAULT_VBOT_WORK_API_BASE).replace(
    /\/+$/,
    '',
  );
  if (!isSafeVbotApiBaseUrl(apiBase) || !SAFE_VBOT_ID_RE.test(workspaceId)) {
    return buildFallback(true);
  }

  const effectiveDefaultProjectId = SAFE_VBOT_ID_RE.test(defaultProjectId)
    ? defaultProjectId
    : VPMEDIA_DEFAULT_PROJECT_ID;
  const effectiveDefaultAssigneeId = SAFE_VBOT_ID_RE.test(defaultAssigneeId)
    ? defaultAssigneeId
    : VPMEDIA_DEFAULT_ASSIGNEE_ID;
  const cacheKey = buildVbotWorkMetaCacheKey(
    apiBase,
    workspaceId,
    effectiveDefaultProjectId,
    effectiveDefaultAssigneeId,
    authHeader,
  );

  evictExpiredVbotWorkMetaCache(nowMs);
  if (!options?.bypassCache) {
    const cached = vbotWorkMetaCache.get(cacheKey);
    if (cached && nowMs < cached.expiresAt) {
      return cloneVbotWorkMeta(cached.payload);
    }
  }

  try {
    const resp = await vbotWorkFetch(
      `${apiBase}/api/workspace/${encodeURIComponent(workspaceId)}/members`,
      {
        method: 'GET',
        headers: { Authorization: authHeader },
      },
      options?.fetchImpl,
    );
    if (!resp.ok) {
      return buildFallback(true);
    }
    const rawMembers = (await resp.json()) as unknown;
    const members = sanitizeLiveMembers(rawMembers);
    if (members.length === 0) {
      return buildFallback(true);
    }
    const livePayload: VbotWorkMetaResponse = {
      ok: true,
      source: 'live',
      configured: true,
      workspaceId,
      defaultProjectId: effectiveDefaultProjectId,
      defaultAssigneeId: effectiveDefaultAssigneeId,
      projects: VPMEDIA_PROJECTS.map((p) => ({ id: p.id, name: p.name, slug: p.slug })),
      members,
    };
    while (
      vbotWorkMetaCache.size >= MAX_VBOT_WORK_META_CACHE_ENTRIES &&
      !vbotWorkMetaCache.has(cacheKey)
    ) {
      const oldestKey = vbotWorkMetaCache.keys().next().value;
      if (oldestKey === undefined) break;
      vbotWorkMetaCache.delete(oldestKey);
    }
    vbotWorkMetaCache.set(cacheKey, {
      expiresAt: nowMs + VBOT_WORK_META_CACHE_TTL_MS,
      payload: cloneVbotWorkMeta(livePayload),
    });
    return cloneVbotWorkMeta(livePayload);
  } catch {
    return buildFallback(true);
  }
}

export async function createVbotWorkTaskOnServer(
  rootDir: string,
  rawBody: unknown,
  options?: {
    env?: Record<string, string | undefined>;
    homeDir?: string;
    fetchImpl?: typeof fetch;
  },
): Promise<{
  ok: true;
  task: {
    id: string;
    number?: number;
    key: string;
    title: string;
    projectName: string;
    assigneeName: string;
    url: string;
  };
}> {
  const parsedInput = CreateVbotWorkTaskInputSchema.safeParse(rawBody);
  if (!parsedInput.success) {
    const firstMsg = parsedInput.error.issues[0]?.message || 'Dữ liệu task không hợp lệ.';
    throw new DevPatchError(firstMsg, 400);
  }

  const env = options?.env ?? process.env;
  const authHeader = resolveVbotWorkAuthHeader(rootDir, env, options?.homeDir);
  if (!authHeader) {
    throw new DevPatchError(
      'Chưa cấu hình token VBot Work. Hãy thêm VBOT_WORK_TOKEN vào file .env.local hoặc kiểm tra mcp_config.json rồi chạy lại pnpm dev.',
      503,
    );
  }

  const { apiBase, workspaceId, defaultProjectId, defaultAssigneeId } =
    resolveVbotWorkConfig(env);
  const projectId = parsedInput.data.projectId ?? defaultProjectId;
  const userId = parsedInput.data.assigneeId ?? defaultAssigneeId;
  const fetchFn = options?.fetchImpl ?? fetch;

  const projectInfo = VPMEDIA_PROJECTS.find((p) => p.id === projectId);
  const assigneeInfo = VPMEDIA_MEMBERS.find((m) => m.id === userId);

  const resp = await vbotWorkFetch(
    `${apiBase}/api/task/${encodeURIComponent(projectId)}`,
    {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: parsedInput.data.title,
        description: parsedInput.data.description,
        priority: parsedInput.data.priority,
        status: parsedInput.data.status,
        userId,
      }),
    },
    fetchFn,
  );

  if (!resp.ok) {
    const status = resp.status >= 400 && resp.status < 600 ? resp.status : 502;
    throw new DevPatchError(
      `VBot Work API trả về lỗi HTTP ${resp.status}. Hãy kiểm tra lại token VBOT_WORK_TOKEN.`,
      status,
    );
  }

  const respJson = (await resp.json()) as {
    id?: string;
    number?: number;
    title?: string;
    projectSlug?: string;
    data?: {
      id?: string;
      number?: number;
      title?: string;
      projectSlug?: string;
    };
  };
  const taskObj = respJson?.data ?? respJson ?? {};
  const rawTaskId = typeof taskObj.id === 'string' ? taskObj.id.trim() : '';
  const hasSafeTaskId = SAFE_VBOT_ID_RE.test(rawTaskId);
  const taskId = hasSafeTaskId ? rawTaskId : '';
  const number = typeof taskObj.number === 'number' ? taskObj.number : undefined;
  const slug =
    typeof taskObj.projectSlug === 'string' && taskObj.projectSlug
      ? taskObj.projectSlug
      : (projectInfo?.slug ?? VPMEDIA_DEFAULT_PROJECT_SLUG);
  const key = number !== undefined ? `${slug}-${number}` : slug;
  const url = hasSafeTaskId
    ? `${apiBase}/dashboard/workspace/${workspaceId}/project/${projectId}/task/${taskId}`
    : `${apiBase}/dashboard/workspace/${workspaceId}/project/${projectId}/board`;

  // Optional best-effort label attachment via shared semaphore & redirect:'error'.
  if (hasSafeTaskId && parsedInput.data.labelIds && parsedInput.data.labelIds.length > 0) {
    const uniqueLabelIds = [...new Set(parsedInput.data.labelIds)];
    await Promise.all(
      uniqueLabelIds.map(async (labelId) => {
        try {
          await vbotWorkFetch(
            `${apiBase}/api/label/${encodeURIComponent(labelId)}/task/${encodeURIComponent(taskId)}`,
            {
              method: 'POST',
              headers: {
                Authorization: authHeader,
                'Content-Type': 'application/json',
              },
            },
            fetchFn,
          );
        } catch {
          // Best-effort: do not fail created task when label attachment fails.
        }
      }),
    );
  }

  return {
    ok: true,
    task: {
      id: taskId,
      ...(number !== undefined ? { number } : {}),
      key,
      title:
        typeof taskObj.title === 'string' && taskObj.title
          ? taskObj.title
          : parsedInput.data.title,
      projectName: projectInfo?.name ?? VPMEDIA_DEFAULT_PROJECT_NAME,
      assigneeName: assigneeInfo?.name ?? VPMEDIA_DEFAULT_ASSIGNEE_NAME,
      url,
    },
  };
}

export async function syncVbotWorkTasksOnServer(
  rootDir: string,
  rawBody: unknown,
  options?: {
    env?: Record<string, string | undefined>;
    homeDir?: string;
    fetchImpl?: typeof fetch;
  },
): Promise<{ ok: true; results: SyncedVbotWorkTaskItem[] }> {
  const parsedInput = SyncVbotWorkTasksInputSchema.safeParse(rawBody);
  if (!parsedInput.success) {
    throw new DevPatchError('Danh sách taskIds không hợp lệ.', 400);
  }

  const uniqueIds = [...new Set(parsedInput.data.taskIds.map((id) => id.trim()))];
  if (uniqueIds.length > MAX_VBOT_WORK_SYNC_IDS) {
    throw new DevPatchError(
      `Chỉ hỗ trợ đồng bộ tối đa ${MAX_VBOT_WORK_SYNC_IDS} task mỗi lần.`,
      400,
    );
  }
  for (const id of uniqueIds) {
    if (!SAFE_VBOT_ID_RE.test(id)) {
      throw new DevPatchError(`taskId không hợp lệ: "${id}"`, 400);
    }
  }
  if (uniqueIds.length === 0) {
    return { ok: true, results: [] };
  }

  const env = options?.env ?? process.env;
  const authHeader = resolveVbotWorkAuthHeader(rootDir, env, options?.homeDir);
  if (!authHeader) {
    throw new DevPatchError(
      'Chưa cấu hình token VBot Work. Hãy thêm VBOT_WORK_TOKEN vào file .env.local rồi chạy lại pnpm dev.',
      503,
    );
  }

  const { apiBase } = resolveVbotWorkConfig(env);
  const fetchFn = options?.fetchImpl ?? fetch;

  const results = await Promise.all(
    uniqueIds.map(async (id): Promise<SyncedVbotWorkTaskItem> => {
      try {
        const resp = await vbotWorkFetch(
          `${apiBase}/api/task/${encodeURIComponent(id)}`,
          {
            method: 'GET',
            headers: { Authorization: authHeader },
          },
          fetchFn,
        );
        if (!resp.ok) {
          return {
            id,
            ok: false,
            error: `HTTP ${resp.status}`,
          };
        }
        const rawJson = (await resp.json()) as {
          status?: string;
          priority?: string;
          title?: string;
          number?: number;
          projectSlug?: string;
          data?: {
            status?: string;
            priority?: string;
            title?: string;
            number?: number;
            projectSlug?: string;
          };
        };
        const taskObj = rawJson?.data ?? rawJson ?? {};
        const status = typeof taskObj.status === 'string' ? taskObj.status : undefined;
        const number = typeof taskObj.number === 'number' ? taskObj.number : undefined;
        const slug = typeof taskObj.projectSlug === 'string' ? taskObj.projectSlug : '';
        return {
          id,
          ok: true,
          ...(status ? { status, boardStatus: mapVbotWorkStatusToWorkboard(status) } : {}),
          ...(typeof taskObj.priority === 'string' ? { priority: taskObj.priority } : {}),
          ...(typeof taskObj.title === 'string' ? { title: taskObj.title } : {}),
          ...(slug && number !== undefined ? { key: `${slug}-${number}` } : {}),
        };
      } catch (err) {
        return {
          id,
          ok: false,
          error: err instanceof Error ? err.message : 'Lỗi đồng bộ task',
        };
      }
    }),
  );

  return { ok: true, results };
}

export function registerVbotWorkRoutes(server: ViteDevServer, rootDir: string): void {
  server.middlewares.use('/__vbot-dev/vbot-work/meta', (req, res, next) => {
    if (req.method !== 'GET') return next();
    if (!validateDevRequest(req, res, { allowedPort: getServerPort(server) })) return;
    void (async () => {
      try {
        const result = await fetchVbotWorkMetaOnServer(rootDir);
        sendJson(res, 200, result);
      } catch (err) {
        if (err instanceof DevPatchError) {
          sendJson(res, err.statusCode, { ok: false, error: err.message });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Lỗi không xác định khi tải meta VBot Work.';
        sendJson(res, 500, { ok: false, error: msg });
      }
    })();
  });

  server.middlewares.use('/__vbot-dev/vbot-work/sync-tasks', (req, res, next) => {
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
      const parsedBody = await readJsonBodyWithLimit(req, res, MAX_VBOT_WORK_SYNC_BODY_BYTES);
      if (parsedBody === undefined) return;
      try {
        const result = await syncVbotWorkTasksOnServer(rootDir, parsedBody);
        sendJson(res, 200, result);
      } catch (err) {
        if (err instanceof DevPatchError) {
          sendJson(res, err.statusCode, { ok: false, error: err.message });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Lỗi không xác định khi đồng bộ task.';
        sendJson(res, 500, { ok: false, error: msg });
      }
    })();
  });

  server.middlewares.use('/__vbot-dev/vbot-work/create-task', (req, res, next) => {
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
      const parsedBody = await readJsonBodyWithLimit(req, res, MAX_VBOT_WORK_BODY_BYTES);
      if (parsedBody === undefined) return;
      try {
        const result = await createVbotWorkTaskOnServer(rootDir, parsedBody);
        sendJson(res, 200, result);
      } catch (err) {
        if (err instanceof DevPatchError) {
          sendJson(res, err.statusCode, { ok: false, error: err.message });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Lỗi không xác định khi tạo task.';
        sendJson(res, 500, { ok: false, error: msg });
      }
    })();
  });
}

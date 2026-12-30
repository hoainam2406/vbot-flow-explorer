// tests/vbotWorkSync.test.ts
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { ViteDevServer } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  mapVbotWorkStatusToWorkboard,
  VPMEDIA_DEFAULT_ASSIGNEE_ID,
  VPMEDIA_DEFAULT_PROJECT_ID,
  VPMEDIA_DEFAULT_WORKSPACE_ID,
  VPMEDIA_MEMBERS,
  VPMEDIA_PROJECTS,
} from '../src/core/vbotWorkCatalog';
import { PUBLIC_LEAK_FORBIDDEN_TOKENS } from '../src/core/auditSyncEngine';
import {
  createVbotWorkTaskOnServer,
  DevPatchError,
  fetchVbotWorkMetaOnServer,
  flowDataPlugin,
  isSafeVbotApiBaseUrl,
  resetVbotWorkMetaCache,
  resolveVbotWorkAuthHeader,
  SAFE_VBOT_ID_RE,
  syncVbotWorkTasksOnServer,
} from '../plugins/flowDataPlugin';

type MiddlewareHandler = (
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
) => void;

function createMockReq(options: {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}): IncomingMessage & { emitBody: () => void } {
  const emitter = new EventEmitter() as IncomingMessage & {
    emitBody: () => void;
    method: string;
    headers: Record<string, string>;
  };
  emitter.method = options.method ?? 'GET';
  emitter.headers = options.headers ?? {};
  Object.assign(emitter, { destroy: vi.fn(() => emitter) });
  emitter.emitBody = () => {
    if (options.body !== undefined) {
      emitter.emit('data', Buffer.from(options.body, 'utf8'));
    }
    emitter.emit('end');
  };
  return emitter;
}

function createMockRes(): ServerResponse & {
  bodyText: string;
  jsonBody: () => Record<string, unknown>;
} {
  const emitter = new EventEmitter();
  const headersMap: Record<string, string> = {};
  const res = Object.assign(emitter, {
    statusCode: 200,
    writableEnded: false,
    headersSent: false,
    bodyText: '',
    setHeader(name: string, value: string) {
      headersMap[name.toLowerCase()] = value;
      return res;
    },
    getHeader(name: string) {
      return headersMap[name.toLowerCase()];
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) {
        res.bodyText += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      }
      res.writableEnded = true;
      res.headersSent = true;
      emitter.emit('finish');
      return res;
    },
    jsonBody() {
      return JSON.parse(res.bodyText || '{}') as Record<string, unknown>;
    },
  });
  return res as unknown as ServerResponse & {
    bodyText: string;
    jsonBody: () => Record<string, unknown>;
  };
}

function createMockDevServer(port = 5173): {
  server: ViteDevServer;
  routes: Map<string, MiddlewareHandler>;
} {
  const routes = new Map<string, MiddlewareHandler>();
  const server = {
    httpServer: {
      address: () => ({ port, address: '127.0.0.1', family: 'IPv4' }),
    },
    middlewares: {
      use(route: string, handler: MiddlewareHandler) {
        routes.set(route, handler);
      },
    },
    moduleGraph: {
      getModuleById: () => undefined,
      invalidateModule: () => undefined,
      idToModuleMap: new Map(),
    },
  } as unknown as ViteDevServer;
  return { server, routes };
}

afterEach(() => {
  resetVbotWorkMetaCache();
  vi.restoreAllMocks();
});

describe('vbotWorkCatalog', () => {
  it('exports real VPMEDIA IDs with zero emails in members catalog', () => {
    expect(VPMEDIA_DEFAULT_WORKSPACE_ID).toBe('hWPuKo7SL4lPvs176L5epSN3OStLwhtl');
    expect(VPMEDIA_DEFAULT_PROJECT_ID).toBe('us0ldnoyj97idvvhjm7wjnfs');
    expect(VPMEDIA_DEFAULT_ASSIGNEE_ID).toBe('tam2836x9f3Icten824YV2UDcuQX4WDx');
    expect(VPMEDIA_PROJECTS.length).toBeGreaterThanOrEqual(16);
    expect(VPMEDIA_MEMBERS.length).toBeGreaterThanOrEqual(20);
    expect(VPMEDIA_PROJECTS.some((p) => p.id === VPMEDIA_DEFAULT_PROJECT_ID && p.slug === 'VbM')).toBe(
      true,
    );
    for (const member of VPMEDIA_MEMBERS) {
      expect(Object.keys(member).sort()).toEqual(['id', 'name']);
      expect(member.name).not.toContain('@');
    }
  });

  it('maps VBot Work statuses to workboard columns', () => {
    expect(mapVbotWorkStatusToWorkboard('to-do')).toBe('todo');
    expect(mapVbotWorkStatusToWorkboard('in-progress')).toBe('doing');
    expect(mapVbotWorkStatusToWorkboard('in-review')).toBe('review');
    expect(mapVbotWorkStatusToWorkboard('done')).toBe('done');
    expect(mapVbotWorkStatusToWorkboard('pedding')).toBe('todo');
    expect(mapVbotWorkStatusToWorkboard('archived')).toBe('done');
    expect(mapVbotWorkStatusToWorkboard('unknown-status')).toBe('todo');
    expect(mapVbotWorkStatusToWorkboard(undefined)).toBe('todo');
  });

  it('lists sensitive VBot Work IDs and dev routes in PUBLIC_LEAK_FORBIDDEN_TOKENS', () => {
    for (const token of [
      'hWPuKo7SL4lPvs176L5epSN3OStLwhtl',
      'us0ldnoyj97idvvhjm7wjnfs',
      'tam2836x9f3Icten824YV2UDcuQX4WDx',
      '__vbot-dev/vbot-work/meta',
      '__vbot-dev/vbot-work/sync-tasks',
      '__vbot-dev/vbot-work/create-task',
    ]) {
      expect(PUBLIC_LEAK_FORBIDDEN_TOKENS).toContain(token);
    }
  });
});

describe('isSafeVbotApiBaseUrl and SAFE_VBOT_ID_RE', () => {
  it('validates API base URLs safely', () => {
    expect(isSafeVbotApiBaseUrl('https://work.vpmedia.vn')).toBe(true);
    expect(isSafeVbotApiBaseUrl('http://localhost:8787')).toBe(true);
    expect(isSafeVbotApiBaseUrl('http://127.0.0.1:9000')).toBe(true);
    expect(isSafeVbotApiBaseUrl('http://evil.example')).toBe(false);
    expect(isSafeVbotApiBaseUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeVbotApiBaseUrl('https://user:pass@work.vpmedia.vn')).toBe(false);
    expect(isSafeVbotApiBaseUrl('http://user@127.0.0.1:9000')).toBe(false);
    expect(isSafeVbotApiBaseUrl('https://work.vpmedia.vn?foo=bar')).toBe(false);
    expect(isSafeVbotApiBaseUrl('https://work.vpmedia.vn#frag')).toBe(false);
    expect(isSafeVbotApiBaseUrl('not-a-url')).toBe(false);
  });

  it('validates VBot IDs against SAFE_VBOT_ID_RE', () => {
    expect(SAFE_VBOT_ID_RE.test('us0ldnoyj97idvvhjm7wjnfs')).toBe(true);
    expect(SAFE_VBOT_ID_RE.test('ab')).toBe(false);
    expect(SAFE_VBOT_ID_RE.test('../secret')).toBe(false);
    expect(SAFE_VBOT_ID_RE.test('task/1234')).toBe(false);
    expect(SAFE_VBOT_ID_RE.test('a'.repeat(65))).toBe(false);
  });

  it('rejects empty Bearer token and CR/LF in VBOT_WORK_TOKEN', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-tok-'));
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-tok-home-'));
    try {
      expect(resolveVbotWorkAuthHeader(tmpRoot, { VBOT_WORK_TOKEN: 'Bearer' }, tmpHome)).toBeNull();
      expect(resolveVbotWorkAuthHeader(tmpRoot, { VBOT_WORK_TOKEN: 'Bearer   ' }, tmpHome)).toBeNull();
      expect(resolveVbotWorkAuthHeader(tmpRoot, { VBOT_WORK_TOKEN: 'tok\r\nEvil: 1' }, tmpHome)).toBeNull();
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });
});

describe('createVbotWorkTaskOnServer hardened multi-project support', () => {
  it('validates projectId, assigneeId, labelIds, uses redirect:error and timeout, and falls back URL on invalid response taskId', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-sync-create-'));
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-sync-home-'));
    try {
      const env = { VBOT_WORK_TOKEN: 'secret-tok' };
      await expect(
        createVbotWorkTaskOnServer(
          tmpRoot,
          { title: 'Bad project', projectId: '../etc' },
          { env, homeDir: tmpHome },
        ),
      ).rejects.toMatchObject({ statusCode: 400 });

      await expect(
        createVbotWorkTaskOnServer(
          tmpRoot,
          { title: 'Bad assignee', assigneeId: 'x' },
          { env, homeDir: tmpHome },
        ),
      ).rejects.toMatchObject({ statusCode: 400 });

      await expect(
        createVbotWorkTaskOnServer(
          tmpRoot,
          {
            title: 'Too many labels',
            labelIds: Array.from({ length: 11 }, (_, i) => `lbl_${i + 1}`),
          },
          { env, homeDir: tmpHome },
        ),
      ).rejects.toMatchObject({ statusCode: 400 });

      const calls: Array<{ url: string; init?: RequestInit }> = [];
      const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(input), init });
        if (calls.length === 1) {
          return new Response(
            JSON.stringify({
              id: 'valid_task_123',
              number: 42,
              title: 'Multi project task',
              projectSlug: 'API',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }) as typeof fetch;

      const created = await createVbotWorkTaskOnServer(
        tmpRoot,
        {
          title: 'Multi project task',
          description: 'desc',
          priority: 'high',
          projectId: 'qlxew83kuxowkqydnksuiphl',
          assigneeId: 'ZRoLlpc0W4wk8ld1bNAf1wV2pzhsyDnH',
          labelIds: ['label_0001'],
        },
        { env, homeDir: tmpHome, fetchImpl: mockFetch },
      );

      expect(calls[0]?.url).toBe('https://work.vpmedia.vn/api/task/qlxew83kuxowkqydnksuiphl');
      expect(calls[0]?.init?.redirect).toBe('error');
      expect(calls[0]?.init?.signal).toBeInstanceOf(AbortSignal);
      expect(created.task.projectName).toBe('vbot-backend');
      expect(created.task.assigneeName).toBe('Văn Tài');
      expect(created.task.url).toBe(
        'https://work.vpmedia.vn/dashboard/workspace/hWPuKo7SL4lPvs176L5epSN3OStLwhtl/project/qlxew83kuxowkqydnksuiphl/task/valid_task_123',
      );
      expect(calls.length).toBe(2);
      expect(calls[1]?.init?.redirect).toBe('error');

      // Invalid response taskId falls back to board URL
      const badIdFetch = (async () =>
        new Response(
          JSON.stringify({
            id: '../evil/path?x=1',
            number: 99,
            title: 'Fallback URL task',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )) as typeof fetch;

      const fallbackTask = await createVbotWorkTaskOnServer(
        tmpRoot,
        { title: 'Fallback URL task' },
        { env, homeDir: tmpHome, fetchImpl: badIdFetch },
      );
      expect(fallbackTask.task.url).toBe(
        'https://work.vpmedia.vn/dashboard/workspace/hWPuKo7SL4lPvs176L5epSN3OStLwhtl/project/us0ldnoyj97idvvhjm7wjnfs/board',
      );
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });
});

describe('fetchVbotWorkMetaOnServer', () => {
  it('falls back to catalog when unconfigured or upstream errors, allowlists {id,name}, caches 60s, and never leaks token', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-meta-'));
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-meta-home-'));
    try {
      const unconf = await fetchVbotWorkMetaOnServer(tmpRoot, { env: {}, homeDir: tmpHome });
      expect(unconf.ok).toBe(true);
      expect(unconf.source).toBe('fallback');
      expect(unconf.configured).toBe(false);
      expect(unconf.projects.length).toBe(VPMEDIA_PROJECTS.length);
      expect(unconf.members.length).toBe(VPMEDIA_MEMBERS.length);
      expect(JSON.stringify(unconf)).not.toContain('@');

      let fetchCount = 0;
      const nowRef = { ms: 1_000_000 };
      const liveFetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
        fetchCount += 1;
        expect(init?.redirect).toBe('error');
        expect(init?.signal).toBeInstanceOf(AbortSignal);
        return new Response(
          JSON.stringify([
            {
              id: 'tam2836x9f3Icten824YV2UDcuQX4WDx',
              name: 'Hoài Nam Live',
              email: 'secret-email@vpmedia.vn',
              role: 'member',
              token: 'should-strip',
            },
            {
              id: 'bad',
              name: 'Too Short ID',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as typeof fetch;

      const env = { VBOT_WORK_TOKEN: 'super-secret-bearer-token' };
      const first = await fetchVbotWorkMetaOnServer(tmpRoot, {
        env,
        homeDir: tmpHome,
        fetchImpl: liveFetch,
        now: () => nowRef.ms,
      });
      expect(first.source).toBe('live');
      expect(first.configured).toBe(true);
      expect(first.members).toEqual([
        { id: 'tam2836x9f3Icten824YV2UDcuQX4WDx', name: 'Hoài Nam Live' },
      ]);
      const serialized = JSON.stringify(first);
      expect(serialized).not.toContain('secret-email@vpmedia.vn');
      expect(serialized).not.toContain('super-secret-bearer-token');
      expect(serialized).not.toContain('should-strip');
      expect(fetchCount).toBe(1);

      // Within 60s TTL -> served from cache
      nowRef.ms += 30_000;
      const cached = await fetchVbotWorkMetaOnServer(tmpRoot, {
        env,
        homeDir: tmpHome,
        fetchImpl: liveFetch,
        now: () => nowRef.ms,
      });
      expect(cached.source).toBe('live');
      expect(fetchCount).toBe(1);

      // After 60s TTL -> refetches; upstream failure falls back gracefully
      nowRef.ms += 61_000;
      const failingFetch = (async () => {
        fetchCount += 1;
        return new Response('boom', { status: 502 });
      }) as typeof fetch;
      const fallback = await fetchVbotWorkMetaOnServer(tmpRoot, {
        env,
        homeDir: tmpHome,
        fetchImpl: failingFetch,
        now: () => nowRef.ms,
      });
      expect(fallback.source).toBe('fallback');
      expect(fallback.members.length).toBe(VPMEDIA_MEMBERS.length);
      expect(fetchCount).toBe(2);

      // Different workspaceIds MUST NOT share cached meta entries, and returned payload is cloned.
      const wsCalls: string[] = [];
      const multiWsFetch = (async (input: RequestInfo | URL) => {
        const url = String(input);
        wsCalls.push(url);
        if (url.includes('/workspace_aaaa/')) {
          return new Response(
            JSON.stringify([{ id: 'member_aaaa', name: 'Member A' }]),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify([{ id: 'member_bbbb', name: 'Member B' }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as typeof fetch;

      const metaA1 = await fetchVbotWorkMetaOnServer(tmpRoot, {
        env: { VBOT_WORK_TOKEN: 'tok-a', VBOT_WORK_WORKSPACE_ID: 'workspace_aaaa' },
        homeDir: tmpHome,
        fetchImpl: multiWsFetch,
        now: () => nowRef.ms,
      });
      // Mutate returned array to confirm cache isolation.
      metaA1.members.push({ id: 'mutated_id', name: 'Mutated' });

      const metaB = await fetchVbotWorkMetaOnServer(tmpRoot, {
        env: { VBOT_WORK_TOKEN: 'tok-b', VBOT_WORK_WORKSPACE_ID: 'workspace_bbbb' },
        homeDir: tmpHome,
        fetchImpl: multiWsFetch,
        now: () => nowRef.ms,
      });
      const metaA2 = await fetchVbotWorkMetaOnServer(tmpRoot, {
        env: { VBOT_WORK_TOKEN: 'tok-a', VBOT_WORK_WORKSPACE_ID: 'workspace_aaaa' },
        homeDir: tmpHome,
        fetchImpl: multiWsFetch,
        now: () => nowRef.ms,
      });
      expect(wsCalls.length).toBe(2);
      expect(metaB.workspaceId).toBe('workspace_bbbb');
      expect(metaB.members).toEqual([{ id: 'member_bbbb', name: 'Member B' }]);
      expect(metaA2.workspaceId).toBe('workspace_aaaa');
      expect(metaA2.members).toEqual([{ id: 'member_aaaa', name: 'Member A' }]);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });
});

describe('syncVbotWorkTasksOnServer', () => {
  it('deduplicates IDs, enforces max 30 and SAFE_VBOT_ID_RE, caps concurrency <= 4, and handles partial failures', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-sync-tasks-'));
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-sync-tasks-home-'));
    const env = { VBOT_WORK_TOKEN: 'sync-secret-tok' };
    try {
      // > 30 unique IDs rejected with 400
      const tooMany = Array.from({ length: 31 }, (_, i) => `task_${String(i).padStart(3, '0')}`);
      await expect(
        syncVbotWorkTasksOnServer(tmpRoot, { taskIds: tooMany }, { env, homeDir: tmpHome }),
      ).rejects.toMatchObject({ statusCode: 400 });

      // Invalid ID rejected with 400
      await expect(
        syncVbotWorkTasksOnServer(
          tmpRoot,
          { taskIds: ['valid_001', '../bad-id'] },
          { env, homeDir: tmpHome },
        ),
      ).rejects.toMatchObject({ statusCode: 400 });

      let inFlight = 0;
      let maxInFlight = 0;
      const seenUrls: string[] = [];

      const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        seenUrls.push(url);
        expect(init?.redirect).toBe('error');
        expect(init?.signal).toBeInstanceOf(AbortSignal);
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        try {
          await new Promise((r) => setTimeout(r, 15));
          if (url.endsWith('/task_missing')) {
            return new Response('not found', { status: 404 });
          }
          const id = url.split('/').pop()!;
          return new Response(
            JSON.stringify({
              id,
              status: id === 'task_002' ? 'in-review' : 'in-progress',
              priority: 'high',
              title: `Title ${id}`,
              number: 10,
              projectSlug: 'VbM',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        } finally {
          inFlight -= 1;
        }
      }) as typeof fetch;

      const ids = [
        'task_001',
        'task_001', // duplicate
        'task_002',
        'task_missing',
        'task_004',
        'task_005',
        'task_006',
        'task_007',
        'task_008',
        'task_009',
      ];
      const res = await syncVbotWorkTasksOnServer(
        tmpRoot,
        { taskIds: ids },
        { env, homeDir: tmpHome, fetchImpl: mockFetch },
      );

      expect(res.ok).toBe(true);
      expect(seenUrls.length).toBe(9);
      expect(maxInFlight).toBeLessThanOrEqual(4);
      expect(maxInFlight).toBeGreaterThanOrEqual(2);

      const t2 = res.results.find((r) => r.id === 'task_002');
      expect(t2).toMatchObject({
        id: 'task_002',
        ok: true,
        status: 'in-review',
        boardStatus: 'review',
      });
      const tMissing = res.results.find((r) => r.id === 'task_missing');
      expect(tMissing?.ok).toBe(false);
      expect(tMissing?.error).toBeTruthy();
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });
});

describe('flowDataPlugin HTTP routes for vbot-work sync', () => {
  it('registers meta and sync-tasks routes in internal mode and sets capabilities.vbotWorkSync', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-http-sync-'));
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => new Response('offline', { status: 503 }));
    try {
      const plugin = flowDataPlugin('internal');
      (plugin.configResolved as (c: { root: string }) => void)({ root: tmpRoot });
      const mock = createMockDevServer(5173);
      (plugin.configureServer as (s: ViteDevServer) => void)(mock.server);

      const statusHandler = mock.routes.get('/__vbot-dev/status')!;
      const statusRes = createMockRes();
      statusHandler(
        createMockReq({ method: 'GET', headers: { host: 'localhost:5173' } }),
        statusRes,
        () => undefined,
      );
      expect(statusRes.statusCode).toBe(200);
      expect(
        (statusRes.jsonBody() as { capabilities: Record<string, boolean> }).capabilities
          .vbotWorkSync,
      ).toBe(true);

      const metaHandler = mock.routes.get('/__vbot-dev/vbot-work/meta');
      expect(metaHandler).toBeDefined();
      const metaRes = createMockRes();
      metaHandler!(
        createMockReq({ method: 'GET', headers: { host: 'localhost:5173' } }),
        metaRes,
        () => undefined,
      );
      await vi.waitFor(() => expect(metaRes.writableEnded).toBe(true));
      expect(metaRes.statusCode).toBe(200);
      const metaBody = metaRes.jsonBody();
      expect(metaBody.ok).toBe(true);
      expect(metaBody.source).toBe('fallback');
      if (metaBody.configured) {
        expect(fetchSpy).toHaveBeenCalledTimes(1);
      } else {
        expect(fetchSpy).not.toHaveBeenCalled();
      }

      // DNS rebinding Host rejected on meta
      const badMetaRes = createMockRes();
      metaHandler!(
        createMockReq({ method: 'GET', headers: { host: 'evil.example:5173' } }),
        badMetaRes,
        () => undefined,
      );
      expect(badMetaRes.statusCode).toBe(403);

      const syncHandler = mock.routes.get('/__vbot-dev/vbot-work/sync-tasks');
      expect(syncHandler).toBeDefined();

      // Oversized body (> 64KB) rejected with 413
      const bigBody = JSON.stringify({ taskIds: ['a'.repeat(70 * 1024)] });
      const bigReq = createMockReq({
        method: 'POST',
        headers: {
          host: 'localhost:5173',
          origin: 'http://localhost:5173',
          'content-type': 'application/json',
        },
        body: bigBody,
      });
      const bigRes = createMockRes();
      syncHandler!(bigReq, bigRes, () => undefined);
      bigReq.emitBody();
      await vi.waitFor(() => expect(bigRes.writableEnded).toBe(true));
      expect(bigRes.statusCode).toBe(413);

      // Bad ID rejected with 400
      const badReq = createMockReq({
        method: 'POST',
        headers: {
          host: 'localhost:5173',
          origin: 'http://localhost:5173',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ taskIds: ['../bad'] }),
      });
      const badRes = createMockRes();
      syncHandler!(badReq, badRes, () => undefined);
      badReq.emitBody();
      await vi.waitFor(() => expect(badRes.writableEnded).toBe(true));
      expect(badRes.statusCode).toBe(400);

      // Confirm DevPatchError is exported and used
      expect(new DevPatchError('x', 400).statusCode).toBe(400);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

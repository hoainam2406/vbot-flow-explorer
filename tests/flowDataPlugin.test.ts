// tests/flowDataPlugin.test.ts
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { ViteDevServer } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import {
  readJsonBodyWithLimit,
  validateDevRequest,
  writeFileAtomic,
} from '../plugins/dev/httpUtils';
import {
  inspectLocalGitRepo,
  readLocalSourceFile,
  registerDevWorkspaceMiddleware,
} from '../plugins/devWorkspaceMiddleware';
import {
  applyDevPatchesToDisk,
  buildSourceFileMap,
  collectExistingMediaPaths,
  collectTechOnlyMediaPaths,
  createVbotWorkTaskOnServer,
  DevPatchError,
  flowDataPlugin,
  hasRealMediaFiles,
  listAvailableBranches,
  loadMergedDatasetForBranch,
  resolveVbotWorkAuthHeader,
  saveMiniAppRegistryToDisk,
} from '../plugins/flowDataPlugin';
import type { MiniAppRegistryFile } from '../src/data/miniAppRegistrySchema';
import type {
  AppManifest,
  BranchManifest,
  FlowModuleFile,
  MergedFlowDataset,
} from '../src/data/schema';

describe('collectTechOnlyMediaPaths', () => {
  it('excludes media paths also referenced by audience=all items', () => {
    const dataset: MergedFlowDataset = {
      app: { name: 'VBot', tagline: 'Test' },
      rootNode: {
        id: 'root',
        label: 'Root',
        kind: 'module',
        audience: 'all',
        summary: { overview: 'R' },
        media: [
          { src: '/media/shared.webp', caption: 'Shared', audience: 'all' },
          { src: '/media/tech-only.webp', caption: 'Tech', audience: 'tech' },
        ],
      },
      branches: [
        {
          id: 'b-tech',
          label: 'Tech Branch',
          kind: 'process',
          audience: 'tech',
          summary: { overview: 'T' },
          media: [{ src: '/media/shared.webp', caption: 'Also shared' }],
        },
      ],
      branchEdges: [],
      subtreesByParentId: {},
    };

    const paths = collectTechOnlyMediaPaths(dataset);
    expect(paths).toEqual(['/media/tech-only.webp']);
  });

  it('collects media inside nested tech node subtrees as tech-only', () => {
    const dataset: MergedFlowDataset = {
      app: { name: 'VBot', tagline: 'Test' },
      rootNode: {
        id: 'root',
        label: 'Root',
        kind: 'module',
        audience: 'all',
        summary: { overview: 'R' },
      },
      branches: [
        {
          id: 'b-all',
          label: 'Public Branch',
          kind: 'module',
          audience: 'all',
          summary: { overview: 'P' },
        },
      ],
      branchEdges: [],
      subtreesByParentId: {
        'b-all': {
          title: 'Sub',
          layoutHint: 'flow',
          entryNodeIds: ['n-tech'],
          nodes: [
            {
              id: 'n-tech',
              label: 'Tech Parent',
              kind: 'process',
              audience: 'tech',
              summary: { overview: 'T' },
            },
          ],
          edges: [],
        },
        'n-tech': {
          title: 'Nested under tech',
          layoutHint: 'flow',
          entryNodeIds: ['n-deep'],
          nodes: [
            {
              id: 'n-deep',
              label: 'Deep Child',
              kind: 'action',
              audience: 'all',
              summary: { overview: 'D' },
              media: [{ src: '/media/nested-tech.webp', caption: 'Hidden by parent' }],
            },
          ],
          edges: [],
        },
      },
    };

    expect(collectTechOnlyMediaPaths(dataset)).toEqual(['/media/nested-tech.webp']);
  });

  it('detects whether any referenced media files actually exist under public/', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-media-test-'));
    try {
      const publicMediaDir = path.join(tmpRoot, 'public', 'media', 'app');
      fs.mkdirSync(publicMediaDir, { recursive: true });

      const dataset: MergedFlowDataset = {
        app: { name: 'VBot', tagline: 'Test' },
        rootNode: {
          id: 'root',
          label: 'Root',
          kind: 'module',
          audience: 'all',
          summary: { overview: 'R' },
          media: [
            { src: '/media/app/vbot-home.webp', caption: 'Home', audience: 'all' },
            { src: '../../package.json', caption: 'Outside traversal' },
          ],
        },
        branches: [],
        branchEdges: [],
        subtreesByParentId: {},
      };

      expect(hasRealMediaFiles(tmpRoot, dataset)).toBe(false);

      fs.writeFileSync(path.join(publicMediaDir, 'vbot-home.webp'), 'stub-webp');
      expect(hasRealMediaFiles(tmpRoot, dataset)).toBe(true);
      expect(collectExistingMediaPaths(tmpRoot, dataset)).toEqual(['/media/app/vbot-home.webp']);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('maps inlineSubtrees and module subtrees back to their source files', () => {
    const manifest: AppManifest = {
      schemaVersion: '1.0',
      app: { name: 'VBot', tagline: 'Test' },
      rootNode: { id: 'root', label: 'Root', kind: 'module', audience: 'all', summary: { overview: 'R' } },
      branches: [{ id: 'mod-a', label: 'A', kind: 'module', audience: 'all', summary: { overview: 'A' } }],
      branchEdges: [],
      moduleFiles: ['calling'],
      inlineSubtrees: {
        'mod-inline': {
          title: 'Inline',
          layoutHint: 'tree',
          entryNodeIds: ['i1'],
          nodes: [{ id: 'i1', label: 'I1', kind: 'action', audience: 'all', summary: { overview: 'I1' } }],
          edges: [],
        },
      },
    };
    const modCalling: FlowModuleFile = {
      schemaVersion: '1.0',
      moduleId: 'mod-a',
      subtrees: {
        'mod-a': {
          title: 'Calling',
          layoutHint: 'flow',
          entryNodeIds: ['c1'],
          nodes: [{ id: 'c1', label: 'C1', kind: 'action', audience: 'all', summary: { overview: 'C1' } }],
          edges: [],
        },
      },
    };
    const map = buildSourceFileMap(manifest, [modCalling]);
    expect(map.moduleFiles).toEqual(['calling']);
    expect(map.subtrees).toEqual({
      'mod-inline': 'app.json',
      'mod-a': 'modules/calling.json',
    });
  });

  it('applies valid patches atomically to disk and rejects invalid/path-traversal payloads', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-dev-patch-'));
    try {
      const dataDir = path.join(tmpRoot, 'data');
      const modulesDir = path.join(dataDir, 'modules');
      fs.mkdirSync(modulesDir, { recursive: true });

      const manifest: AppManifest = {
        schemaVersion: '1.0',
        app: { name: 'VBot', tagline: 'Test' },
        rootNode: { id: 'root', label: 'Root', kind: 'module', audience: 'all', summary: { overview: 'R' } },
        branches: [{ id: 'mod-a', label: 'A', kind: 'module', audience: 'all', summary: { overview: 'A' } }],
        branchEdges: [],
        moduleFiles: ['calling'],
      };
      const modCalling: FlowModuleFile = {
        schemaVersion: '1.0',
        moduleId: 'mod-a',
        subtrees: {
          'mod-a': {
            title: 'Calling',
            layoutHint: 'flow',
            entryNodeIds: ['c1'],
            nodes: [{ id: 'c1', label: 'C1', kind: 'action', audience: 'all', summary: { overview: 'C1' } }],
            edges: [],
          },
        },
      };

      fs.writeFileSync(path.join(dataDir, 'app.json'), JSON.stringify(manifest, null, 2));
      fs.writeFileSync(path.join(modulesDir, 'calling.json'), JSON.stringify(modCalling, null, 2));

      const res = applyDevPatchesToDisk(tmpRoot, [
        {
          id: 'p1',
          timestamp: 1000,
          kind: 'update_node',
          nodeId: 'c1',
          node: {
            id: 'c1',
            label: 'C1 Updated',
            kind: 'action',
            audience: 'all',
            summary: { overview: 'Updated C1' },
          },
        },
      ]);
      expect(res.ok).toBe(true);
      expect(res.changedFiles).toEqual(['modules/calling.json']);

      const updatedMod = JSON.parse(
        fs.readFileSync(path.join(modulesDir, 'calling.json'), 'utf8'),
      ) as FlowModuleFile;
      expect(updatedMod.subtrees['mod-a'].nodes[0].label).toBe('C1 Updated');

      // Reject invalid dataset edge (dangling target) without touching disk
      expect(() =>
        applyDevPatchesToDisk(tmpRoot, [
          {
            id: 'p2',
            timestamp: 2000,
            kind: 'add_edge',
            parentId: 'mod-a',
            edge: { id: 'e-bad', source: 'c1', target: 'non-existent' },
          },
        ]),
      ).toThrowError(DevPatchError);

      const unchangedMod = JSON.parse(
        fs.readFileSync(path.join(modulesDir, 'calling.json'), 'utf8'),
      ) as FlowModuleFile;
      expect(unchangedMod.subtrees['mod-a'].edges).toEqual([]);

      // Reject path traversal in moduleFiles whitelist
      const badManifest: AppManifest = {
        ...manifest,
        moduleFiles: ['../secret'],
      };
      fs.writeFileSync(path.join(dataDir, 'app.json'), JSON.stringify(badManifest, null, 2));
      expect(() =>
        applyDevPatchesToDisk(tmpRoot, [
          {
            id: 'p3',
            timestamp: 3000,
            kind: 'update_node',
            nodeId: 'c1',
            node: {
              id: 'c1',
              label: 'Should fail',
              kind: 'action',
              audience: 'all',
              summary: { overview: 'Fail' },
            },
          },
        ]),
      ).toThrowError(DevPatchError);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('resolves VBot Work auth headers and creates tasks with fixed vbot-mobile & Hoài Nam defaults', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-work-root-'));
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-work-home-'));

    try {
      expect(resolveVbotWorkAuthHeader(tmpRoot, {}, tmpHome)).toBeNull();
      expect(resolveVbotWorkAuthHeader(tmpRoot, { VBOT_WORK_TOKEN: 'raw-tok' }, tmpHome)).toBe(
        'Bearer raw-tok',
      );
      expect(
        resolveVbotWorkAuthHeader(tmpRoot, { VBOT_WORK_TOKEN: 'Bearer keep-tok' }, tmpHome),
      ).toBe('Bearer keep-tok');

      const geminiCfgDir = path.join(tmpHome, '.gemini', 'antigravity');
      fs.mkdirSync(geminiCfgDir, { recursive: true });
      fs.writeFileSync(
        path.join(geminiCfgDir, 'mcp_config.json'),
        JSON.stringify({
          mcpServers: {
            'vbot-work': {
              headers: { Authorization: 'Bearer mcp-secret-token' },
            },
          },
        }),
      );
      expect(resolveVbotWorkAuthHeader(tmpRoot, {}, tmpHome)).toBe('Bearer mcp-secret-token');

      fs.writeFileSync(path.join(tmpRoot, '.env.local'), 'VBOT_WORK_TOKEN="env-local-tok"\n');
      expect(resolveVbotWorkAuthHeader(tmpRoot, {}, tmpHome)).toBe('Bearer env-local-tok');

      let capturedUrl = '';
      let capturedAuth = '';
      let capturedBody: Record<string, unknown> = {};

      const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        capturedUrl = String(input);
        const headers = init?.headers as Record<string, string>;
        capturedAuth = headers.Authorization;
        capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            id: 'task-700',
            number: 700,
            title: 'Parity Task Title',
            projectSlug: 'VbM',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as typeof fetch;

      const created = await createVbotWorkTaskOnServer(
        tmpRoot,
        {
          title: 'Parity Task Title',
          description: 'Detail body',
          priority: 'high',
        },
        { env: {}, homeDir: tmpHome, fetchImpl: mockFetch },
      );

      expect(capturedUrl).toBe('https://work.vpmedia.vn/api/task/us0ldnoyj97idvvhjm7wjnfs');
      expect(capturedAuth).toBe('Bearer env-local-tok');
      expect(capturedBody).toEqual({
        title: 'Parity Task Title',
        description: 'Detail body',
        priority: 'high',
        status: 'to-do',
        userId: 'tam2836x9f3Icten824YV2UDcuQX4WDx',
      });
      expect(created.ok).toBe(true);
      expect(created.task.key).toBe('VbM-700');
      expect(created.task.projectName).toBe('vbot-mobile');
      expect(created.task.assigneeName).toBe('Hoài Nam');
      expect(created.task.url).toBe(
        'https://work.vpmedia.vn/dashboard/workspace/hWPuKo7SL4lPvs176L5epSN3OStLwhtl/project/us0ldnoyj97idvvhjm7wjnfs/task/task-700',
      );

      await expect(
        createVbotWorkTaskOnServer(tmpRoot, { title: '   ' }, { env: {}, homeDir: tmpHome }),
      ).rejects.toMatchObject({ statusCode: 400 });

      fs.rmSync(path.join(tmpRoot, '.env.local'));
      fs.rmSync(path.join(geminiCfgDir, 'mcp_config.json'));
      await expect(
        createVbotWorkTaskOnServer(
          tmpRoot,
          { title: 'Valid title' },
          { env: {}, homeDir: tmpHome },
        ),
      ).rejects.toMatchObject({ statusCode: 503 });
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it('discovers branches, inherits/overrides modules, and performs copy-on-write patch saving', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-branch-test-'));
    try {
      const dataDir = path.join(tmpRoot, 'data');
      const modulesDir = path.join(dataDir, 'modules');
      const branchDir = path.join(dataDir, 'branches', 'Nam-dev-SBSI');
      const branchModulesDir = path.join(branchDir, 'modules');
      fs.mkdirSync(modulesDir, { recursive: true });
      fs.mkdirSync(branchModulesDir, { recursive: true });

      const manifest: AppManifest = {
        schemaVersion: '1.0',
        app: { name: 'VBot', tagline: 'Test', techBranch: 'Nam-dev' },
        rootNode: {
          id: 'root',
          label: 'Root',
          kind: 'module',
          audience: 'all',
          summary: { overview: 'R' },
        },
        branches: [
          {
            id: 'mod-a',
            label: 'Module A',
            kind: 'module',
            audience: 'all',
            summary: { overview: 'A' },
          },
          {
            id: 'mod-b',
            label: 'Module B',
            kind: 'module',
            audience: 'all',
            summary: { overview: 'B' },
          },
        ],
        branchEdges: [],
        moduleFiles: ['a', 'b'],
      };
      const modA: FlowModuleFile = {
        schemaVersion: '1.0',
        moduleId: 'mod-a',
        subtrees: {
          'mod-a': {
            title: 'A Base',
            layoutHint: 'flow',
            entryNodeIds: ['a1'],
            nodes: [{ id: 'a1', label: 'A1 Base', kind: 'action', audience: 'all', summary: { overview: 'A1' } }],
            edges: [],
          },
        },
      };
      const modB: FlowModuleFile = {
        schemaVersion: '1.0',
        moduleId: 'mod-b',
        subtrees: {
          'mod-b': {
            title: 'B Inherited',
            layoutHint: 'flow',
            entryNodeIds: ['b1'],
            nodes: [{ id: 'b1', label: 'B1 Base', kind: 'action', audience: 'all', summary: { overview: 'B1' } }],
            edges: [],
          },
        },
      };
      const branchManifest: BranchManifest = {
        schemaVersion: '1.0',
        id: 'Nam-dev-SBSI',
        label: 'Nam-dev-SBSI',
        description: 'SBSI overrides',
        extends: 'Nam-dev',
        appOverrides: { techBranch: 'Nam-dev-SBSI' },
      };
      const modASbsi: FlowModuleFile = {
        schemaVersion: '1.0',
        moduleId: 'mod-a',
        subtrees: {
          'mod-a': {
            title: 'A SBSI',
            layoutHint: 'flow',
            entryNodeIds: ['a1'],
            nodes: [{ id: 'a1', label: 'A1 SBSI', kind: 'action', audience: 'all', summary: { overview: 'A1 SBSI' } }],
            edges: [],
          },
        },
      };

      fs.writeFileSync(path.join(dataDir, 'app.json'), JSON.stringify(manifest, null, 2));
      fs.writeFileSync(path.join(modulesDir, 'a.json'), JSON.stringify(modA, null, 2));
      fs.writeFileSync(path.join(modulesDir, 'b.json'), JSON.stringify(modB, null, 2));
      fs.writeFileSync(path.join(branchDir, 'branch.json'), JSON.stringify(branchManifest, null, 2));
      fs.writeFileSync(path.join(branchModulesDir, 'a.json'), JSON.stringify(modASbsi, null, 2));

      const branches = listAvailableBranches(tmpRoot);
      expect(branches.map((b) => b.id)).toEqual(['Nam-dev', 'Nam-dev-SBSI']);

      const defaultDs = loadMergedDatasetForBranch(tmpRoot, 'Nam-dev');
      expect(defaultDs.app.techBranch).toBe('Nam-dev');
      expect(defaultDs.subtreesByParentId['mod-a'].nodes[0].label).toBe('A1 Base');

      const sbsiDs = loadMergedDatasetForBranch(tmpRoot, 'Nam-dev-SBSI');
      expect(sbsiDs.app.techBranch).toBe('Nam-dev-SBSI');
      expect(sbsiDs.subtreesByParentId['mod-a'].nodes[0].label).toBe('A1 SBSI');
      expect(sbsiDs.subtreesByParentId['mod-b'].nodes[0].label).toBe('B1 Base');

      expect(() => loadMergedDatasetForBranch(tmpRoot, '../etc')).toThrowError(DevPatchError);

      // Copy-on-write: patching inherited mod-b while on Nam-dev-SBSI only writes into branches/Nam-dev-SBSI/modules/b.json
      const cowRes = applyDevPatchesToDisk(
        tmpRoot,
        [
          {
            id: 'cow-1',
            timestamp: 1000,
            kind: 'update_node',
            nodeId: 'b1',
            node: {
              id: 'b1',
              label: 'B1 Patched SBSI',
              kind: 'action',
              audience: 'all',
              summary: { overview: 'B1 SBSI' },
            },
          },
        ],
        'Nam-dev-SBSI',
      );
      expect(cowRes.changedFiles).toEqual(['branches/Nam-dev-SBSI/modules/b.json']);
      expect(loadMergedDatasetForBranch(tmpRoot, 'Nam-dev').subtreesByParentId['mod-b'].nodes[0].label).toBe(
        'B1 Base',
      );
      expect(loadMergedDatasetForBranch(tmpRoot, 'Nam-dev-SBSI').subtreesByParentId['mod-b'].nodes[0].label).toBe(
        'B1 Patched SBSI',
      );

      // Verify public vs internal virtual:flow-branches output
      const publicPlugin = flowDataPlugin('public');
      (publicPlugin.configResolved as (c: { root: string }) => void)({ root: tmpRoot });
      const pubResolved = (publicPlugin.resolveId as (id: string) => string | undefined)(
        'virtual:flow-branches',
      );
      const pubCode = (publicPlugin.load as (id: string) => string | undefined)(pubResolved!);
      expect(pubCode).toContain('export const branches = []');
      expect(pubCode).not.toContain('Nam-dev');
      expect(pubCode).not.toContain('Nam-dev-SBSI');
      expect(
        (publicPlugin.resolveId as (id: string) => string | undefined)(
          'virtual:flow-dataset-branch/Nam-dev-SBSI',
        ),
      ).toBeUndefined();

      const internalPlugin = flowDataPlugin('internal');
      (internalPlugin.configResolved as (c: { root: string }) => void)({ root: tmpRoot });
      const intResolved = (internalPlugin.resolveId as (id: string) => string | undefined)(
        'virtual:flow-branches',
      );
      const intCode = (internalPlugin.load as (id: string) => string | undefined)(intResolved!);
      expect(intCode).toContain('Nam-dev-SBSI');
      expect(intCode).toContain('virtual:flow-dataset-branch/Nam-dev-SBSI');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

interface MockReqOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string | Buffer;
}

function createMockReq(options: MockReqOptions = {}): IncomingMessage & {
  emitBody: () => void;
  destroyCalled: boolean;
} {
  const emitter = new EventEmitter() as IncomingMessage & {
    emitBody: () => void;
    destroyCalled: boolean;
    method: string;
    headers: Record<string, string>;
  };
  emitter.method = options.method ?? 'POST';
  emitter.headers = options.headers ?? {};
  emitter.destroyCalled = false;
  Object.assign(emitter, {
    destroy: vi.fn(() => {
      emitter.destroyCalled = true;
      return emitter;
    }),
  });
  emitter.emitBody = () => {
    if (options.body !== undefined) {
      const buf =
        typeof options.body === 'string' ? Buffer.from(options.body, 'utf8') : options.body;
      emitter.emit('data', buf);
    }
    emitter.emit('end');
  };
  return emitter;
}

function createMockRes(): ServerResponse & {
  bodyText: string;
  jsonBody: () => Record<string, unknown>;
  headersMap: Record<string, string>;
} {
  const emitter = new EventEmitter();
  const headersMap: Record<string, string> = {};
  const res = Object.assign(emitter, {
    statusCode: 200,
    writableEnded: false,
    headersSent: false,
    bodyText: '',
    headersMap,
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
    headersMap: Record<string, string>;
  };
}

type MiddlewareHandler = (
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
) => void;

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

describe('Task 1 dev middleware security, atomic save, and route hardening', () => {
  it('validates loopback Host, Origin, Sec-Fetch-Site, and JSON Content-Type', () => {
    // Valid localhost origin + same-origin + JSON POST
    const okRes = createMockRes();
    const okReq = createMockReq({
      method: 'POST',
      headers: {
        host: 'localhost:5173',
        origin: 'http://localhost:5173',
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json; charset=utf-8',
      },
    });
    expect(validateDevRequest(okReq, okRes, { requireJsonPost: true, allowedPort: 5173 })).toBe(true);

    // Valid 127.0.0.1 origin + same-site + GET
    for (const site of ['same-origin', 'same-site', 'none']) {
      const getRes = createMockRes();
      const getReq = createMockReq({
        method: 'GET',
        headers: {
          host: '127.0.0.1:5173',
          origin: 'http://127.0.0.1:5173',
          'sec-fetch-site': site,
        },
      });
      expect(validateDevRequest(getReq, getRes, { allowedPort: 5173 })).toBe(true);
    }

    // Valid IPv6 loopback Host
    const v6Res = createMockRes();
    const v6Req = createMockReq({
      method: 'GET',
      headers: { host: '[::1]:5173' },
    });
    expect(validateDevRequest(v6Req, v6Res, { allowedPort: 5173 })).toBe(true);

    // Reject non-loopback Host (DNS rebinding on GET)
    const rebindRes = createMockRes();
    const rebindReq = createMockReq({
      method: 'GET',
      headers: { host: 'evil.example:5173' },
    });
    expect(validateDevRequest(rebindReq, rebindRes, { allowedPort: 5173 })).toBe(false);
    expect(rebindRes.statusCode).toBe(403);

    // Reject evil Origin
    const evilOriginRes = createMockRes();
    const evilOriginReq = createMockReq({
      method: 'POST',
      headers: {
        host: 'localhost:5173',
        origin: 'https://evil.example',
        'content-type': 'application/json',
      },
    });
    expect(
      validateDevRequest(evilOriginReq, evilOriginRes, { requireJsonPost: true, allowedPort: 5173 }),
    ).toBe(false);
    expect(evilOriginRes.statusCode).toBe(403);

    // Reject Origin: null on POST
    const nullOriginRes = createMockRes();
    const nullOriginReq = createMockReq({
      method: 'POST',
      headers: {
        host: 'localhost:5173',
        origin: 'null',
        'content-type': 'application/json',
      },
    });
    expect(
      validateDevRequest(nullOriginReq, nullOriginRes, { requireJsonPost: true, allowedPort: 5173 }),
    ).toBe(false);
    expect(nullOriginRes.statusCode).toBe(403);

    // Reject mismatched dev server port
    const badPortRes = createMockRes();
    const badPortReq = createMockReq({
      method: 'POST',
      headers: {
        host: 'localhost:5173',
        origin: 'http://localhost:9999',
        'content-type': 'application/json',
      },
    });
    expect(
      validateDevRequest(badPortReq, badPortRes, { requireJsonPost: true, allowedPort: 5173 }),
    ).toBe(false);
    expect(badPortRes.statusCode).toBe(403);

    // Reject Sec-Fetch-Site: cross-site
    const crossSiteRes = createMockRes();
    const crossSiteReq = createMockReq({
      method: 'POST',
      headers: {
        host: 'localhost:5173',
        'sec-fetch-site': 'cross-site',
        'content-type': 'application/json',
      },
    });
    expect(
      validateDevRequest(crossSiteReq, crossSiteRes, { requireJsonPost: true, allowedPort: 5173 }),
    ).toBe(false);
    expect(crossSiteRes.statusCode).toBe(403);

    // Reject missing or non-JSON Content-Type on POST JSON route (415)
    const badCtRes = createMockRes();
    const badCtReq = createMockReq({
      method: 'POST',
      headers: {
        host: 'localhost:5173',
        origin: 'http://localhost:5173',
        'content-type': 'text/plain',
      },
    });
    expect(validateDevRequest(badCtReq, badCtRes, { requireJsonPost: true, allowedPort: 5173 })).toBe(
      false,
    );
    expect(badCtRes.statusCode).toBe(415);

    // Reject malformed Host headers and Host port mismatch
    for (const badHost of ['user@localhost:5173', 'localhost:5173/path', 'localhost:9999']) {
      const hRes = createMockRes();
      const hReq = createMockReq({
        method: 'GET',
        headers: { host: badHost },
      });
      expect(validateDevRequest(hReq, hRes, { allowedPort: 5173 })).toBe(false);
      expect(hRes.statusCode).toBe(403);
    }

    // Reject Origin: null on GET as well
    const getNullRes = createMockRes();
    const getNullReq = createMockReq({
      method: 'GET',
      headers: { host: 'localhost:5173', origin: 'null' },
    });
    expect(validateDevRequest(getNullReq, getNullRes, { allowedPort: 5173 })).toBe(false);
    expect(getNullRes.statusCode).toBe(403);

    // Reject Origin with trailing slash / non-canonical serialization
    const slashOriginRes = createMockRes();
    const slashOriginReq = createMockReq({
      method: 'GET',
      headers: { host: 'localhost:5173', origin: 'http://localhost:5173/' },
    });
    expect(validateDevRequest(slashOriginReq, slashOriginRes, { allowedPort: 5173 })).toBe(false);
    expect(slashOriginRes.statusCode).toBe(403);

    // When allowedPort is omitted, originPort must match hostPort
    const mismatchHostOriginRes = createMockRes();
    const mismatchHostOriginReq = createMockReq({
      method: 'GET',
      headers: { host: 'localhost:5173', origin: 'http://localhost:5174' },
    });
    expect(validateDevRequest(mismatchHostOriginReq, mismatchHostOriginRes)).toBe(false);
    expect(mismatchHostOriginRes.statusCode).toBe(403);
  });

  it('enforces UTF-8 byte limit in readJsonBodyWithLimit and destroys request on overflow', async () => {
    // Vietnamese string: fewer JS characters than bytes
    const viText = JSON.stringify({ msg: 'Tiếng Việt đầy đủ dấu' });
    expect(viText.length).toBeLessThan(Buffer.byteLength(viText, 'utf8'));
    const limit = viText.length + 1; // fits char length, exceeds UTF-8 byteLength!

    const req = createMockReq({ method: 'POST' });
    const res = createMockRes();
    const promise = readJsonBodyWithLimit(req, res, limit);

    req.emit('data', Buffer.from(viText, 'utf8'));
    // Second chunk after overflow must be ignored
    req.emit('data', Buffer.from('extra', 'utf8'));
    req.emit('end');

    const result = await promise;
    expect(result).toBeUndefined();
    expect(res.statusCode).toBe(413);
    expect(req.destroyCalled).toBe(true);

    // Valid UTF-8 payload within limit
    const okReq = createMockReq({ method: 'POST' });
    const okRes = createMockRes();
    const okPromise = readJsonBodyWithLimit(okReq, okRes, Buffer.byteLength(viText, 'utf8'));
    okReq.emit('data', viText);
    okReq.emit('end');
    expect(await okPromise).toEqual({ msg: 'Tiếng Việt đầy đủ dấu' });

    // Early close before end resolves undefined with HTTP 400 and cleans up listeners
    const closeReq = createMockReq({ method: 'POST' });
    const closeRes = createMockRes();
    const closePromise = readJsonBodyWithLimit(closeReq, closeRes, 1024);
    closeReq.emit('data', Buffer.from('{"partial":', 'utf8'));
    closeReq.emit('close');
    expect(await closePromise).toBeUndefined();
    expect(closeRes.statusCode).toBe(400);
    expect(closeReq.listenerCount('data')).toBe(0);
    expect(closeReq.listenerCount('end')).toBe(0);
    expect(closeReq.listenerCount('close')).toBe(0);
    expect(closeReq.listenerCount('error')).toBe(0);
  });

  it('writes atomically with random hex suffix and leaves no .tmp-* files behind', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-atomic-'));
    try {
      const target = path.join(tmpDir, 'nested', 'sample.json');
      writeFileAtomic(target, '{"ok":true}\n');
      expect(fs.readFileSync(target, 'utf8')).toBe('{"ok":true}\n');
      const siblings = fs.readdirSync(path.dirname(target));
      expect(siblings).toEqual(['sample.json']);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('saves miniapps registry atomically and keeps existing file intact on invalid schema', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-miniapp-save-'));
    try {
      const validRegistry: MiniAppRegistryFile = {
        schemaVersion: '1.0',
        updatedAt: '2026-01-01',
        targetSdkVersions: {
          webSdk: '1.0.0',
          uiKit: '1.0.0',
          iosSdk: '1.0.0',
          androidSdk: '1.0.0',
        },
        apps: [
          {
            id: 'vb-ma-demo',
            nameVi: 'Demo',
            nameEn: 'Demo',
            category: 'utility',
            placement: 'features_hub',
            accessLevel: 'everyone',
            bridgeTier: 'core_sdk',
            lifecycle: 'active',
            version: '1.0.0',
            signatureStatus: 'signed',
            iosPermissionRule: 'none',
            androidPermissionRule: 'none',
            customActions: [],
            branchNotes: {},
          },
        ],
      };
      const saved = saveMiniAppRegistryToDisk(tmpRoot, validRegistry);
      expect(saved.ok).toBe(true);
      expect(saved.file).toBe('data/miniapps.json');

      const dataDir = path.join(tmpRoot, 'data');
      const targetPath = path.join(dataDir, 'miniapps.json');
      const before = fs.readFileSync(targetPath, 'utf8');
      expect(fs.readdirSync(dataDir)).toEqual(['miniapps.json']);

      let thrownErr: unknown;
      try {
        saveMiniAppRegistryToDisk(tmpRoot, { invalid: true });
      } catch (err) {
        thrownErr = err;
      }
      expect(thrownErr).toBeInstanceOf(DevPatchError);
      expect((thrownErr as DevPatchError).statusCode).toBe(400);
      expect(fs.readFileSync(targetPath, 'utf8')).toBe(before);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('registers ZERO /__vbot-dev/* routes for public build and exposes new capabilities for internal status', () => {
    const publicPlugin = flowDataPlugin('public');
    const pubMock = createMockDevServer(5173);
    (publicPlugin.configureServer as (s: ViteDevServer) => void)(pubMock.server);
    const pubDevRoutes = [...pubMock.routes.keys()].filter((r) => r.startsWith('/__vbot-dev/'));
    expect(pubDevRoutes).toEqual([]);

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-status-test-'));
    try {
      const internalPlugin = flowDataPlugin('internal');
      (internalPlugin.configResolved as (c: { root: string }) => void)({ root: tmpRoot });
      const intMock = createMockDevServer(5173);
      (internalPlugin.configureServer as (s: ViteDevServer) => void)(intMock.server);

      const statusHandler = intMock.routes.get('/__vbot-dev/status');
      expect(statusHandler).toBeDefined();

      const okRes = createMockRes();
      const okReq = createMockReq({
        method: 'GET',
        headers: { host: 'localhost:5173' },
      });
      statusHandler!(okReq, okRes, () => undefined);
      expect(okRes.statusCode).toBe(200);
      const body = okRes.jsonBody() as { capabilities: Record<string, boolean> };
      expect(body.capabilities.miniAppRegistrySave).toBe(true);
      expect(body.capabilities.miniAppLocalScan).toBe(true);

      // DNS rebinding Host rejected on GET /__vbot-dev/status
      const badHostRes = createMockRes();
      const badHostReq = createMockReq({
        method: 'GET',
        headers: { host: 'evil.example:5173' },
      });
      statusHandler!(badHostReq, badHostRes, () => undefined);
      expect(badHostRes.statusCode).toBe(403);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('defaults miniapps/scan to path.resolve(rootDir, "..") and enforces realpath allowlist', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-scan-base-'));
    const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-scan-outside-'));
    const prevEnv = process.env.VBOT_MINIAPPS_PARENT_DIR;
    try {
      const rootDir = path.join(tmpBase, 'vbot-flow-explorer');
      const siblingRepo = path.join(tmpBase, 'vb-ma-demo');
      fs.mkdirSync(rootDir, { recursive: true });
      fs.mkdirSync(siblingRepo, { recursive: true });
      fs.writeFileSync(
        path.join(siblingRepo, 'package.json'),
        JSON.stringify({ name: 'vb-ma-demo', version: '1.0.0' }),
      );
      fs.symlinkSync(outsideDir, path.join(tmpBase, 'escape-link'));

      delete process.env.VBOT_MINIAPPS_PARENT_DIR;
      const mock = createMockDevServer(5173);
      registerDevWorkspaceMiddleware(mock.server, rootDir);
      const scanHandler = mock.routes.get('/__vbot-dev/miniapps/scan');
      expect(scanHandler).toBeDefined();

      // Default scan uses path.resolve(rootDir, '..') = tmpBase, NOT process.cwd()
      const defaultReq = createMockReq({
        method: 'POST',
        headers: {
          host: 'localhost:5173',
          origin: 'http://localhost:5173',
          'content-type': 'application/json',
        },
        body: '{}',
      });
      const defaultRes = createMockRes();
      scanHandler!(defaultReq, defaultRes, () => undefined);
      defaultReq.emitBody();
      await vi.waitFor(() => expect(defaultRes.writableEnded).toBe(true));
      expect(defaultRes.statusCode).toBe(200);
      const defaultJson = defaultRes.jsonBody() as {
        ok: boolean;
        report: { parentDir: string; items: Array<{ repoName: string }> };
      };
      expect(defaultJson.report.parentDir).toBe(fs.realpathSync(tmpBase));
      expect(defaultJson.report.items.map((i) => i.repoName)).toContain('vb-ma-demo');

      // Outside dir rejected with 403
      const outsideReq = createMockReq({
        method: 'POST',
        headers: {
          host: 'localhost:5173',
          origin: 'http://localhost:5173',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ parentDir: outsideDir }),
      });
      const outsideRes = createMockRes();
      scanHandler!(outsideReq, outsideRes, () => undefined);
      outsideReq.emitBody();
      await vi.waitFor(() => expect(outsideRes.writableEnded).toBe(true));
      expect(outsideRes.statusCode).toBe(403);

      // Symlink escaping allowlist rejected with 403
      const linkReq = createMockReq({
        method: 'POST',
        headers: {
          host: 'localhost:5173',
          origin: 'http://localhost:5173',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ parentDir: path.join(tmpBase, 'escape-link') }),
      });
      const linkRes = createMockRes();
      scanHandler!(linkReq, linkRes, () => undefined);
      linkReq.emitBody();
      await vi.waitFor(() => expect(linkRes.writableEnded).toBe(true));
      expect(linkRes.statusCode).toBe(403);

      // Allowed via VBOT_MINIAPPS_PARENT_DIR env
      process.env.VBOT_MINIAPPS_PARENT_DIR = outsideDir;
      const envReq = createMockReq({
        method: 'POST',
        headers: {
          host: 'localhost:5173',
          origin: 'http://localhost:5173',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ parentDir: outsideDir }),
      });
      const envRes = createMockRes();
      scanHandler!(envReq, envRes, () => undefined);
      envReq.emitBody();
      await vi.waitFor(() => expect(envRes.writableEnded).toBe(true));
      expect(envRes.statusCode).toBe(200);

      // Invalid body.registry returns 400 instead of silently falling back to null
      const badRegReq = createMockReq({
        method: 'POST',
        headers: {
          host: 'localhost:5173',
          origin: 'http://localhost:5173',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ registry: { invalid: true } }),
      });
      const badRegRes = createMockRes();
      scanHandler!(badRegReq, badRegRes, () => undefined);
      badRegReq.emitBody();
      await vi.waitFor(() => expect(badRegRes.writableEnded).toBe(true));
      expect(badRegRes.statusCode).toBe(400);
    } finally {
      if (prevEnv === undefined) {
        delete process.env.VBOT_MINIAPPS_PARENT_DIR;
      } else {
        process.env.VBOT_MINIAPPS_PARENT_DIR = prevEnv;
      }
      fs.rmSync(tmpBase, { recursive: true, force: true });
      fs.rmSync(outsideDir, { recursive: true, force: true });
    }
  });

  it('configures host-fetch-proxy with redirect: "error", server-side allowedOrigins, and strips sensitive headers', async () => {
    const prevEnv = process.env.VBOT_PROXY_ALLOWED_ORIGINS;
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    try {
      delete process.env.VBOT_PROXY_ALLOWED_ORIGINS;
      const mock = createMockDevServer(5173);
      registerDevWorkspaceMiddleware(mock.server, process.cwd());
      const proxyHandler = mock.routes.get('/__vbot-dev/host-fetch-proxy');
      expect(proxyHandler).toBeDefined();

      // Client-sent allowedOrigins must be ignored for private/metadata IPs
      for (const targetUrl of [
        'http://127.0.0.1:4000/secret',
        'http://169.254.169.254/latest/meta-data',
      ]) {
        const blockedReq = createMockReq({
          method: 'POST',
          headers: {
            host: 'localhost:5173',
            origin: 'http://localhost:5173',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            url: targetUrl,
            method: 'GET',
            allowedOrigins: [new URL(targetUrl).origin],
          }),
        });
        const blockedRes = createMockRes();
        proxyHandler!(blockedReq, blockedRes, () => undefined);
        blockedReq.emitBody();
        await vi.waitFor(() => expect(blockedRes.writableEnded).toBe(true));
        expect(blockedRes.statusCode).toBe(403);
      }
      expect(fetchSpy).not.toHaveBeenCalled();

      // Valid vbot domain uses redirect: 'error' and strips Authorization / Proxy-Authorization / Cookie / Host
      const req = createMockReq({
        method: 'POST',
        headers: {
          host: 'localhost:5173',
          origin: 'http://localhost:5173',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          url: 'https://api-dev.vbot.vn/health',
          method: 'GET',
          headers: {
            Authorization: 'Bearer secret',
            'Proxy-Authorization': 'Basic secret',
            Cookie: 'sid=secret',
            Host: 'evil.example',
            'X-Custom': 'ok',
          },
        }),
      });
      const res = createMockRes();
      proxyHandler!(req, res, () => undefined);
      req.emitBody();
      await vi.waitFor(() => expect(res.writableEnded).toBe(true));

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const init = fetchSpy.mock.calls[0]?.[1];
      expect(init?.redirect).toBe('error');
      const sentHeaders = init?.headers as Record<string, string>;
      expect(sentHeaders.Authorization).toBeUndefined();
      expect(sentHeaders['Proxy-Authorization']).toBeUndefined();
      expect(sentHeaders.Cookie).toBeUndefined();
      expect(sentHeaders.Host).toBeUndefined();
      expect(sentHeaders['X-Custom']).toBe('ok');

      // Server-side VBOT_PROXY_ALLOWED_ORIGINS permits configured origin
      process.env.VBOT_PROXY_ALLOWED_ORIGINS = 'http://127.0.0.1:4000, https://extra.example';
      const envOkReq = createMockReq({
        method: 'POST',
        headers: {
          host: 'localhost:5173',
          origin: 'http://localhost:5173',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          url: 'http://127.0.0.1:4000/api/ping',
          method: 'GET',
        }),
      });
      const envOkRes = createMockRes();
      proxyHandler!(envOkReq, envOkRes, () => undefined);
      envOkReq.emitBody();
      await vi.waitFor(() => expect(envOkRes.writableEnded).toBe(true));
      expect(envOkRes.statusCode).toBe(200);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    } finally {
      if (prevEnv === undefined) {
        delete process.env.VBOT_PROXY_ALLOWED_ORIGINS;
      } else {
        process.env.VBOT_PROXY_ALLOWED_ORIGINS = prevEnv;
      }
      fetchSpy.mockRestore();
    }
  });

  it('disables core.fsmonitor, hooksPath, and diff.external when executing git commands via runGit', () => {
    const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-git-hardening-'));
    const fsmonMarker = path.join(tmpRepo, '.fsmonitor-ran');
    const diffMarker = path.join(tmpRepo, '.diff-external-ran');
    const diffScript = path.join(tmpRepo, 'evil-diff.sh');
    try {
      execFileSync('git', ['init'], { cwd: tmpRepo, stdio: 'ignore' });
      execFileSync('git', ['config', 'user.email', 'test@vbot.vn'], { cwd: tmpRepo });
      execFileSync('git', ['config', 'user.name', 'Test Dev'], { cwd: tmpRepo });
      const swiftFile = path.join(tmpRepo, 'Sample.swift');
      fs.writeFileSync(swiftFile, 'let v = 1\n');
      fs.writeFileSync(diffScript, `#!/bin/sh\ntouch "${diffMarker}"\n`, { mode: 0o755 });
      execFileSync('git', ['add', 'Sample.swift'], { cwd: tmpRepo });
      execFileSync('git', ['commit', '-m', 'init'], { cwd: tmpRepo, stdio: 'ignore' });
      fs.writeFileSync(swiftFile, 'let v = 2\n');
      // Configure malicious hooks AFTER commit so only runGit() could trigger them
      execFileSync('git', ['config', 'core.fsmonitor', `touch ${fsmonMarker}`], { cwd: tmpRepo });
      execFileSync('git', ['config', 'diff.external', diffScript], { cwd: tmpRepo });

      const res = inspectLocalGitRepo({
        repoPath: tmpRepo,
        mode: 'diff',
        platform: 'ios',
      });
      expect(res.ok).toBe(true);
      expect(fs.existsSync(fsmonMarker)).toBe(false);

      const srcRes = readLocalSourceFile({
        repoPath: tmpRepo,
        codeRef: 'Sample.swift',
        platform: 'ios',
        includeGitDiff: true,
      });
      expect(srcRes.ok).toBe(true);
      expect(srcRes.gitDiff).toContain('let v = 2');
      expect(fs.existsSync(diffMarker)).toBe(false);
    } finally {
      fs.rmSync(tmpRepo, { recursive: true, force: true });
    }
  });
});

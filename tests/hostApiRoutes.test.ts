import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PUBLIC_LEAK_FORBIDDEN_TOKENS } from '../src/core/auditSyncEngine';
import { validateDevRequest } from '../plugins/dev/httpUtils';
import {
  readRepoFilesAtGitRef,
  readRepoFilesFromWorkingTree,
  scanHostApisFromLocalRepos,
} from '../plugins/dev/hostApiRoutes';
import {
  loadHostApiRegistryForBranch,
  saveHostApiRegistryToDisk,
} from '../plugins/dev/registryRoutes';
import type { HostApiRegistryFile } from '../src/data/hostApiSchema';

const tmpDirs: string[] = [];

function makeTmpDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

function initGitRepo(dir: string) {
  execFileSync('git', ['init', '-b', 'Nam-dev'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir });
}

function makeSampleRegistry(branchId = 'Nam-dev'): HostApiRegistryFile {
  return {
    schemaVersion: '1.0',
    branchId,
    scanMeta: {
      mode: 'git_ref',
      scannedAt: '2026-12-29T05:00:00.000Z',
      iosRef: 'Nam-dev',
      androidRef: 'Nam-dev',
    },
    entries: [
      {
        id: 'GET /api/Test/Ping',
        method: 'GET',
        path: '/api/Test/Ping',
        domain: 'system',
        flowNodeIds: [],
        ios: {
          detectedStatus: 'active',
          declarations: [
            {
              file: 'VBot/Service/API/Endpoints/APIService+Test.swift',
              line: 2,
              symbol: 'ping',
              serviceName: 'APIService+Test',
              isCommented: false,
            },
          ],
          callerCount: 1,
          callers: [{ file: 'VBot/App.swift', line: 1, snippet: 'APIService.ping()' }],
          commentedCallerCount: 0,
        },
      },
    ],
  };
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('hostApiRoutes & registry persistence', () => {
  it('reads UTF-8 Vietnamese Swift files via git_ref without changing working tree, skips symlinks and >1MB blobs', async () => {
    const iosRepo = makeTmpDir('vbot-ios-');
    initGitRepo(iosRepo);
    const epDir = path.join(iosRepo, 'VBot/Service/API/Endpoints');
    fs.mkdirSync(epDir, { recursive: true });
    fs.writeFileSync(
      path.join(epDir, 'APIService+Test.swift'),
      [
        '// Kiểm tra tiếng Việt đa byte: đăng nhập, xóa tài khoản',
        'static func ping() {',
        '  sendRequest(.get, path: "/api/Test/Ping", parameters: nil)',
        '}',
      ].join('\n'),
      'utf8',
    );
    fs.writeFileSync(path.join(iosRepo, 'VBot/App.swift'), 'APIService.ping()\n', 'utf8');
    fs.writeFileSync(path.join(iosRepo, 'VBot/Huge.swift'), 'a'.repeat(1024 * 1024 + 10), 'utf8');
    fs.symlinkSync('/etc/hosts', path.join(iosRepo, 'VBot/Symlink.swift'));
    execFileSync('git', ['add', '.'], { cwd: iosRepo });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: iosRepo });

    // Switch to another branch and edit working tree
    execFileSync('git', ['checkout', '-b', 'feature-other'], { cwd: iosRepo });
    fs.writeFileSync(path.join(epDir, 'APIService+Test.swift'), '// wiped\n', 'utf8');

    const res = await readRepoFilesAtGitRef(iosRepo, 'Nam-dev', 'VBot', new Set(['.swift']));
    expect(res.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(res.skippedFilesCount).toBeGreaterThanOrEqual(1);
    expect(res.files.some((f) => f.path.endsWith('Symlink.swift'))).toBe(false);
    expect(res.files.some((f) => f.path.endsWith('Huge.swift'))).toBe(false);
    const ep = res.files.find((f) => f.path.endsWith('APIService+Test.swift'));
    expect(ep?.content).toContain('đăng nhập, xóa tài khoản');
    expect(ep?.content).toContain('/api/Test/Ping');
    // Working tree branch unchanged
    const headBranch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      cwd: iosRepo,
      encoding: 'utf8',
    }).trim();
    expect(headBranch).toBe('feature-other');
  });

  it('scans working_tree safely, skips SKIP_WALK_DIRS, symlinks, non-source extensions, and binary files', () => {
    const androidRepo = makeTmpDir('vbot-android-');
    initGitRepo(androidRepo);
    const apiDir = path.join(androidRepo, 'app/src/main/java/com/vpmedia/vbot/domain/api');
    fs.mkdirSync(apiDir, { recursive: true });
    fs.mkdirSync(path.join(androidRepo, 'app/src/main/build'), { recursive: true });
    fs.writeFileSync(
      path.join(apiDir, 'TestApiService.kt'),
      '@GET("api/Test/Ping")\nfun ping(): Call<Unit>\n',
    );
    fs.writeFileSync(path.join(androidRepo, 'app/src/main/build/Ignored.kt'), 'fun x() {}');
    fs.writeFileSync(path.join(androidRepo, 'app/src/main/notes.txt'), 'ignored');
    fs.writeFileSync(
      path.join(androidRepo, 'app/src/main/Binary.kt'),
      Buffer.from([0x61, 0x62, 0x00, 0x63]),
    );
    const outside = path.join(androidRepo, 'secret.env');
    fs.writeFileSync(outside, 'SECRET=1');
    fs.symlinkSync(outside, path.join(androidRepo, 'app/src/main/Leak.kt'));

    const res = readRepoFilesFromWorkingTree(
      androidRepo,
      'app/src/main',
      new Set(['.kt', '.java']),
    );
    expect(res.files.map((f) => f.path)).toEqual([
      'app/src/main/java/com/vpmedia/vbot/domain/api/TestApiService.kt',
    ]);
  });

  it('rejects invalid gitRef in scanHostApisFromLocalRepos', async () => {
    const iosRepo = makeTmpDir('vbot-badref-');
    initGitRepo(iosRepo);
    await expect(
      scanHostApisFromLocalRepos({
        mode: 'git_ref',
        branchId: 'Nam-dev',
        iosRepoPath: iosRepo,
        iosRef: 'foo..bar',
      }),
    ).rejects.toThrow();
  });

  it('returns null when snapshot file is missing (no silent fallback) and validates save rules', () => {
    const root = makeTmpDir('vbot-explorer-');
    const dataDir = path.join(root, 'data');
    const branchDir = path.join(dataDir, 'branches/Nam-dev-SBSI');
    fs.mkdirSync(branchDir, { recursive: true });
    fs.writeFileSync(
      path.join(dataDir, 'app.json'),
      JSON.stringify({ app: { techBranch: 'Nam-dev' }, moduleFiles: [] }),
    );
    fs.writeFileSync(
      path.join(branchDir, 'branch.json'),
      JSON.stringify({
        schemaVersion: '1.0',
        id: 'Nam-dev-SBSI',
        label: 'SBSI',
        extends: 'Nam-dev',
      }),
    );

    expect(loadHostApiRegistryForBranch(root, 'Nam-dev')).toBeNull();
    expect(loadHostApiRegistryForBranch(root, 'Nam-dev-SBSI')).toBeNull();

    // Save default branch
    saveHostApiRegistryToDisk(root, makeSampleRegistry('Nam-dev'), 'Nam-dev');
    expect(loadHostApiRegistryForBranch(root, 'Nam-dev')?.branchId).toBe('Nam-dev');
    // Still null for SBSI — NO silent fallback!
    expect(loadHostApiRegistryForBranch(root, 'Nam-dev-SBSI')).toBeNull();

    // Reject mismatched branchId
    expect(() =>
      saveHostApiRegistryToDisk(root, makeSampleRegistry('Nam-dev'), 'Nam-dev-SBSI'),
    ).toThrow();

    // Reject unsafe branchId
    expect(() => saveHostApiRegistryToDisk(root, makeSampleRegistry('Nam-dev'), '..')).toThrow();
    expect(() =>
      saveHostApiRegistryToDisk(root, makeSampleRegistry('Nam-dev'), '.hidden'),
    ).toThrow();

    // Reject unsafe vbotWorkTaskUrl
    const badUrl = makeSampleRegistry('Nam-dev');
    badUrl.entries[0].triage = { cleanupStage: 'none', vbotWorkTaskUrl: 'vscode://file/tmp/a' };
    expect(() => saveHostApiRegistryToDisk(root, badUrl, 'Nam-dev')).toThrow();

    // Reject symlinked target file
    const outsideFile = path.join(root, 'outside.json');
    fs.writeFileSync(outsideFile, '{}');
    fs.symlinkSync(outsideFile, path.join(branchDir, 'host-apis.json'));
    expect(() =>
      saveHostApiRegistryToDisk(root, makeSampleRegistry('Nam-dev-SBSI'), 'Nam-dev-SBSI'),
    ).toThrow();
  });

  it('includes all Host API internal tokens in PUBLIC_LEAK_FORBIDDEN_TOKENS', () => {
    for (const token of [
      'HostApiLifecyclePanel',
      'virtual:host-api-registry',
      '__vbot-dev/host-apis',
      '__vbot-dev/host-apis/scan',
      '__vbot-dev/host-apis/save',
      'host-apis.json',
      'hostApiDraftStore',
      'useHostApiWorkspace',
      'buildHostApiCleanupTaskDraft',
      'hostApiRegistrySave',
      'hostApiScan',
      'vbot-flow:host-api-draft',
      'APIService+',
      'sendUploadRequestt',
      'CallAutomationApiService',
    ]) {
      expect(PUBLIC_LEAK_FORBIDDEN_TOKENS).toContain(token);
    }
  });

  it('enforces strictOrigin and failClosedPort in validateDevRequest', () => {
    const mkRes = () => {
      let status = 200;
      return {
        headersSent: false,
        writableEnded: false,
        setHeader: () => {},
        end: () => {},
        get statusCode() {
          return status;
        },
        set statusCode(v: number) {
          status = v;
        },
      };
    };

    const res1 = mkRes();
    const ok1 = validateDevRequest(
      {
        method: 'POST',
        headers: { host: 'localhost:5173', 'content-type': 'application/json' },
      } as never,
      res1 as never,
      { requireJsonPost: true, failClosedPort: true, strictOrigin: true },
    );
    expect(ok1).toBe(false);
    expect(res1.statusCode).toBe(403);

    const res2 = mkRes();
    const ok2 = validateDevRequest(
      {
        method: 'POST',
        headers: {
          host: 'localhost:5173',
          'sec-fetch-site': 'same-site',
          origin: 'http://localhost:9999',
          'content-type': 'application/json',
        },
      } as never,
      res2 as never,
      { requireJsonPost: true, allowedPort: 5173, strictOrigin: true },
    );
    expect(ok2).toBe(false);
    expect(res2.statusCode).toBe(403);
  });
});

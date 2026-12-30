import { describe, expect, it } from 'vitest';
import {
  buildHostApiId,
  canonicalizeHostApiPath,
  isSafeHostApiBranchId,
  isSafeHttpUrl,
  validateHostApiRegistry,
} from '../src/data/hostApiSchema';

function makeBaseRegistry() {
  return {
    schemaVersion: '1.0' as const,
    branchId: 'Nam-dev',
    scanMeta: {
      mode: 'git_ref' as const,
      scannedAt: '2026-12-29T05:00:00.000Z',
      iosRef: 'Nam-dev',
      iosCommit: 'ec029919abcdef12',
      androidRef: 'Nam-dev',
      androidCommit: '1234567890abcdef',
      iosFileCount: 120,
      androidFileCount: 240,
    },
    entries: [
      {
        id: 'POST /api/User/ChangeLanguage',
        method: 'POST' as const,
        path: '/api/User/ChangeLanguage',
        domain: 'auth' as const,
        flowNodeIds: ['acc-language-theme'],
        ios: {
          detectedStatus: 'active' as const,
          declarations: [
            {
              file: 'VBot/Service/API/Endpoints/APIService+Config.swift',
              line: 12,
              symbol: 'postChangeLanguage',
              serviceName: 'APIService+Config',
              isCommented: false,
            },
          ],
          callerCount: 1,
          callers: [
            {
              file: 'VBot/Controller/LanguageViewController.swift',
              line: 45,
              snippet: 'APIService.postChangeLanguage(UID: uid, language: lang)',
            },
          ],
          commentedCallerCount: 0,
        },
        android: {
          detectedStatus: 'active' as const,
          declarations: [
            {
              file: 'app/src/main/java/com/vpmedia/vbot/domain/api/AuthApiService.kt',
              line: 30,
              symbol: 'changeLanguage',
              serviceName: 'AuthApiService',
              isCommented: false,
            },
          ],
          callerCount: 1,
          callers: [
            {
              file: 'app/src/main/java/com/vpmedia/vbot/ui/account/LanguageActivity.kt',
              line: 60,
              snippet: 'API.service.changeLanguage(token, uid, lang)',
            },
          ],
          commentedCallerCount: 0,
        },
      },
      {
        id: 'GET /api/Shop/getAllConfigCall',
        method: 'GET' as const,
        path: '/api/Shop/getAllConfigCall',
        domain: 'shop' as const,
        flowNodeIds: [],
        ios: {
          detectedStatus: 'commented_out' as const,
          declarations: [
            {
              file: 'VBot/Service/API/Endpoints/APIService+Config.swift',
              line: 32,
              symbol: 'getAllConfigCall',
              serviceName: 'APIService+Config',
              isCommented: true,
            },
          ],
          callerCount: 0,
          callers: [],
          commentedCallerCount: 0,
        },
      },
      {
        id: 'GET /api/Legacy/KeepMe',
        method: 'GET' as const,
        path: '/api/Legacy/KeepMe',
        domain: 'system' as const,
        flowNodeIds: [],
        ios: {
          detectedStatus: 'unused' as const,
          declarations: [
            {
              file: 'VBot/Service/API/Endpoints/APIService+System.swift',
              line: 10,
              symbol: 'getLegacyKeepMe',
              serviceName: 'APIService+System',
              isCommented: false,
            },
          ],
          callerCount: 0,
          callers: [],
          commentedCallerCount: 1,
        },
        triage: {
          overrideStatus: 'keep_exception' as const,
          cleanupStage: 'none' as const,
          reason: 'Giữ lại cho tương thích ngược với client cũ',
          vbotWorkTaskUrl: 'https://work.vpmedia.vn/VPMEDIA/tasks/VbM-999',
          verifiedAt: '2026-12-29',
        },
      },
      {
        id: 'DELETE /api/Old/DeletedEndpoint',
        method: 'DELETE' as const,
        path: '/api/Old/DeletedEndpoint',
        domain: 'other' as const,
        flowNodeIds: [],
        triage: {
          overrideStatus: 'removed' as const,
          cleanupStage: 'done' as const,
          removedAt: '2026-12-29',
        },
      },
    ],
  };
}

describe('hostApiSchema', () => {
  it('accepts a valid registry spanning active, unused, commented_out, keep_exception, and removed entries', () => {
    const res = validateHostApiRegistry(makeBaseRegistry(), new Set(['acc-language-theme']));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.entries).toHaveLength(4);
      expect(res.warnings).toEqual([]);
    }
  });

  it('rejects duplicate entry ids ignoring case', () => {
    const reg = makeBaseRegistry();
    reg.entries.push({
      ...reg.entries[0],
      id: 'POST /api/user/changelanguage',
      path: '/api/user/changelanguage',
    });
    const res = validateHostApiRegistry(reg);
    expect(res.ok).toBe(false);
  });

  it('rejects unsafe declaration and caller file paths', () => {
    for (const badPath of [
      '../secret.swift',
      '/etc/passwd',
      'VBot/foo%2e%2e/bar.swift',
      'VBot/certs/prod.pem',
      'VBot/bad\nname.swift',
    ]) {
      const reg = makeBaseRegistry();
      reg.entries[0].ios!.declarations[0].file = badPath;
      expect(validateHostApiRegistry(reg).ok).toBe(false);

      const reg2 = makeBaseRegistry();
      reg2.entries[0].ios!.callers[0].file = badPath;
      expect(validateHostApiRegistry(reg2).ok).toBe(false);
    }
  });

  it('enforces strict http/https URLs in isSafeHttpUrl and triage.vbotWorkTaskUrl', () => {
    expect(isSafeHttpUrl('https://work.vpmedia.vn/VPMEDIA/tasks/VbM-123')).toBe(true);
    expect(isSafeHttpUrl('http://localhost:3000/task')).toBe(true);
    for (const bad of [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vscode://file/tmp/a.ts',
      'cursor://file/tmp/a.ts',
      'antigravity-ide://file/tmp/a.ts',
      'https://user:pass@work.vpmedia.vn/task',
      'https://work.vpmedia.vn/\nfoo',
      '',
    ]) {
      expect(isSafeHttpUrl(bad)).toBe(false);
      const reg = makeBaseRegistry();
      reg.entries[2].triage!.vbotWorkTaskUrl = bad;
      if (bad !== '') {
        expect(validateHostApiRegistry(reg).ok).toBe(false);
      }
    }
  });

  it('validates safe branch IDs', () => {
    expect(isSafeHostApiBranchId('Nam-dev')).toBe(true);
    expect(isSafeHostApiBranchId('Nam-dev-SBSI')).toBe(true);
    expect(isSafeHostApiBranchId('.')).toBe(false);
    expect(isSafeHostApiBranchId('..')).toBe(false);
    expect(isSafeHostApiBranchId('.hidden')).toBe(false);
    expect(isSafeHostApiBranchId('a..b')).toBe(false);
    expect(isSafeHostApiBranchId('a/b')).toBe(false);
  });

  it('rejects invalid dates, datetimes, SHAs, counts, caller bounds, empty declarations, and unknown keys', () => {
    const cases: Array<(reg: Record<string, unknown>) => void> = [
      (r) => {
        (r.scanMeta as Record<string, unknown>).scannedAt = 'not-a-date';
      },
      (r) => {
        (r.scanMeta as Record<string, unknown>).iosCommit = 'xyz123';
      },
      (r) => {
        (
          (r.entries as Array<Record<string, unknown>>)[2].triage as Record<string, unknown>
        ).verifiedAt = '29-12-2026';
      },
      (r) => {
        (
          (r.entries as Array<Record<string, unknown>>)[0].ios as Record<string, unknown>
        ).callerCount = -1;
      },
      (r) => {
        (
          (r.entries as Array<Record<string, unknown>>)[0].ios as Record<string, unknown>
        ).commentedCallerCount = -1;
      },
      (r) => {
        (
          (r.entries as Array<Record<string, unknown>>)[0].ios as Record<string, unknown>
        ).declarations = [];
      },
      (r) => {
        (
          ((r.entries as Array<Record<string, unknown>>)[0].ios as Record<string, unknown>)
            .declarations as Array<Record<string, unknown>>
        )[0].line = 0;
      },
      (r) => {
        const ios = (r.entries as Array<Record<string, unknown>>)[0].ios as Record<string, unknown>;
        ios.callerCount = 0;
        ios.callers = [{ file: 'VBot/A.swift', line: 1, snippet: 'call()' }];
      },
      (r) => {
        const ios = (r.entries as Array<Record<string, unknown>>)[0].ios as Record<string, unknown>;
        ios.callerCount = 21;
        ios.callers = Array.from({ length: 21 }, (_, idx) => ({
          file: 'VBot/A.swift',
          line: idx + 1,
          snippet: 'call()',
        }));
      },
      (r) => {
        r.extraUnknownKey = true;
      },
      (r) => {
        r.branchId = '..';
      },
    ];

    for (const mutate of cases) {
      const reg = structuredClone(makeBaseRegistry()) as unknown as Record<string, unknown>;
      mutate(reg);
      expect(validateHostApiRegistry(reg).ok).toBe(false);
    }
  });

  it('canonicalizes paths with interpolation, baseUrl prefixes, query/fragment, slashes, and nested parens', () => {
    expect(canonicalizeHostApiPath('api/User/ChangeLanguage')).toBe('/api/User/ChangeLanguage');
    expect(canonicalizeHostApiPath('/api//User/Profile/?uid=1#top')).toBe('/api/User/Profile');
    expect(canonicalizeHostApiPath('\\(baseUrl)/api/User/Profile')).toBe('/api/User/Profile');
    expect(canonicalizeHostApiPath('{baseUrl}/api/User/Profile')).toBe('/api/User/Profile');
    expect(canonicalizeHostApiPath('/api/items/\\(String(describing: id))/detail/')).toBe(
      '/api/items/{param}/detail',
    );
    expect(canonicalizeHostApiPath('/api/items/{itemId}/detail')).toBe('/api/items/{param}/detail');
    expect(canonicalizeHostApiPath('/')).toBe('/');
    expect(buildHostApiId('GET', 'api/items/{id}')).toBe('GET /api/items/{param}');
  });

  it('emits warnings for keep_exception without reason, unknown flowNodeIds, and secret-like snippets', () => {
    const reg = makeBaseRegistry();
    reg.entries[2].triage!.reason = '';
    reg.entries[0].ios!.callers[0].snippet = 'headers: "Bearer abcdefghijklmnopqrstuvwxyz123456"';
    const res = validateHostApiRegistry(reg, new Set(['other-node']));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.warnings.some((w) => w.includes('keep_exception'))).toBe(true);
      expect(res.warnings.some((w) => w.includes('acc-language-theme'))).toBe(true);
      expect(
        res.warnings.some(
          (w) => w.toLowerCase().includes('secret') || w.toLowerCase().includes('token'),
        ),
      ).toBe(true);
    }
  });

  it('validates optional reachability and unreachableReason fields on platform presence', () => {
    for (const reachability of ['reachable', 'unreachable_chain', 'unknown'] as const) {
      const reg = makeBaseRegistry();
      (reg.entries[0].ios as Record<string, unknown>).reachability = reachability;
      if (reachability === 'unreachable_chain') {
        (reg.entries[0].ios as Record<string, unknown>).unreachableReason =
          'Chỉ gọi từ DeadScreen.swift (không tìm thấy đường dẫn từ entry point)';
      }
      expect(validateHostApiRegistry(reg).ok).toBe(true);
    }

    const badEnum = makeBaseRegistry();
    (badEnum.entries[0].ios as Record<string, unknown>).reachability = 'dead';
    expect(validateHostApiRegistry(badEnum).ok).toBe(false);

    const tooLong = makeBaseRegistry();
    (tooLong.entries[0].ios as Record<string, unknown>).reachability = 'unreachable_chain';
    (tooLong.entries[0].ios as Record<string, unknown>).unreachableReason = 'x'.repeat(301);
    expect(validateHostApiRegistry(tooLong).ok).toBe(false);
  });

  it('validates optional deadScreens array and rejects unsafe paths or invalid lineCount', () => {
    const valid = makeBaseRegistry() as Record<string, unknown>;
    valid.deadScreens = [
      {
        platform: 'android',
        file: 'app/src/main/java/com/vpmedia/vbot/ui/store/StoreFragment.kt',
        primaryType: 'StoreFragment',
        kind: 'fragment',
        lineCount: 420,
        apiIds: ['GET /api/Shop/getStatusShop'],
      },
    ];
    expect(validateHostApiRegistry(valid).ok).toBe(true);

    const unsafePath = makeBaseRegistry() as Record<string, unknown>;
    unsafePath.deadScreens = [
      {
        platform: 'android',
        file: '../secret.kt',
        primaryType: 'Secret',
        kind: 'activity',
        lineCount: 10,
        apiIds: [],
      },
    ];
    expect(validateHostApiRegistry(unsafePath).ok).toBe(false);

    const badLineCount = makeBaseRegistry() as Record<string, unknown>;
    badLineCount.deadScreens = [
      {
        platform: 'ios',
        file: 'VBot/Controller/DeadVC.swift',
        primaryType: 'DeadVC',
        kind: 'view_controller',
        lineCount: 0,
        apiIds: [],
      },
    ];
    expect(validateHostApiRegistry(badLineCount).ok).toBe(false);
  });
});

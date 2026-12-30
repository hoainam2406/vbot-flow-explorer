// tests/miniAppReproBundle.test.ts
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALHOST_PRESETS,
  loadSavedMiniAppUrlPresets,
  MINIAPP_URL_PRESETS_STORAGE_KEY,
  saveMiniAppUrlPreset,
} from '../src/core/miniAppDevPresets';
import {
  createDefaultHostConfig,
  createInitialHostState,
  executeHostCommand,
} from '../src/core/miniAppSandboxEngine';
import { matchWildcardPattern } from '../src/core/miniAppHostFetchMock';
import {
  buildWireSessionObject,
  redactSensitivePayload,
} from '../src/core/miniAppWireSession';
import {
  createMiniAppReproBundle,
  MAX_REPRO_BUNDLE_BYTES,
  parseMiniAppReproBundle,
  replayMiniAppReproBundle,
  serializeMiniAppReproBundle,
} from '../src/core/miniAppReproBundle';
import { PUBLIC_LEAK_FORBIDDEN_TOKENS } from '../src/core/auditSyncEngine';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

describe('loadSavedMiniAppUrlPresets', () => {
  const origWindow = globalThis.window;

  afterEach(() => {
    if (origWindow === undefined) {
      // @ts-expect-error cleanup test stub
      delete globalThis.window;
    } else {
      globalThis.window = origWindow;
    }
  });

  it('returns [] when localStorage is empty without merging DEFAULT_LOCALHOST_PRESETS', () => {
    const mockStorage = createMemoryStorage();
    // @ts-expect-error minimal window stub
    globalThis.window = { localStorage: mockStorage };

    expect(DEFAULT_LOCALHOST_PRESETS.length).toBeGreaterThan(0);
    expect(loadSavedMiniAppUrlPresets('vb-ma-autodial')).toEqual([]);

    saveMiniAppUrlPreset('vb-ma-autodial', 'http://localhost:4173');
    expect(loadSavedMiniAppUrlPresets('vb-ma-autodial')).toEqual(['http://localhost:4173']);
    expect(loadSavedMiniAppUrlPresets('vb-ma-crm')).toEqual([]);
    expect(mockStorage.getItem(MINIAPP_URL_PRESETS_STORAGE_KEY)).toContain('4173');
  });
});

describe('upgraded redactSensitivePayload', () => {
  it('redacts sensitive keys fully to [REDACTED] including non-string values and normalized key names', () => {
    const input = {
      authorization: 'Bearer abcdef123456',
      'Proxy-Authorization': 'Basic dXNlcjpwYXNz',
      accessToken: 'tok_access_1234',
      refresh_token: 'tok_refresh_5678',
      id_token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig',
      token: 'vbt_ma_secret_9999',
      apiKey: 'sk-1234567890',
      'X-Api-Key': 'x-key-abcdef',
      cookie: 'sid=supersecret',
      'Set-Cookie': 'sid=newsecret; HttpOnly',
      secret: 'my-secret',
      password: 'my-password',
      session: 'sess_xyz',
      otp: 123456,
      passcode: { pin: '9999' },
      private_key: '-----BEGIN PRIVATE KEY-----',
      safe: 'visible',
      count: 42,
    };

    const out = redactSensitivePayload(input) as Record<string, unknown>;
    const redactedKeys = [
      'authorization',
      'Proxy-Authorization',
      'accessToken',
      'refresh_token',
      'id_token',
      'token',
      'apiKey',
      'X-Api-Key',
      'cookie',
      'Set-Cookie',
      'secret',
      'password',
      'session',
      'otp',
      'passcode',
      'private_key',
    ];
    for (const k of redactedKeys) {
      expect(out[k]).toBe('[REDACTED]');
    }
    expect(out.safe).toBe('visible');
    expect(out.count).toBe(42);
  });

  it('handles circular references via WeakSet without throwing', () => {
    const obj: Record<string, unknown> = { safe: 'ok', token: 'vbt_ma_secret_123' };
    obj.self = obj;
    const out = redactSensitivePayload(obj) as Record<string, unknown>;
    expect(out.safe).toBe('ok');
    expect(out.token).toBe('[REDACTED]');
    expect(out.self).toBe('[CIRCULAR]');
  });

  it('returns [TRUNCATED] when exceeding max depth instead of leaking raw unredacted data', () => {
    let deep: Record<string, unknown> = { secret: 'should-not-leak', info: 'deep' };
    for (let i = 0; i < 12; i += 1) {
      deep = { nested: deep };
    }
    const serialized = JSON.stringify(redactSensitivePayload(deep));
    expect(serialized).toContain('[TRUNCATED]');
    expect(serialized).not.toContain('should-not-leak');
    expect(serialized).not.toContain('deep');
  });

  it('scrubs inline tokens, JWTs, vbt_ma_ tokens, JSON-in-string raw_payload, and URL query params', () => {
    const fakeJwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NSJ9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
    const rawPayloadJson = JSON.stringify({
      method: 'vbot.auth',
      data: {
        access_token: 'nested_secret_tok',
        note: `Bearer inline_bearer_987 and Basic dXNlcjpwYXNz and ${fakeJwt}`,
      },
    });
    const out = redactSensitivePayload({
      note: `Header Bearer abc.def.ghi and token vbt_ma_live_abcdef12345`,
      authUrl: 'https://api-dev.vbot.vn/ws?access_token=abc&refreshToken=xyz&foo=bar',
      raw_payload: rawPayloadJson,
    }) as Record<string, string>;

    expect(out.note).not.toContain('abc.def.ghi');
    expect(out.note).not.toContain('vbt_ma_live_abcdef12345');
    expect(out.note).toContain('[REDACTED]');

    expect(out.authUrl).not.toContain('access_token=abc');
    expect(out.authUrl).not.toContain('refreshToken=xyz');
    expect(out.authUrl).toContain('access_token=[REDACTED]');
    expect(out.authUrl).toContain('refreshToken=[REDACTED]');
    expect(out.authUrl).toContain('foo=bar');

    expect(out.raw_payload).not.toContain('nested_secret_tok');
    expect(out.raw_payload).not.toContain('inline_bearer_987');
    expect(out.raw_payload).not.toContain('dXNlcjpwYXNz');
    expect(out.raw_payload).not.toContain(fakeJwt);
    const parsedNested = JSON.parse(out.raw_payload) as { method: string; data: { access_token: string } };
    expect(parsedNested.method).toBe('vbot.auth');
    expect(parsedNested.data.access_token).toBe('[REDACTED]');
  });

  it('blocks NFKC/zero-width/space key bypasses, header-pair objects, fragments, inline headers, vbt_* tokens, double-encoded JSON, and __proto__', () => {
    const innerJson = JSON.stringify({ access_token: 'double_inner_secret', ok: true });
    const doubleEncoded = JSON.stringify(innerJson);
    const malicious = JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":{"bad":1},"prototype":{"bad":2},"safe":"ok"}',
    ) as Record<string, unknown>;

    const input = {
      otp_code: '654321',
      session_id: 'sess_999',
      'api key': 'key_space_secret',
      'ｔｏｋｅｎ': 'fullwidth_secret',
      ['tok\u200Ben']: 'zwsp_secret',
      headersList: [
        { name: 'X-Api-Key', value: 'xyz' },
        { key: 'Authorization', value: 'Bearer secret_pair' },
        { name: 'Content-Type', value: 'application/json' },
      ],
      fragmentUrl: 'https://app.vbot.vn/#access_token=frag_tok&sig=mysig&ok=1',
      formEncoded: 'api_key=form_secret&name=nam',
      rawHeaders: 'Cookie: sid=cookie_val; X-Api-Key: inline_key_val\nAuthorization: Bearer hdr_tok',
      proxyToken: 'vbt_proxy_refreshed_123',
      doubleEncoded,
      malicious,
    };

    const out = redactSensitivePayload(input) as Record<string, unknown>;
    expect(out.otp_code).toBe('[REDACTED]');
    expect(out.session_id).toBe('[REDACTED]');
    expect(out['api key']).toBe('[REDACTED]');
    expect(out['ｔｏｋｅｎ']).toBe('[REDACTED]');
    expect(out['tok\u200Ben']).toBe('[REDACTED]');

    const headersList = out.headersList as Array<{ name?: string; key?: string; value: string }>;
    expect(headersList[0].value).toBe('[REDACTED]');
    expect(headersList[1].value).toBe('[REDACTED]');
    expect(headersList[2].value).toBe('application/json');

    expect(out.fragmentUrl).toBe('https://app.vbot.vn/#access_token=[REDACTED]&sig=[REDACTED]&ok=1');
    expect(out.formEncoded).toBe('api_key=[REDACTED]&name=nam');
    expect(String(out.rawHeaders)).not.toContain('cookie_val');
    expect(String(out.rawHeaders)).not.toContain('inline_key_val');
    expect(String(out.rawHeaders)).not.toContain('hdr_tok');
    expect(out.proxyToken).toBe('[REDACTED]');

    expect(String(out.doubleEncoded)).not.toContain('double_inner_secret');
    expect(String(out.doubleEncoded)).toContain('[REDACTED]');

    const cleanedMalicious = out.malicious as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(cleanedMalicious, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(cleanedMalicious, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(cleanedMalicious, 'prototype')).toBe(false);
    expect(cleanedMalicious.safe).toBe('ok');
  });
});

describe('miniAppReproBundle', () => {
  it('registers vbot-miniapp-repro/v1 in PUBLIC_LEAK_FORBIDDEN_TOKENS', () => {
    expect(PUBLIC_LEAK_FORBIDDEN_TOKENS).toContain('vbot-miniapp-repro/v1');
  });

  it('defaults to redact:true and round-trips serialize -> parse -> replay cleanly', () => {
    const cfg = {
      ...createDefaultHostConfig('vb-ma-autodial'),
      apiBaseUrl: 'https://api-dev.vbot.vn',
      extraData: { session_token: 'vbt_ma_very_secret_999', customerId: 'CUS-100' },
    };
    let state = createInitialHostState(cfg);
    const res1 = executeHostCommand('ready', { sdk_version: '1.4.2' }, cfg, state);
    state = res1.nextState;
    const res2 = executeHostCommand(
      'start_autodial',
      { autoDialId: 151, hotline: '02499998888' },
      cfg,
      state,
    );
    const wireLogs = [...res1.wireFrames, ...res2.wireFrames];
    const mockRules = [
      {
        id: 'mock-1',
        enabled: true,
        name: 'Autodial status',
        method: 'GET' as const,
        urlPattern: '*/autodial/*',
        status: 200,
        delayMs: 120,
        responseJson: '{"ok":true}',
      },
    ];
    const complianceChecks = [
      { id: 'ready', title: 'Called ready()', status: 'pass' as const, detail: 'OK' },
    ];
    const launchParams = { vbma_data: { user_id: cfg.userId }, vbma_api_base_url: cfg.apiBaseUrl };

    const capturedAt = '2026-12-25T07:00:00.000Z';
    const bundle = createMiniAppReproBundle({
      appId: 'vb-ma-autodial',
      hostConfig: cfg,
      launchParams,
      wireLogs,
      mockRules,
      complianceChecks,
      capturedAt,
    });

    expect(bundle.schemaVersion).toBe('vbot-miniapp-repro/v1');
    expect(bundle.redacted).toBe(true);
    expect(bundle.hostConfig.extraData.session_token).toBe('[REDACTED]');
    expect(bundle.hostConfig.extraData.customerId).toBe('CUS-100');

    const json = serializeMiniAppReproBundle({
      appId: 'vb-ma-autodial',
      hostConfig: cfg,
      launchParams,
      wireLogs,
      mockRules,
      complianceChecks,
      capturedAt,
    });
    expect(json).not.toContain('vbt_ma_very_secret_999');

    const unredacted = createMiniAppReproBundle({
      appId: 'vb-ma-autodial',
      hostConfig: cfg,
      launchParams,
      wireLogs,
      capturedAt,
      redact: false,
    });
    expect(unredacted.redacted).toBe(false);
    expect(unredacted.hostConfig.extraData.session_token).toBe('vbt_ma_very_secret_999');

    const parsed = parseMiniAppReproBundle(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.bundle.appId).toBe('vb-ma-autodial');
    expect(parsed.bundle.capturedAt).toBe(bundle.capturedAt);
    expect(parsed.bundle.hostConfig.apiBaseUrl).toBe('https://api-dev.vbot.vn');
    expect(parsed.bundle.launchParams).toEqual(launchParams);
    expect(parsed.bundle.wireLogs).toHaveLength(wireLogs.length);
    expect(parsed.bundle.mockRules).toEqual(mockRules);
    expect(parsed.bundle.complianceChecks).toEqual(complianceChecks);

    const replay = replayMiniAppReproBundle(parsed.bundle);
    expect(replay.totalCommands).toBe(2);
    expect(replay.matchedCount).toBe(2);
    expect(replay.changedCount).toBe(0);
  });

  it('rejects oversized files (>2MB), >1000 wire logs, invalid mockRules, and invalid apiBaseUrl', () => {
    expect(MAX_REPRO_BUNDLE_BYTES).toBe(2 * 1024 * 1024);

    // >2MB by byte length (multi-byte UTF-8 characters)
    const multibyte = 'é'.repeat(MAX_REPRO_BUNDLE_BYTES / 2 + 10);
    expect(parseMiniAppReproBundle(multibyte).ok).toBe(false);

    const baseCfg = createDefaultHostConfig('vb-ma-autodial');
    const baseBundle = createMiniAppReproBundle({
      appId: 'vb-ma-autodial',
      hostConfig: baseCfg,
      launchParams: {},
      wireLogs: [],
    });

    // >1000 wire logs
    const tooManyLogs = Array.from({ length: 1001 }, (_, i) => ({
      id: `log-${i}`,
      timestamp: '00:00:00',
      direction: 'system' as const,
      channel: 'test',
      methodOrEvent: 'ping',
      status: 'ok' as const,
      payload: {},
    }));
    expect(parseMiniAppReproBundle(JSON.stringify({ ...baseBundle, wireLogs: tooManyLogs })).ok).toBe(false);

    // Invalid mockRules: delayMs out of 0..10000
    expect(
      parseMiniAppReproBundle(
        JSON.stringify({
          ...baseBundle,
          mockRules: [
            {
              id: 'm1',
              enabled: true,
              name: 'bad delay',
              method: 'GET',
              urlPattern: '*/ok*',
              status: 200,
              delayMs: 15000,
              responseJson: '{}',
            },
          ],
        }),
      ).ok,
    ).toBe(false);

    // Invalid mockRules: status out of 100..599
    expect(
      parseMiniAppReproBundle(
        JSON.stringify({
          ...baseBundle,
          mockRules: [
            {
              id: 'm2',
              enabled: true,
              name: 'bad status',
              method: 'GET',
              urlPattern: '*/ok*',
              status: 999,
              delayMs: 0,
              responseJson: '{}',
            },
          ],
        }),
      ).ok,
    ).toBe(false);

    // Invalid mockRules: empty or overly long urlPattern
    expect(
      parseMiniAppReproBundle(
        JSON.stringify({
          ...baseBundle,
          mockRules: [
            {
              id: 'm3',
              enabled: true,
              name: 'empty pattern',
              method: 'GET',
              urlPattern: '   ',
              status: 200,
              delayMs: 0,
              responseJson: '{}',
            },
          ],
        }),
      ).ok,
    ).toBe(false);
    expect(
      parseMiniAppReproBundle(
        JSON.stringify({
          ...baseBundle,
          mockRules: [
            {
              id: 'm4',
              enabled: true,
              name: 'long pattern',
              method: 'GET',
              urlPattern: `/${'a'.repeat(520)}`,
              status: 200,
              delayMs: 0,
              responseJson: '{}',
            },
          ],
        }),
      ).ok,
    ).toBe(false);

    // Invalid hostConfig.apiBaseUrl (javascript:, credentials, ftp:)
    for (const badUrl of [
      'javascript:alert(1)',
      'ftp://files.vbot.vn',
      'https://user:pass@api-dev.vbot.vn',
      'not-a-url',
    ]) {
      expect(
        parseMiniAppReproBundle(
          JSON.stringify({
            ...baseBundle,
            hostConfig: { ...baseBundle.hostConfig, apiBaseUrl: badUrl },
          }),
        ).ok,
      ).toBe(false);
    }

    // Empty apiBaseUrl is allowed
    expect(
      parseMiniAppReproBundle(
        JSON.stringify({
          ...baseBundle,
          hostConfig: { ...baseBundle.hostConfig, apiBaseUrl: '' },
        }),
      ).ok,
    ).toBe(true);
  });

  it('strips __proto__, constructor, and prototype at all nesting levels during JSON.parse', () => {
    const raw = `{
      "schemaVersion": "vbot-miniapp-repro/v1",
      "appId": "vb-ma-autodial",
      "capturedAt": "2026-12-25T07:00:00.000Z",
      "redacted": true,
      "__proto__": { "polluted": true },
      "constructor": { "bad": 1 },
      "prototype": { "bad": 2 },
      "hostConfig": {
        "appId": "vb-ma-autodial",
        "platform": "ios",
        "rolePreset": "member_sales",
        "theme": "dark",
        "fault": "none",
        "apiBaseUrl": "https://api-dev.vbot.vn",
        "projectCode": "PRJ",
        "userId": "u1",
        "defaultHotline": "02499998888",
        "extraData": {
          "safe": "yes",
          "__proto__": { "deepPolluted": true },
          "constructor": { "nested": true },
          "prototype": { "nested": true },
          "nested": {
            "__proto__": { "deeper": true },
            "ok": 1
          }
        }
      },
      "launchParams": {
        "__proto__": { "lpPolluted": true },
        "vbma_data": { "a": 1 }
      },
      "wireLogs": []
    }`;

    const parsed = parseMiniAppReproBundle(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const bundle = parsed.bundle as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(bundle, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(bundle, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(bundle, 'prototype')).toBe(false);

    const extra = parsed.bundle.hostConfig.extraData;
    expect(Object.prototype.hasOwnProperty.call(extra, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(extra, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(extra, 'prototype')).toBe(false);
    expect(extra.safe).toBe('yes');
    const nested = extra.nested as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(nested, '__proto__')).toBe(false);
    expect(nested.ok).toBe(1);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).deepPolluted).toBeUndefined();
  });

  it('redacts mockRules, apiBaseUrl, complianceChecks, and wireLogs note/channel in repro bundle & wire session', () => {
    const cfg = {
      ...createDefaultHostConfig('vb-ma-autodial'),
      apiBaseUrl: 'https://api-dev.vbot.vn/v1?access_token=api_secret_tok',
    };
    const wireLogs = [
      {
        id: 'w1',
        timestamp: '10:00:00',
        direction: 'system' as const,
        channel: 'Authorization: Bearer chan_secret_tok',
        methodOrEvent: 'log',
        status: 'ok' as const,
        payload: { ok: true },
        note: 'Retried with vbt_proxy_note_999',
      },
    ];
    const mockRules = [
      {
        id: 'm1',
        enabled: true,
        name: 'Rule Bearer name_secret_123',
        method: 'GET' as const,
        urlPattern: 'https://api-dev.vbot.vn/test?api_key=url_secret_456',
        status: 200,
        delayMs: 0,
        responseJson: JSON.stringify({ access_token: 'resp_secret_789', ok: true }),
      },
    ];
    const complianceChecks = [
      {
        id: 'c1',
        title: 'Check vbt_check_secret_111',
        status: 'fail' as const,
        detail: 'Cookie: sid=check_cookie_222',
      },
    ];

    const bundle = createMiniAppReproBundle({
      appId: 'vb-ma-autodial',
      hostConfig: cfg,
      launchParams: {},
      wireLogs,
      mockRules,
      complianceChecks,
    });
    const serialized = JSON.stringify(bundle);
    for (const secret of [
      'api_secret_tok',
      'chan_secret_tok',
      'vbt_proxy_note_999',
      'name_secret_123',
      'url_secret_456',
      'resp_secret_789',
      'vbt_check_secret_111',
      'check_cookie_222',
    ]) {
      expect(serialized).not.toContain(secret);
    }

    const sessionObj = buildWireSessionObject(cfg, wireLogs);
    const sessionSerialized = JSON.stringify(sessionObj);
    expect(sessionSerialized).not.toContain('api_secret_tok');
    expect(sessionSerialized).not.toContain('chan_secret_tok');
    expect(sessionSerialized).not.toContain('vbt_proxy_note_999');
  });

  it('enforces max counts on mockRules/complianceChecks and matches wildcard globs without ReDoS', () => {
    const start = performance.now();
    const matched = matchWildcardPattern('a*a*a*a*a*a*a*a*a*a*a*a*b', `${'a'.repeat(5000)}c`);
    const elapsedMs = performance.now() - start;
    expect(matched).toBe(false);
    expect(elapsedMs).toBeLessThan(50);

    const baseCfg = createDefaultHostConfig('vb-ma-autodial');
    const baseBundle = createMiniAppReproBundle({
      appId: 'vb-ma-autodial',
      hostConfig: baseCfg,
      launchParams: {},
      wireLogs: [],
    });
    const tooManyMocks = Array.from({ length: 101 }, (_, i) => ({
      id: `m-${i}`,
      enabled: true,
      name: `Mock ${i}`,
      method: 'GET' as const,
      urlPattern: '*/ok*',
      status: 200,
      delayMs: 0,
      responseJson: '{}',
    }));
    expect(
      parseMiniAppReproBundle(JSON.stringify({ ...baseBundle, mockRules: tooManyMocks })).ok,
    ).toBe(false);

    const tooManyChecks = Array.from({ length: 201 }, (_, i) => ({
      id: `c-${i}`,
      title: `Check ${i}`,
      status: 'pass' as const,
      detail: 'ok',
    }));
    expect(
      parseMiniAppReproBundle(JSON.stringify({ ...baseBundle, complianceChecks: tooManyChecks })).ok,
    ).toBe(false);
  });
});

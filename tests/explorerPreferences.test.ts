// tests/explorerPreferences.test.ts
import { describe, expect, it } from 'vitest';
import {
  EXPLORER_PREFS_STORAGE_KEY,
  LAYOUT_DIRECTION_STORAGE_KEY,
  ONBOARDING_DISMISSED_KEY,
  THEME_STORAGE_KEY,
  loadOnboardingDismissed,
  loadSavedExplorerPrefs,
  loadSavedLayoutDirection,
  loadSavedTheme,
  parseWorkspaceDeepLink,
  resolveInitialBranchId,
  resolveInitialExplorerState,
  resolveInitialTheme,
  saveExplorerPrefs,
  saveLayoutDirection,
  saveOnboardingDismissed,
  saveTheme,
  serializeWorkspaceDeepLink,
  stripKnownDeepLinkParams,
  type WorkspaceDeepLinkState,
} from '../src/core/explorerPreferences';

function createMockStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('explorerPreferences', () => {
  it('defaults internal mode to tech + compare when no URL or saved preferences exist', () => {
    const resolved = resolveInitialExplorerState({
      allowTechMode: true,
      search: '',
      hash: '',
      savedPrefs: null,
    });
    expect(resolved).toEqual({
      audienceMode: 'tech',
      platformMode: 'compare',
      focusNodeId: null,
      selectedNodeId: null,
    });
  });

  it('gives URL hash > search > savedPrefs precedence in internal mode and parses focus/node', () => {
    const fromHash = resolveInitialExplorerState({
      allowTechMode: true,
      search: '?mode=overview&platform=ios&focus=mod-auth',
      hash: '#/?mode=tech&platform=android&focus=mod-calling&node=call-incoming',
      savedPrefs: { audienceMode: 'overview', platformMode: 'ios' },
    });
    expect(fromHash).toEqual({
      audienceMode: 'tech',
      platformMode: 'android',
      focusNodeId: 'mod-calling',
      selectedNodeId: 'call-incoming',
    });

    const fromSaved = resolveInitialExplorerState({
      allowTechMode: true,
      search: '',
      hash: '',
      savedPrefs: { audienceMode: 'overview', platformMode: 'ios' },
    });
    expect(fromSaved).toEqual({
      audienceMode: 'overview',
      platformMode: 'ios',
      focusNodeId: null,
      selectedNodeId: null,
    });
  });

  it('locks public mode to overview + compare regardless of URL or savedPrefs while keeping focus/node', () => {
    const resolved = resolveInitialExplorerState({
      allowTechMode: false,
      search: '',
      hash: '#/?mode=tech&platform=android&focus=mod-calling&node=call-incoming',
      savedPrefs: { audienceMode: 'tech', platformMode: 'ios' },
    });
    expect(resolved).toEqual({
      audienceMode: 'overview',
      platformMode: 'compare',
      focusNodeId: 'mod-calling',
      selectedNodeId: 'call-incoming',
    });
  });

  it('loads and saves prefs & onboarding banner dismissal safely with corrupted or throwing storage', () => {
    const storage = createMockStorage();
    saveExplorerPrefs({ audienceMode: 'overview', platformMode: 'android' }, storage);
    expect(loadSavedExplorerPrefs(storage)).toEqual({
      audienceMode: 'overview',
      platformMode: 'android',
    });

    saveOnboardingDismissed(true, storage);
    expect(loadOnboardingDismissed(storage)).toBe(true);
    saveOnboardingDismissed(false, storage);
    expect(loadOnboardingDismissed(storage)).toBe(false);

    const brokenJsonStorage = createMockStorage({
      [EXPLORER_PREFS_STORAGE_KEY]: '{invalid-json',
      [ONBOARDING_DISMISSED_KEY]: '0',
    });
    expect(loadSavedExplorerPrefs(brokenJsonStorage)).toEqual({});
    expect(loadOnboardingDismissed(brokenJsonStorage)).toBe(false);

    const throwingStorage: Storage = {
      length: 0,
      clear() {},
      getItem() {
        throw new Error('Blocked');
      },
      key() {
        return null;
      },
      removeItem() {
        throw new Error('Blocked');
      },
      setItem() {
        throw new Error('Blocked');
      },
    };
    expect(() =>
      saveExplorerPrefs({ audienceMode: 'tech', platformMode: 'ios' }, throwingStorage),
    ).not.toThrow();
    expect(loadSavedExplorerPrefs(throwingStorage)).toEqual({});
    expect(() => saveOnboardingDismissed(true, throwingStorage)).not.toThrow();
    expect(loadOnboardingDismissed(throwingStorage)).toBe(false);
  });

  it('resolves default theme (dark for internal, light for public), respects saved override, and persists layout direction safely', () => {
    expect(resolveInitialTheme(true, null)).toBe('dark');
    expect(resolveInitialTheme(false, null)).toBe('light');
    expect(resolveInitialTheme(true, 'light')).toBe('light');
    expect(resolveInitialTheme(false, 'dark')).toBe('dark');

    const storage = createMockStorage();
    expect(loadSavedTheme(storage)).toBeNull();
    saveTheme('dark', storage);
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(loadSavedTheme(storage)).toBe('dark');

    expect(loadSavedLayoutDirection(storage)).toBeNull();
    saveLayoutDirection('TB', storage);
    expect(storage.getItem(LAYOUT_DIRECTION_STORAGE_KEY)).toBe('TB');
    expect(loadSavedLayoutDirection(storage)).toBe('TB');

    const invalidStorage = createMockStorage({
      [THEME_STORAGE_KEY]: 'sepia',
      [LAYOUT_DIRECTION_STORAGE_KEY]: 'RL',
    });
    expect(loadSavedTheme(invalidStorage)).toBeNull();
    expect(loadSavedLayoutDirection(invalidStorage)).toBeNull();
  });

  it('resolves branchId with URL > savedPrefs > default precedence and persists branchId', () => {
    const storage = createMockStorage();
    saveExplorerPrefs(
      { audienceMode: 'tech', platformMode: 'compare', branchId: 'Nam-dev-SBSI' },
      storage,
    );
    expect(loadSavedExplorerPrefs(storage)).toEqual({
      audienceMode: 'tech',
      platformMode: 'compare',
      branchId: 'Nam-dev-SBSI',
    });

    const available = ['Nam-dev', 'Nam-dev-SBSI'];
    expect(
      resolveInitialBranchId({
        allowTechMode: true,
        search: '?branch=Nam-dev',
        hash: '#/?branch=Nam-dev-SBSI',
        savedPrefs: { branchId: 'Nam-dev' },
        availableBranchIds: available,
        defaultBranchId: 'Nam-dev',
      }),
    ).toBe('Nam-dev-SBSI');

    expect(
      resolveInitialBranchId({
        allowTechMode: true,
        search: '',
        hash: '',
        savedPrefs: { branchId: 'Nam-dev-SBSI' },
        availableBranchIds: available,
        defaultBranchId: 'Nam-dev',
      }),
    ).toBe('Nam-dev-SBSI');

    expect(
      resolveInitialBranchId({
        allowTechMode: true,
        search: '',
        hash: '#/?branch=unknown-branch',
        savedPrefs: { branchId: 'stale-branch' },
        availableBranchIds: available,
        defaultBranchId: 'Nam-dev',
      }),
    ).toBe('Nam-dev');

    expect(
      resolveInitialBranchId({
        allowTechMode: false,
        search: '?branch=Nam-dev-SBSI',
        hash: '#/?branch=Nam-dev-SBSI',
        savedPrefs: { branchId: 'Nam-dev-SBSI' },
        availableBranchIds: available,
        defaultBranchId: 'Nam-dev',
      }),
    ).toBe('Nam-dev');
  });
});

describe('workspace deep-link parse & serialize', () => {
  it('round-trips every workspace view including bridge=tools and ui-kit in both normal and miniAppOnly modes', () => {
    const cases: Array<{
      label: string;
      state: WorkspaceDeepLinkState;
      options: { allowTechMode: boolean; isMiniAppOnlyMode?: boolean; includeBranch?: boolean };
      expectedParams: Record<string, string>;
      expectedParsed: WorkspaceDeepLinkState;
    }> = [
      {
        label: 'bridge=tools',
        state: {
          mode: 'tech',
          platform: 'compare',
          branchId: 'Nam-dev',
          view: 'miniapp',
          bridgeTab: 'tools',
        },
        options: { allowTechMode: true, isMiniAppOnlyMode: false, includeBranch: true },
        expectedParams: {
          branch: 'Nam-dev',
          mode: 'tech',
          platform: 'compare',
          bridge: 'tools',
        },
        expectedParsed: {
          mode: 'tech',
          platform: 'compare',
          branchId: 'Nam-dev',
          focusNodeId: null,
          selectedNodeId: null,
          view: 'miniapp',
          bridgeTab: 'tools',
        },
      },
      {
        label: 'bridge=ui-kit with app & component (normal mode)',
        state: {
          mode: 'tech',
          platform: 'ios',
          view: 'miniapp',
          bridgeTab: 'ui-kit',
          miniAppId: 'vb-ma-autodial',
          componentId: 'button',
        },
        options: { allowTechMode: true, isMiniAppOnlyMode: false },
        expectedParams: {
          mode: 'tech',
          platform: 'ios',
          bridge: 'ui-kit',
          app: 'vb-ma-autodial',
          component: 'button',
        },
        expectedParsed: {
          mode: 'tech',
          platform: 'ios',
          focusNodeId: null,
          selectedNodeId: null,
          view: 'miniapp',
          bridgeTab: 'ui-kit',
          miniAppId: 'vb-ma-autodial',
          componentId: 'button',
        },
      },
      {
        label: 'bridge=ui-kit with app & component (miniAppOnly mode)',
        state: {
          mode: 'tech',
          platform: 'compare',
          branchId: 'Nam-dev',
          focusNodeId: 'mod-calling',
          selectedNodeId: 'call-incoming',
          view: 'miniapp',
          bridgeTab: 'ui-kit',
          miniAppId: 'vb-ma-autodial',
          componentId: 'button',
        },
        options: { allowTechMode: true, isMiniAppOnlyMode: true, includeBranch: true },
        expectedParams: {
          bridge: 'ui-kit',
          app: 'vb-ma-autodial',
          component: 'button',
        },
        expectedParsed: {
          mode: 'tech',
          platform: 'compare',
          focusNodeId: null,
          selectedNodeId: null,
          view: 'miniapp',
          bridgeTab: 'ui-kit',
          miniAppId: 'vb-ma-autodial',
          componentId: 'button',
        },
      },
      {
        label: 'view=parity',
        state: {
          mode: 'tech',
          platform: 'compare',
          view: 'parity',
        },
        options: { allowTechMode: true },
        expectedParams: {
          mode: 'tech',
          platform: 'compare',
          view: 'parity',
        },
        expectedParsed: {
          mode: 'tech',
          platform: 'compare',
          focusNodeId: null,
          selectedNodeId: null,
          view: 'parity',
        },
      },
      {
        label: 'view=governance&gtab=atlas',
        state: {
          mode: 'tech',
          platform: 'android',
          view: 'governance',
          govTab: 'atlas',
        },
        options: { allowTechMode: true },
        expectedParams: {
          mode: 'tech',
          platform: 'android',
          view: 'governance',
          gtab: 'atlas',
        },
        expectedParsed: {
          mode: 'tech',
          platform: 'android',
          focusNodeId: null,
          selectedNodeId: null,
          view: 'governance',
          govTab: 'atlas',
        },
      },
      {
        label: 'view=sdk&tab=catalog&detail=flows&sdk=vbot-phone-sdk-ios',
        state: {
          mode: 'tech',
          platform: 'ios',
          view: 'sdk',
          sdkTab: 'catalog',
          sdkDetailTab: 'flows',
          sdkId: 'vbot-phone-sdk-ios',
        },
        options: { allowTechMode: true },
        expectedParams: {
          mode: 'tech',
          platform: 'ios',
          view: 'sdk',
          tab: 'catalog',
          detail: 'flows',
          sdk: 'vbot-phone-sdk-ios',
        },
        expectedParsed: {
          mode: 'tech',
          platform: 'ios',
          focusNodeId: null,
          selectedNodeId: null,
          view: 'sdk',
          sdkTab: 'catalog',
          sdkDetailTab: 'flows',
          sdkId: 'vbot-phone-sdk-ios',
        },
      },
      {
        label: 'view=codebase&cbView=registry&cbTab=playbooks&cbPlaybook=pb-incoming-call',
        state: {
          mode: 'tech',
          platform: 'compare',
          view: 'codebase',
          cbView: 'registry',
          cbTab: 'playbooks',
          cbPlaybook: 'pb-incoming-call',
        },
        options: { allowTechMode: true },
        expectedParams: {
          mode: 'tech',
          platform: 'compare',
          view: 'codebase',
          cbView: 'registry',
          cbTab: 'playbooks',
          cbPlaybook: 'pb-incoming-call',
        },
        expectedParsed: {
          mode: 'tech',
          platform: 'compare',
          focusNodeId: null,
          selectedNodeId: null,
          view: 'codebase',
          cbView: 'registry',
          cbTab: 'playbooks',
          cbPlaybook: 'pb-incoming-call',
        },
      },
      {
        label: 'view=codebase&cbView=registry&cbTab=files&cbFile=ios-call-manager',
        state: {
          mode: 'tech',
          platform: 'compare',
          view: 'codebase',
          cbView: 'registry',
          cbTab: 'files',
          cbFile: 'ios-call-manager',
        },
        options: { allowTechMode: true },
        expectedParams: {
          mode: 'tech',
          platform: 'compare',
          view: 'codebase',
          cbView: 'registry',
          cbTab: 'files',
          cbFile: 'ios-call-manager',
        },
        expectedParsed: {
          mode: 'tech',
          platform: 'compare',
          focusNodeId: null,
          selectedNodeId: null,
          view: 'codebase',
          cbView: 'registry',
          cbTab: 'files',
          cbFile: 'ios-call-manager',
        },
      },
      {
        label: 'canvas focus, node, branch, mode, platform',
        state: {
          mode: 'tech',
          platform: 'android',
          branchId: 'Nam-dev-SBSI',
          focusNodeId: 'mod-calling',
          selectedNodeId: 'call-incoming',
          view: 'canvas',
        },
        options: { allowTechMode: true, includeBranch: true },
        expectedParams: {
          focus: 'mod-calling',
          node: 'call-incoming',
          branch: 'Nam-dev-SBSI',
          mode: 'tech',
          platform: 'android',
        },
        expectedParsed: {
          mode: 'tech',
          platform: 'android',
          branchId: 'Nam-dev-SBSI',
          focusNodeId: 'mod-calling',
          selectedNodeId: 'call-incoming',
          view: 'canvas',
        },
      },
    ];

    for (const c of cases) {
      const qs = serializeWorkspaceDeepLink(c.state, c.options);
      expect(Object.fromEntries(qs.entries()), c.label).toEqual(c.expectedParams);

      const reparsed = parseWorkspaceDeepLink('', `#/?${qs.toString()}`, c.options);
      expect(reparsed, c.label).toEqual(c.expectedParsed);
    }
  });

  it('strips all tech params when allowTechMode is false', () => {
    const hash =
      '#/?focus=mod-calling&node=call-incoming&branch=Nam-dev&mode=tech&platform=ios&bridge=ui-kit&app=vb-ma-autodial&component=button&view=codebase&gtab=atlas&tab=releases&detail=flows&sdk=vbot-phone-sdk-ios&cbView=registry&cbTab=files&cbFile=ios-call-manager&cbPlaybook=pb-incoming-call';

    const parsed = parseWorkspaceDeepLink('', hash, { allowTechMode: false });
    expect(parsed).toEqual({
      mode: 'overview',
      platform: 'compare',
      focusNodeId: 'mod-calling',
      selectedNodeId: 'call-incoming',
      view: 'canvas',
    });

    const serialized = serializeWorkspaceDeepLink(
      {
        mode: 'tech',
        platform: 'ios',
        branchId: 'Nam-dev',
        focusNodeId: 'mod-calling',
        selectedNodeId: 'call-incoming',
        view: 'codebase',
        bridgeTab: 'ui-kit',
        miniAppId: 'vb-ma-autodial',
        componentId: 'button',
        govTab: 'atlas',
        sdkTab: 'releases',
        sdkDetailTab: 'flows',
        sdkId: 'vbot-phone-sdk-ios',
        cbView: 'registry',
        cbTab: 'playbooks',
        cbFile: 'ios-call-manager',
        cbPlaybook: 'pb-incoming-call',
      },
      { allowTechMode: false, includeBranch: true },
    );
    expect(Object.fromEntries(serialized.entries())).toEqual({
      focus: 'mod-calling',
      node: 'call-incoming',
    });
  });

  it('keeps only bridge, app, component when isMiniAppOnlyMode is true', () => {
    const hash =
      '#/?focus=mod-calling&node=call-incoming&branch=Nam-dev&mode=overview&platform=ios&view=sdk&gtab=atlas&tab=releases&detail=flows&sdk=vbot-phone-sdk-ios&cbView=registry&cbTab=playbooks&cbFile=ios-call-manager&cbPlaybook=pb-incoming-call&bridge=tools&app=vb-ma-autodial&component=dialog';

    const parsed = parseWorkspaceDeepLink('', hash, {
      allowTechMode: true,
      isMiniAppOnlyMode: true,
    });
    expect(parsed).toEqual({
      mode: 'tech',
      platform: 'compare',
      focusNodeId: null,
      selectedNodeId: null,
      view: 'miniapp',
      bridgeTab: 'tools',
      miniAppId: 'vb-ma-autodial',
      componentId: 'dialog',
    });

    const serialized = serializeWorkspaceDeepLink(
      {
        mode: 'overview',
        platform: 'ios',
        branchId: 'Nam-dev',
        focusNodeId: 'mod-calling',
        selectedNodeId: 'call-incoming',
        view: 'sdk',
        bridgeTab: 'tools',
        miniAppId: 'vb-ma-autodial',
        componentId: 'dialog',
        govTab: 'atlas',
        sdkTab: 'releases',
        sdkDetailTab: 'flows',
        sdkId: 'vbot-phone-sdk-ios',
        cbView: 'registry',
        cbTab: 'playbooks',
        cbFile: 'ios-call-manager',
        cbPlaybook: 'pb-incoming-call',
      },
      { allowTechMode: true, isMiniAppOnlyMode: true, includeBranch: true },
    );
    expect(Object.fromEntries(serialized.entries())).toEqual({
      bridge: 'tools',
      app: 'vb-ma-autodial',
      component: 'dialog',
    });
  });

  it('sanitizes long identifiers, rejects invalid app prefix, and falls back safely on invalid enums', () => {
    const longId = `  ${'a'.repeat(160)}  `;
    const parsedSdk = parseWorkspaceDeepLink(
      '',
      `#/?view=sdk&tab=bad&detail=bad&sdk=${encodeURIComponent(longId)}`,
      { allowTechMode: true },
    );
    expect(parsedSdk.view).toBe('sdk');
    expect(parsedSdk.sdkTab).toBe('catalog');
    expect(parsedSdk.sdkDetailTab).toBe('overview');
    expect(parsedSdk.sdkId).toHaveLength(128);
    expect(parsedSdk.sdkId).toBe('a'.repeat(128));

    const parsedCb = parseWorkspaceDeepLink(
      '',
      `#/?view=codebase&cbView=invalid&cbTab=invalid&cbFile=${encodeURIComponent(longId)}&cbPlaybook=${encodeURIComponent(longId)}`,
      { allowTechMode: true },
    );
    expect(parsedCb.view).toBe('codebase');
    expect(parsedCb.cbView).toBe('registry');
    expect(parsedCb.cbTab).toBeUndefined();
    expect(parsedCb.cbFile).toHaveLength(128);
    expect(parsedCb.cbPlaybook).toHaveLength(128);

    const parsedGov = parseWorkspaceDeepLink('', '#/?view=governance&gtab=nope', {
      allowTechMode: true,
    });
    expect(parsedGov.view).toBe('governance');
    expect(parsedGov.govTab).toBe('dashboard');

    const parsedBadBridgeAndApp = parseWorkspaceDeepLink(
      '',
      `#/?bridge=unknown&app=not-miniapp&component=${encodeURIComponent(longId)}`,
      { allowTechMode: true, isMiniAppOnlyMode: true },
    );
    expect(parsedBadBridgeAndApp.bridgeTab).toBe('sandbox');
    expect(parsedBadBridgeAndApp.miniAppId).toBeUndefined();
    expect(parsedBadBridgeAndApp.componentId).toHaveLength(128);

    const parsedInvalidView = parseWorkspaceDeepLink('', '#/?view=secret&bridge=bad', {
      allowTechMode: true,
    });
    expect(parsedInvalidView.view).toBe('canvas');
    expect(parsedInvalidView.bridgeTab).toBeUndefined();
    expect(parsedInvalidView.miniAppId).toBeUndefined();
  });

  it('strips known deep-link query params while preserving unrelated params', () => {
    expect(
      stripKnownDeepLinkParams('?utm=1&view=codebase&cbFile=foo&mode=tech&lang=vi'),
    ).toBe('?utm=1&lang=vi');
    expect(
      stripKnownDeepLinkParams(
        '?focus=a&node=b&branch=c&mode=tech&platform=ios&view=sdk&bridge=tools&app=vb-ma-x&component=btn&gtab=atlas&tab=catalog&detail=flows&sdk=s&cbView=registry&cbTab=files&cbFile=f&cbPlaybook=p',
      ),
    ).toBe('');
  });

  it('strips control chars, rejects bare vb-ma- and invalid app chars, and preserves second ? in hash', () => {
    const parsed = parseWorkspaceDeepLink(
      '',
      '#/?view=sdk&sdk=foo%00bar%1F%7F?baz&node=%09mod-calling%0A',
      { allowTechMode: true },
    );
    expect(parsed.sdkId).toBe('foobar?baz');
    expect(parsed.selectedNodeId).toBe('mod-calling');

    const bareApp = parseWorkspaceDeepLink('', '#/?bridge=sandbox&app=vb-ma-', {
      allowTechMode: true,
    });
    expect(bareApp.miniAppId).toBeUndefined();

    const invalidAppChars = parseWorkspaceDeepLink('', '#/?bridge=sandbox&app=vb-ma-bad%20app!', {
      allowTechMode: true,
    });
    expect(invalidAppChars.miniAppId).toBeUndefined();

    const validApp = parseWorkspaceDeepLink('', '#/?bridge=sandbox&app=vb-ma-auto-dial-2', {
      allowTechMode: true,
    });
    expect(validApp.miniAppId).toBe('vb-ma-auto-dial-2');
  });
});

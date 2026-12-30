// src/core/explorerPreferences.ts
import type { ViewMode } from './graphEngine';
import type { PlatformViewMode } from '../data/schema';

export const EXPLORER_PREFS_STORAGE_KEY = 'vbot-flow-explorer-prefs-v1';
export const ONBOARDING_DISMISSED_KEY = 'vbot-flow-onboarding-dismissed-v1';

export interface SavedExplorerPrefs {
  audienceMode?: ViewMode;
  platformMode?: PlatformViewMode;
  branchId?: string;
}

export interface InitialExplorerStateInput {
  allowTechMode: boolean;
  search: string;
  hash: string;
  savedPrefs?: SavedExplorerPrefs | null;
}

export interface InitialBranchInput {
  allowTechMode: boolean;
  search: string;
  hash: string;
  savedPrefs?: SavedExplorerPrefs | null;
  availableBranchIds: readonly string[];
  defaultBranchId: string;
}

export interface ResolvedInitialExplorerState {
  audienceMode: ViewMode;
  platformMode: PlatformViewMode;
  focusNodeId: string | null;
  selectedNodeId: string | null;
}

function getDefaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadSavedExplorerPrefs(
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage(),
): SavedExplorerPrefs {
  if (!storage) return {};
  try {
    const raw = storage.getItem(EXPLORER_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const prefs: SavedExplorerPrefs = {};
    if (parsed.audienceMode === 'overview' || parsed.audienceMode === 'tech') {
      prefs.audienceMode = parsed.audienceMode;
    }
    if (
      parsed.platformMode === 'ios' ||
      parsed.platformMode === 'android' ||
      parsed.platformMode === 'compare'
    ) {
      prefs.platformMode = parsed.platformMode;
    }
    if (typeof parsed.branchId === 'string' && parsed.branchId.trim()) {
      prefs.branchId = parsed.branchId.trim();
    }
    return prefs;
  } catch {
    return {};
  }
}

export function saveExplorerPrefs(
  prefs: SavedExplorerPrefs,
  storage: Pick<Storage, 'setItem'> | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(EXPLORER_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Bỏ qua lỗi quota hoặc private mode trên trình duyệt
  }
}

export function loadOnboardingDismissed(
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(ONBOARDING_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveOnboardingDismissed(
  dismissed: boolean,
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    if (dismissed) {
      storage.setItem(ONBOARDING_DISMISSED_KEY, '1');
    } else {
      storage.removeItem(ONBOARDING_DISMISSED_KEY);
    }
  } catch {
    // Bỏ qua lỗi trình duyệt chặn storage
  }
}

export function resolveInitialExplorerState(
  input: InitialExplorerStateInput,
): ResolvedInitialExplorerState {
  const getParam = createUrlParamGetter(input.search, input.hash);

  const focusNodeId = sanitizeIdentifier(getParam('focus')) ?? null;
  const selectedNodeId = sanitizeIdentifier(getParam('node')) ?? null;

  if (!input.allowTechMode) {
    return {
      audienceMode: 'overview',
      platformMode: 'compare',
      focusNodeId,
      selectedNodeId,
    };
  }

  const rawMode = getParam('mode');
  const audienceMode: ViewMode =
    rawMode === 'tech' || rawMode === 'overview'
      ? rawMode
      : (input.savedPrefs?.audienceMode ?? 'tech');

  const rawPlatform = getParam('platform');
  const platformMode: PlatformViewMode =
    rawPlatform === 'ios' || rawPlatform === 'android' || rawPlatform === 'compare'
      ? rawPlatform
      : (input.savedPrefs?.platformMode ?? 'compare');

  return {
    audienceMode,
    platformMode,
    focusNodeId,
    selectedNodeId,
  };
}

export function resolveInitialBranchId(input: InitialBranchInput): string {
  if (!input.allowTechMode) {
    return input.defaultBranchId;
  }
  const getParam = createUrlParamGetter(input.search, input.hash);

  const fromUrl = sanitizeIdentifier(getParam('branch'));
  const validSet = new Set(input.availableBranchIds);
  if (fromUrl && validSet.has(fromUrl)) {
    return fromUrl;
  }

  const fromSaved = input.savedPrefs?.branchId?.trim();
  if (fromSaved && validSet.has(fromSaved)) {
    return fromSaved;
  }

  return input.defaultBranchId;
}

export type ThemeMode = 'dark' | 'light';
export type LayoutDirection = 'LR' | 'TB';

export const THEME_STORAGE_KEY = 'vbot-flow-theme-v1';
export const LAYOUT_DIRECTION_STORAGE_KEY = 'vbot-flow-layout-dir-v1';

export function loadSavedTheme(
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage(),
): ThemeMode | null {
  if (!storage) return null;
  try {
    const val = storage.getItem(THEME_STORAGE_KEY);
    return val === 'dark' || val === 'light' ? val : null;
  } catch {
    return null;
  }
}

export function saveTheme(
  theme: ThemeMode,
  storage: Pick<Storage, 'setItem'> | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Bỏ qua lỗi trình duyệt chặn storage
  }
}

export function resolveInitialTheme(
  allowTechMode: boolean,
  savedTheme: ThemeMode | null,
): ThemeMode {
  if (savedTheme === 'dark' || savedTheme === 'light') {
    return savedTheme;
  }
  return allowTechMode ? 'dark' : 'light';
}

export function loadSavedLayoutDirection(
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage(),
): LayoutDirection | null {
  if (!storage) return null;
  try {
    const val = storage.getItem(LAYOUT_DIRECTION_STORAGE_KEY);
    return val === 'LR' || val === 'TB' ? val : null;
  } catch {
    return null;
  }
}

export function saveLayoutDirection(
  direction: LayoutDirection,
  storage: Pick<Storage, 'setItem'> | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(LAYOUT_DIRECTION_STORAGE_KEY, direction);
  } catch {
    // Bỏ qua lỗi trình duyệt chặn storage
  }
}

export type WorkspaceView = 'canvas' | 'miniapp' | 'parity' | 'governance' | 'sdk' | 'codebase';
export type WorkspaceBridgeTab =
  | 'sandbox'
  | 'simulator'
  | 'protocol'
  | 'ui-kit'
  | 'catalog'
  | 'permissions'
  | 'parity'
  | 'tools';
export type WorkspaceCodebaseView = 'navigator' | 'registry';
export type WorkspaceCodebaseTab = 'files' | 'unclassified' | 'playbooks';

export interface WorkspaceDeepLinkState {
  mode: ViewMode;
  platform: PlatformViewMode;
  branchId?: string;
  focusNodeId?: string | null;
  selectedNodeId?: string | null;
  view?: WorkspaceView;
  bridgeTab?: WorkspaceBridgeTab;
  miniAppId?: string;
  componentId?: string;
  govTab?: string;
  sdkTab?: string;
  sdkDetailTab?: string;
  sdkId?: string;
  cbView?: WorkspaceCodebaseView;
  cbTab?: WorkspaceCodebaseTab;
  cbFile?: string;
  cbPlaybook?: string;
}

const VALID_VIEWS = new Set<WorkspaceView>([
  'canvas',
  'miniapp',
  'parity',
  'governance',
  'sdk',
  'codebase',
]);

const VALID_BRIDGE_TABS = new Set<WorkspaceBridgeTab>([
  'sandbox',
  'simulator',
  'protocol',
  'ui-kit',
  'catalog',
  'permissions',
  'parity',
  'tools',
]);

const VALID_GOV_TABS = new Set<string>([
  'dashboard',
  'nodes',
  'workboard',
  'atlas',
  'tracer',
  'diff',
  'health',
  'qa',
]);

const VALID_SDK_TABS = new Set<string>(['catalog', 'releases', 'matrix']);
const VALID_SDK_DETAIL_TABS = new Set<string>(['overview', 'capabilities', 'flows', 'compare']);
const VALID_CB_VIEWS = new Set<WorkspaceCodebaseView>(['navigator', 'registry']);
const VALID_CB_TABS = new Set<WorkspaceCodebaseTab>(['files', 'unclassified', 'playbooks']);

export const KNOWN_DEEPLINK_KEYS: readonly string[] = [
  'focus',
  'node',
  'branch',
  'mode',
  'platform',
  'view',
  'bridge',
  'app',
  'component',
  'gtab',
  'tab',
  'detail',
  'sdk',
  'cbView',
  'cbTab',
  'cbFile',
  'cbPlaybook',
];

export function stripKnownDeepLinkParams(search: string): string {
  const params = new URLSearchParams(search);
  for (const key of KNOWN_DEEPLINK_KEYS) {
    params.delete(key);
  }
  const cleaned = params.toString();
  return cleaned ? `?${cleaned}` : '';
}

const MAX_DEEPLINK_ID_LENGTH = 128;

function sanitizeIdentifier(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: intentionally strips ASCII control chars from deep-link IDs
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned) return undefined;
  return cleaned.slice(0, MAX_DEEPLINK_ID_LENGTH);
}

function sanitizeMiniAppId(raw: string | null | undefined): string | undefined {
  const id = sanitizeIdentifier(raw);
  return id && /^vb-ma-[a-z0-9-]+$/i.test(id) ? id : undefined;
}

function createUrlParamGetter(search: string, hash: string): (key: string) => string | null {
  const searchParams = new URLSearchParams(search);
  const rawHash = hash.replace(/^#/, '');
  const qIdx = rawHash.indexOf('?');
  const hashQuery = qIdx !== -1 ? rawHash.slice(qIdx + 1) : rawHash.replace(/^\/+/, '');
  const hashParams = new URLSearchParams(hashQuery);
  return (key: string) => hashParams.get(key) ?? searchParams.get(key);
}

export function parseWorkspaceDeepLink(
  search: string,
  hash: string,
  options: { allowTechMode: boolean; isMiniAppOnlyMode?: boolean },
): WorkspaceDeepLinkState {
  const getParam = createUrlParamGetter(search, hash);

  if (!options.allowTechMode) {
    const focusNodeId = sanitizeIdentifier(getParam('focus')) ?? null;
    const selectedNodeId = sanitizeIdentifier(getParam('node')) ?? null;
    return {
      mode: 'overview',
      platform: 'compare',
      focusNodeId,
      selectedNodeId,
      view: 'canvas',
    };
  }

  const rawBridge = getParam('bridge')?.trim() ?? '';
  const validBridge = VALID_BRIDGE_TABS.has(rawBridge as WorkspaceBridgeTab)
    ? (rawBridge as WorkspaceBridgeTab)
    : undefined;
  const miniAppId = sanitizeMiniAppId(getParam('app'));
  const componentId = sanitizeIdentifier(getParam('component'));

  if (options.isMiniAppOnlyMode) {
    return {
      mode: 'tech',
      platform: 'compare',
      focusNodeId: null,
      selectedNodeId: null,
      view: 'miniapp',
      bridgeTab: validBridge ?? 'sandbox',
      ...(miniAppId ? { miniAppId } : {}),
      ...(componentId ? { componentId } : {}),
    };
  }

  const focusNodeId = sanitizeIdentifier(getParam('focus')) ?? null;
  const selectedNodeId = sanitizeIdentifier(getParam('node')) ?? null;
  const branchId = sanitizeIdentifier(getParam('branch'));

  const rawMode = getParam('mode');
  const mode: ViewMode = rawMode === 'overview' || rawMode === 'tech' ? rawMode : 'tech';

  const rawPlatform = getParam('platform');
  const platform: PlatformViewMode =
    rawPlatform === 'ios' || rawPlatform === 'android' || rawPlatform === 'compare'
      ? rawPlatform
      : 'compare';

  const rawView = getParam('view')?.trim() ?? '';
  let view: WorkspaceView = 'canvas';
  if (validBridge) {
    view = 'miniapp';
  } else if (VALID_VIEWS.has(rawView as WorkspaceView)) {
    view = rawView as WorkspaceView;
  }

  const state: WorkspaceDeepLinkState = {
    mode,
    platform,
    ...(branchId ? { branchId } : {}),
    focusNodeId,
    selectedNodeId,
    view,
  };

  if (view === 'miniapp') {
    state.bridgeTab = validBridge ?? 'sandbox';
    if (miniAppId) state.miniAppId = miniAppId;
    if (componentId) state.componentId = componentId;
  } else if (view === 'governance') {
    const rawGovTab = getParam('gtab')?.trim() ?? '';
    state.govTab = VALID_GOV_TABS.has(rawGovTab) ? rawGovTab : 'dashboard';
  } else if (view === 'sdk') {
    const rawSdkTab = getParam('tab')?.trim() ?? '';
    const rawSdkDetail = getParam('detail')?.trim() ?? '';
    const sdkId = sanitizeIdentifier(getParam('sdk'));
    state.sdkTab = VALID_SDK_TABS.has(rawSdkTab) ? rawSdkTab : 'catalog';
    state.sdkDetailTab = VALID_SDK_DETAIL_TABS.has(rawSdkDetail) ? rawSdkDetail : 'overview';
    if (sdkId) state.sdkId = sdkId;
  } else if (view === 'codebase') {
    const rawCbView = getParam('cbView')?.trim() ?? '';
    const rawCbTab = getParam('cbTab')?.trim() ?? '';
    const cbFile = sanitizeIdentifier(getParam('cbFile'));
    const cbPlaybook = sanitizeIdentifier(getParam('cbPlaybook'));
    const validCbTab = VALID_CB_TABS.has(rawCbTab as WorkspaceCodebaseTab)
      ? (rawCbTab as WorkspaceCodebaseTab)
      : undefined;
    const hasRegistryItems = Boolean(validCbTab || cbFile || cbPlaybook);
    if (VALID_CB_VIEWS.has(rawCbView as WorkspaceCodebaseView)) {
      state.cbView = rawCbView as WorkspaceCodebaseView;
    } else {
      state.cbView = hasRegistryItems ? 'registry' : 'navigator';
    }
    if (validCbTab) state.cbTab = validCbTab;
    if (cbFile) state.cbFile = cbFile;
    if (cbPlaybook) state.cbPlaybook = cbPlaybook;
  }

  return state;
}

export function serializeWorkspaceDeepLink(
  state: WorkspaceDeepLinkState,
  options: { allowTechMode: boolean; isMiniAppOnlyMode?: boolean; includeBranch?: boolean },
): URLSearchParams {
  const params = new URLSearchParams();

  if (!options.allowTechMode) {
    const focus = sanitizeIdentifier(state.focusNodeId);
    const node = sanitizeIdentifier(state.selectedNodeId);
    if (focus) params.set('focus', focus);
    if (node) params.set('node', node);
    return params;
  }

  if (options.isMiniAppOnlyMode) {
    const tab =
      state.bridgeTab && VALID_BRIDGE_TABS.has(state.bridgeTab) ? state.bridgeTab : undefined;
    if (tab && tab !== 'sandbox') {
      params.set('bridge', tab);
    }
    const appId = sanitizeMiniAppId(state.miniAppId);
    if (appId) {
      params.set('app', appId);
    }
    const componentId = sanitizeIdentifier(state.componentId);
    if (componentId) {
      params.set('component', componentId);
    }
    return params;
  }

  const focus = sanitizeIdentifier(state.focusNodeId);
  const node = sanitizeIdentifier(state.selectedNodeId);
  if (focus) params.set('focus', focus);
  if (node) params.set('node', node);

  if (options.includeBranch) {
    const branchId = sanitizeIdentifier(state.branchId);
    if (branchId) params.set('branch', branchId);
  }

  const mode: ViewMode = state.mode === 'overview' ? 'overview' : 'tech';
  params.set('mode', mode);

  if (mode === 'tech') {
    const platform: PlatformViewMode =
      state.platform === 'ios' || state.platform === 'android' || state.platform === 'compare'
        ? state.platform
        : 'compare';
    params.set('platform', platform);

    const view: WorkspaceView =
      state.view && VALID_VIEWS.has(state.view) ? state.view : 'canvas';

    if (view === 'miniapp') {
      const bridgeTab =
        state.bridgeTab && VALID_BRIDGE_TABS.has(state.bridgeTab) ? state.bridgeTab : 'sandbox';
      params.set('bridge', bridgeTab);
      const appId = sanitizeMiniAppId(state.miniAppId);
      if (appId) params.set('app', appId);
      const componentId = sanitizeIdentifier(state.componentId);
      if (componentId) params.set('component', componentId);
    } else if (view === 'parity') {
      params.set('view', 'parity');
    } else if (view === 'governance') {
      params.set('view', 'governance');
      const govTab = state.govTab && VALID_GOV_TABS.has(state.govTab) ? state.govTab : 'dashboard';
      params.set('gtab', govTab);
    } else if (view === 'sdk') {
      params.set('view', 'sdk');
      const sdkTab = state.sdkTab && VALID_SDK_TABS.has(state.sdkTab) ? state.sdkTab : 'catalog';
      params.set('tab', sdkTab);
      const sdkDetailTab =
        state.sdkDetailTab && VALID_SDK_DETAIL_TABS.has(state.sdkDetailTab)
          ? state.sdkDetailTab
          : 'overview';
      if (sdkDetailTab !== 'overview') {
        params.set('detail', sdkDetailTab);
      }
      const sdkId = sanitizeIdentifier(state.sdkId);
      if (sdkId) params.set('sdk', sdkId);
    } else if (view === 'codebase') {
      params.set('view', 'codebase');
      const cbView =
        state.cbView && VALID_CB_VIEWS.has(state.cbView) ? state.cbView : undefined;
      if (cbView) params.set('cbView', cbView);
      const cbTab = state.cbTab && VALID_CB_TABS.has(state.cbTab) ? state.cbTab : undefined;
      if (cbTab) params.set('cbTab', cbTab);
      const cbFile = sanitizeIdentifier(state.cbFile);
      if (cbFile) params.set('cbFile', cbFile);
      const cbPlaybook = sanitizeIdentifier(state.cbPlaybook);
      if (cbPlaybook) params.set('cbPlaybook', cbPlaybook);
    }
  }

  return params;
}

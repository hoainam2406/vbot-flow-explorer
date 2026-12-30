// src/composables/useWorkspaceUrlSync.ts
import { watch, type Ref } from 'vue';
import type { CodebaseLaunchContext } from '../components/CodebaseNavigatorModal.vue';
import type { GovernanceHubTab } from '../components/GovernanceHubModal.vue';
import type { MiniAppBridgeLaunchContext } from '../components/MiniAppBridgeModal.vue';
import type {
  SdkDetailSubTab,
  SdkManagerLaunchContext,
  SdkManagerTab,
} from '../components/SdkManagerModal.vue';
import {
  loadSavedExplorerPrefs,
  loadSavedLayoutDirection,
  parseWorkspaceDeepLink,
  resolveInitialExplorerState,
  saveExplorerPrefs,
  saveLayoutDirection,
  serializeWorkspaceDeepLink,
  stripKnownDeepLinkParams,
  type WorkspaceCodebaseTab,
  type WorkspaceCodebaseView,
  type WorkspaceView,
} from '../core/explorerPreferences';
import { isVisibleForMode, isVisibleForPlatform } from '../core/graphEngine';
import type { FlowExplorerState } from './useFlowExplorer';
import { VALID_MINI_APP_TABS } from './useMiniAppWorkspace';

export interface UseWorkspaceUrlSyncOptions {
  allowTechMode: boolean;
  explorer: FlowExplorerState;
  isMiniAppOnlyMode: Readonly<Ref<boolean>>;
  hydrated: Ref<boolean>;
  branchCount: number;
  miniAppModalOpen: Ref<boolean>;
  miniAppLaunchContext: Ref<MiniAppBridgeLaunchContext | null>;
  parityOpen: Readonly<Ref<boolean>>;
  governanceOpen: Readonly<Ref<boolean>>;
  governanceTab: Readonly<Ref<GovernanceHubTab>>;
  sdkManagerOpen: Readonly<Ref<boolean>>;
  sdkManagerTab: Readonly<Ref<SdkManagerTab>>;
  sdkDetailTab: Readonly<Ref<SdkDetailSubTab>>;
  sdkSelectedId: Readonly<Ref<string>>;
  codebaseNavigatorOpen: Readonly<Ref<boolean>>;
  codebaseLaunchContext: Readonly<Ref<CodebaseLaunchContext | null>>;
  openMiniAppBridge: (context?: MiniAppBridgeLaunchContext) => void;
  openParity: () => void;
  openGovernance: (tab?: GovernanceHubTab) => void;
  openSdkManager: (context?: SdkManagerLaunchContext) => void;
  openCodebaseNavigator: (context?: CodebaseLaunchContext) => void;
}

export function useWorkspaceUrlSync(options: UseWorkspaceUrlSyncOptions) {
  const { allowTechMode, explorer, isMiniAppOnlyMode, hydrated } = options;

  const applyMiniAppStandaloneInitialState = () => {
    explorer.setAudienceMode('tech');
    explorer.setPlatformMode('compare');

    const parsed = parseWorkspaceDeepLink(window.location.search, window.location.hash, {
      allowTechMode,
      isMiniAppOnlyMode: true,
    });
    const validTab =
      parsed.bridgeTab && VALID_MINI_APP_TABS.has(parsed.bridgeTab) ? parsed.bridgeTab : 'sandbox';

    options.miniAppLaunchContext.value = {
      tab: validTab,
      ...(parsed.miniAppId ? { miniAppId: parsed.miniAppId } : {}),
      ...(parsed.componentId ? { componentId: parsed.componentId } : {}),
    };
    options.miniAppModalOpen.value = true;
    hydrated.value = true;
  };

  const applyInitialDeepLink = () => {
    if (allowTechMode && isMiniAppOnlyMode.value) {
      applyMiniAppStandaloneInitialState();
      return;
    }

    const savedDir = loadSavedLayoutDirection();
    if (savedDir) {
      explorer.setLayoutDirection(savedDir);
    }

    const initial = resolveInitialExplorerState({
      allowTechMode,
      search: window.location.search,
      hash: window.location.hash,
      savedPrefs: allowTechMode ? loadSavedExplorerPrefs() : null,
    });

    if (allowTechMode) {
      explorer.setAudienceMode(initial.audienceMode);
      explorer.setPlatformMode(initial.platformMode);

      const deepLink = parseWorkspaceDeepLink(window.location.search, window.location.hash, {
        allowTechMode,
        isMiniAppOnlyMode: false,
      });

      if (
        deepLink.view === 'miniapp' &&
        deepLink.bridgeTab &&
        VALID_MINI_APP_TABS.has(deepLink.bridgeTab)
      ) {
        explorer.setAudienceMode('tech');
        options.openMiniAppBridge({
          tab: deepLink.bridgeTab,
          ...(deepLink.miniAppId ? { miniAppId: deepLink.miniAppId } : {}),
          ...(deepLink.componentId ? { componentId: deepLink.componentId } : {}),
        });
      } else if (deepLink.view === 'parity') {
        options.openParity();
      } else if (deepLink.view === 'governance') {
        options.openGovernance((deepLink.govTab as GovernanceHubTab) ?? 'dashboard');
      } else if (deepLink.view === 'sdk') {
        options.openSdkManager({
          tab: (deepLink.sdkTab as SdkManagerTab) ?? 'catalog',
          detailTab: (deepLink.sdkDetailTab as SdkDetailSubTab) ?? 'overview',
          sdkId: deepLink.sdkId,
        });
      } else if (deepLink.view === 'codebase') {
        options.openCodebaseNavigator({
          cbView: deepLink.cbView as WorkspaceCodebaseView | undefined,
          cbTab: deepLink.cbTab as WorkspaceCodebaseTab | undefined,
          cbFile: deepLink.cbFile,
          cbPlaybook: deepLink.cbPlaybook,
        });
      }
    }

    if (initial.focusNodeId) {
      const focusNode = explorer.findNode(initial.focusNodeId);
      if (
        focusNode &&
        isVisibleForMode(focusNode.audience, explorer.audienceMode.value) &&
        isVisibleForPlatform(
          focusNode.platforms,
          explorer.audienceMode.value,
          explorer.platformMode.value,
        )
      ) {
        explorer.setFocusRoot(initial.focusNodeId);
      }
    }

    if (initial.selectedNodeId) {
      const targetNode = explorer.findNode(initial.selectedNodeId);
      if (
        targetNode &&
        isVisibleForMode(targetNode.audience, explorer.audienceMode.value) &&
        isVisibleForPlatform(
          targetNode.platforms,
          explorer.audienceMode.value,
          explorer.platformMode.value,
        )
      ) {
        explorer.jumpToNode(initial.selectedNodeId, { recordHistory: false });
      }
    }

    hydrated.value = true;
  };

  const syncStateToUrl = () => {
    let activeView: WorkspaceView = 'canvas';
    if (allowTechMode) {
      if (isMiniAppOnlyMode.value || options.miniAppModalOpen.value) {
        activeView = 'miniapp';
      } else if (options.parityOpen.value) {
        activeView = 'parity';
      } else if (options.governanceOpen.value) {
        activeView = 'governance';
      } else if (options.sdkManagerOpen.value) {
        activeView = 'sdk';
      } else if (options.codebaseNavigatorOpen.value) {
        activeView = 'codebase';
      }
    }

    const params = serializeWorkspaceDeepLink(
      {
        mode: explorer.audienceMode.value,
        platform: explorer.platformMode.value,
        branchId: explorer.activeBranchId.value,
        focusNodeId: explorer.focusRootId.value,
        selectedNodeId: explorer.selectedNodeId.value,
        view: activeView,
        ...(allowTechMode
          ? {
              bridgeTab: options.miniAppLaunchContext.value?.tab ?? 'sandbox',
              miniAppId: options.miniAppLaunchContext.value?.miniAppId,
              componentId: options.miniAppLaunchContext.value?.componentId,
              govTab: options.governanceTab.value,
              sdkTab: options.sdkManagerTab.value,
              sdkDetailTab: options.sdkDetailTab.value,
              sdkId: options.sdkSelectedId.value || undefined,
              cbView: options.codebaseLaunchContext.value?.cbView,
              cbTab: options.codebaseLaunchContext.value?.cbTab,
              cbFile: options.codebaseLaunchContext.value?.cbFile,
              cbPlaybook: options.codebaseLaunchContext.value?.cbPlaybook,
            }
          : {}),
      },
      {
        allowTechMode,
        isMiniAppOnlyMode: isMiniAppOnlyMode.value,
        includeBranch: allowTechMode && options.branchCount > 1,
      },
    );
    const qs = params.toString();
    const cleanedSearch = stripKnownDeepLinkParams(window.location.search);
    const base = window.location.pathname + cleanedSearch;
    const nextHash = qs ? `#/?${qs}` : '';
    const target = `${base}${nextHash}`;
    const current = window.location.pathname + window.location.search + window.location.hash;
    if (current !== target) {
      window.history.replaceState(null, '', target);
    }
  };

  const setupUrlSyncWatchers = () => {
    watch(
      [
        () => isMiniAppOnlyMode.value,
        () => explorer.activeBranchId.value,
        () => explorer.focusRootId.value,
        () => explorer.selectedNodeId.value,
        () => explorer.audienceMode.value,
        () => explorer.platformMode.value,
        () => options.miniAppModalOpen.value,
        () => options.miniAppLaunchContext.value,
        () => options.parityOpen.value,
        () => options.governanceOpen.value,
        () => options.governanceTab.value,
        () => options.sdkManagerOpen.value,
        () => options.sdkManagerTab.value,
        () => options.sdkDetailTab.value,
        () => options.sdkSelectedId.value,
        () => options.codebaseNavigatorOpen.value,
        () => options.codebaseLaunchContext.value,
      ],
      () => {
        if (!hydrated.value) return;
        syncStateToUrl();
        if (allowTechMode && !isMiniAppOnlyMode.value) {
          saveExplorerPrefs({
            audienceMode: explorer.audienceMode.value,
            platformMode: explorer.platformMode.value,
            branchId: explorer.activeBranchId.value,
          });
        }
      },
    );

    watch(
      () => explorer.layoutDirection.value,
      (dir) => {
        if (!hydrated.value) return;
        saveLayoutDirection(dir);
      },
    );
  };

  return {
    applyInitialDeepLink,
    syncStateToUrl,
    setupUrlSyncWatchers,
  };
}

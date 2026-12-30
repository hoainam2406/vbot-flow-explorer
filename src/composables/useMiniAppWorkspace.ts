// src/composables/useMiniAppWorkspace.ts
import { ref, type Ref } from 'vue';
import type { MiniAppBridgeLaunchContext } from '../components/MiniAppBridgeModal.vue';
import type { MiniAppRegistryFile } from '../data/miniAppRegistrySchema';
import type { MiniAppUiCatalogFile } from '../data/miniAppUiSchema';

export const VALID_MINI_APP_TABS = new Set<NonNullable<MiniAppBridgeLaunchContext['tab']>>([
  'sandbox',
  'simulator',
  'protocol',
  'ui-kit',
  'catalog',
  'permissions',
  'parity',
  'tools',
]);

export interface UseMiniAppWorkspaceOptions {
  isMiniAppOnlyMode: Readonly<Ref<boolean>>;
  hydrated: Readonly<Ref<boolean>>;
  onBeforeOpen?: () => void;
  onSyncUrl?: () => void;
}

export function useMiniAppWorkspace(options: UseMiniAppWorkspaceOptions) {
  const miniAppModalOpen = ref(false);
  const miniAppLaunchContext = ref<MiniAppBridgeLaunchContext | null>(null);
  const miniAppActiveRegistry = ref<MiniAppRegistryFile | null>(null);
  const miniAppUiCatalogRef = ref<MiniAppUiCatalogFile | null>(null);
  let miniAppRegistriesLoaded = false;

  const loadMiniAppWorkspaceRegistries = async () => {
    if (!__ENABLE_TECH_MODE__ || miniAppRegistriesLoaded) return;
    miniAppRegistriesLoaded = true;
    try {
      const [{ miniAppRegistry }, { miniAppUiCatalog }, { loadMiniAppRegistryDraft }] =
        await Promise.all([
          import('virtual:miniapp-registry'),
          import('virtual:miniapp-ui-catalog'),
          import('../core/miniAppRegistryStore'),
        ]);
      if (!miniAppActiveRegistry.value) {
        miniAppActiveRegistry.value = loadMiniAppRegistryDraft() ?? miniAppRegistry ?? null;
      }
      miniAppUiCatalogRef.value = miniAppUiCatalog ?? null;
    } catch {
      miniAppRegistriesLoaded = false;
    }
  };

  const openMiniAppBridge = (context?: MiniAppBridgeLaunchContext) => {
    if (!__ENABLE_TECH_MODE__) return;
    void loadMiniAppWorkspaceRegistries();
    options.onBeforeOpen?.();
    miniAppLaunchContext.value = context ?? null;
    miniAppModalOpen.value = true;
  };

  const handleMiniAppContextChange = (ctx: MiniAppBridgeLaunchContext) => {
    if (!options.isMiniAppOnlyMode.value && !miniAppModalOpen.value) return;
    const prev = miniAppLaunchContext.value;
    if (
      prev &&
      prev.tab === ctx.tab &&
      prev.miniAppId === ctx.miniAppId &&
      prev.componentId === ctx.componentId &&
      prev.flowId === ctx.flowId &&
      prev.subFlowId === ctx.subFlowId
    ) {
      return;
    }
    miniAppLaunchContext.value = ctx;
    if (options.hydrated.value) {
      options.onSyncUrl?.();
    }
  };

  return {
    miniAppModalOpen,
    miniAppLaunchContext,
    miniAppActiveRegistry,
    miniAppUiCatalogRef,
    loadMiniAppWorkspaceRegistries,
    openMiniAppBridge,
    handleMiniAppContextChange,
  };
}

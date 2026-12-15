<script lang="ts">
  import { onMount, type Component } from 'svelte';
  import { ModeWatcher, setMode } from 'mode-watcher';
  import { Toaster } from '$lib/components/ui/sonner/index.js';
  import * as Tooltip from '$lib/components/ui/tooltip/index.js';
  import {
    emitReady,
    isAllowedHostEvent,
    MA_UI_BRIDGE_CHANNEL,
    type SandboxThemeMode,
    type StageLayout,
  } from './bridge';
  import {
    DEMO_COMPONENT_GROUPS,
    SUPPORTED_DEMO_IDS,
    type DemoGroupKey,
  } from './demos/registry';

  type DemoComponentType = Component<{ componentId: string; props: Record<string, unknown> }>;

  let componentId = $state<string>('button');
  let propsState = $state<Record<string, unknown>>({});
  let theme = $state<SandboxThemeMode>('light');
  let stageLayout = $state<StageLayout>('centered');
  let activeGroupComponent = $state<DemoComponentType | null>(null);
  let loadedGroupKey = $state<DemoGroupKey | null>(null);

  async function ensureDemoGroupLoaded(id: string) {
    const groupKey = DEMO_COMPONENT_GROUPS[id];
    if (!groupKey) {
      activeGroupComponent = null;
      loadedGroupKey = null;
      return;
    }
    if (loadedGroupKey === groupKey && activeGroupComponent) return;

    let mod: { default: DemoComponentType };
    switch (groupKey) {
      case 'core':
        mod = await import('./demos/CoreDemos.svelte');
        break;
      case 'actions':
        mod = await import('./demos/ActionFeedbackDemos.svelte');
        break;
      case 'forms':
        mod = await import('./demos/FormInputDemos.svelte');
        break;
      case 'selection':
        mod = await import('./demos/SelectionDateTimeDemos.svelte');
        break;
      case 'overlays':
        mod = await import('./demos/OverlayDemos.svelte');
        break;
      case 'layout':
        mod = await import('./demos/LayoutDisplayNavDemos.svelte');
        break;
    }
    loadedGroupKey = groupKey;
    activeGroupComponent = mod.default;
  }

  function applyTheme(nextTheme: SandboxThemeMode) {
    theme = nextTheme;
    setMode(nextTheme);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', nextTheme === 'dark');
      document.documentElement.style.colorScheme = nextTheme;
    }
  }

  $effect(() => {
    void ensureDemoGroupLoaded(componentId);
  });

  onMount(() => {
    applyTheme(theme);
    const handler = (event: MessageEvent) => {
      if (!isAllowedHostEvent(event)) return;
      const data = event.data as Record<string, unknown> | null;
      if (!data || data.channel !== MA_UI_BRIDGE_CHANNEL) return;
      if (data.type === 'MA_UI_SELECT') {
        componentId = String(data.componentId || 'button');
        propsState = (data.props as Record<string, unknown>) || {};
        applyTheme(data.theme === 'dark' ? 'dark' : 'light');
        stageLayout = (data.stageLayout as StageLayout) || 'centered';
      } else if (data.type === 'MA_UI_UPDATE_PROPS') {
        propsState = { ...propsState, ...((data.props as Record<string, unknown>) || {}) };
      } else if (data.type === 'MA_UI_SET_THEME') {
        applyTheme(data.theme === 'dark' ? 'dark' : 'light');
      }
    };
    window.addEventListener('message', handler);
    emitReady('1.8.3', SUPPORTED_DEMO_IDS);
    return () => window.removeEventListener('message', handler);
  });
</script>

<ModeWatcher
  defaultMode="light"
  track={false}
  disableTransitions={false}
  synchronousModeChanges={true}
  disableHeadScriptInjection={true}
/>
<Toaster />

<Tooltip.Provider>
  {#if activeGroupComponent}
    {@const ActiveDemo = activeGroupComponent}
    {#if stageLayout === 'mobile_page'}
      <div class="bg-background text-foreground min-h-screen w-full">
        <ActiveDemo {componentId} props={propsState} />
      </div>
    {:else if stageLayout === 'padded_list'}
      <div class="bg-background text-foreground min-h-screen w-full p-4">
        <div class="mx-auto w-full max-w-md">
          <ActiveDemo {componentId} props={propsState} />
        </div>
      </div>
    {:else}
      <div class="bg-background text-foreground flex min-h-screen w-full items-center justify-center p-5">
        <ActiveDemo {componentId} props={propsState} />
      </div>
    {/if}
  {:else}
    <div class="bg-background text-muted-foreground flex min-h-screen w-full items-center justify-center p-5 text-xs">
      Đang tải component "{componentId}"...
    </div>
  {/if}
</Tooltip.Provider>

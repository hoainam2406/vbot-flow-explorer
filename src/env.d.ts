// src/env.d.ts
/// <reference types="vite/client" />

declare const __ENABLE_TECH_MODE__: boolean;
declare const __BUILD_TARGET__: 'public' | 'internal';
declare const __ADMIN_PASSCODE_HASH__: string;

declare module 'virtual:flow-dataset' {
  import type { MergedFlowDataset } from './data/schema';
  const dataset: MergedFlowDataset;
  export default dataset;
}

declare module 'virtual:flow-branches' {
  import type { FlowBranchInfo, MergedFlowDataset } from './data/schema';
  export const defaultBranchId: string;
  export const branches: FlowBranchInfo[];
  export function loadBranchDataset(branchId: string): Promise<MergedFlowDataset>;
}

declare module 'virtual:sdk-registry' {
  import type { SdkRegistryFile } from './data/sdkSchema';
  export const defaultSdkRegistry: SdkRegistryFile | null;
  export function loadBranchSdkRegistry(branchId: string): Promise<SdkRegistryFile | null>;
}

declare module 'virtual:codebase-registry' {
  import type { CodebaseRegistryFile } from './data/codebaseSchema';
  export const defaultCodebaseRegistry: CodebaseRegistryFile | null;
  export function loadBranchCodebaseRegistry(
    branchId: string,
  ): Promise<CodebaseRegistryFile | null>;
}

declare module 'virtual:miniapp-ui-catalog' {
  import type { MiniAppUiCatalogFile } from './data/miniAppUiSchema';
  export const miniAppUiCatalog: MiniAppUiCatalogFile | null;
}

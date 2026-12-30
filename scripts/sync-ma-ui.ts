// scripts/sync-ma-ui.ts
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  validateMiniAppUiCatalog,
  type MiniAppUiCatalogFile,
  type MiniAppUiComponentEntry,
} from '../src/data/miniAppUiSchema';
import { DEMO_COMPONENT_GROUPS } from '../tooling/ma-ui-sandbox/src/demos/registry';
import { MA_UI_CATEGORIES, MA_UI_CURATED_META } from './maUiMetadata';

const args = process.argv.slice(2);
const catalogOnly = args.includes('--catalog-only');

const rootDir = process.cwd();
const vbMaUiDir = path.resolve(
  rootDir,
  process.env.VB_MA_UI_DIR || '../vb-ma-ui',
);

if (!fs.existsSync(path.join(vbMaUiDir, 'package.json'))) {
  console.error(`❌ Không tìm thấy repo vb-ma-ui tại: ${vbMaUiDir}`);
  process.exit(1);
}

const pkg = JSON.parse(
  fs.readFileSync(path.join(vbMaUiDir, 'package.json'), 'utf8'),
) as { name: string; version: string };

const libDir = path.join(vbMaUiDir, 'src', 'lib');
const uiDir = path.join(libDir, 'components', 'ui');

const CORE_FOLDERS = [
  'header',
  'pull-to-refresh',
  'load-more',
  'center-loading',
  'empty-state',
  'error-state',
] as const;

function parseExportSymbols(rawCode: string): string[] {
  const symbols = new Set<string>();

  // Match `export { a, b as c, type Foo }`
  const blockRe = /export\s*\{([^}]+)\}/g;
  for (let match = blockRe.exec(rawCode); match !== null; match = blockRe.exec(rawCode)) {
    const inner = match[1];
    for (const part of inner.split(',')) {
      const cleaned = part
        .replace(/\/\/[^\n]*/g, '')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .trim();
      if (!cleaned) continue;
      if (cleaned.startsWith('type ')) continue;
      const asMatch = /\bas\s+([A-Za-z_$][\w$]*)$/.exec(cleaned);
      const name = (asMatch ? asMatch[1] : cleaned).trim();
      if (/^[A-Za-z_$][\w$]*$/.test(name)) {
        symbols.add(name);
      }
    }
  }

  // Match `export function foo` / `export const bar`
  const declRe = /export\s+(?:async\s+)?(?:function|const|let)\s+([A-Za-z_$][\w$]*)/g;
  for (let match = declRe.exec(rawCode); match !== null; match = declRe.exec(rawCode)) {
    symbols.add(match[1]);
  }

  return [...symbols];
}

function collectSourceFilesAndDeps(
  dirPath: string,
  extraRelFiles: string[] = [],
): { sourceFiles: string[]; dependencies: string[] } {
  const files = fs
    .readdirSync(dirPath)
    .filter((f) => f.endsWith('.svelte') || f.endsWith('.ts'))
    .sort()
    .map((f) => path.relative(vbMaUiDir, path.join(dirPath, f)).replace(/\\/g, '/'));

  for (const extra of extraRelFiles) {
    if (!files.includes(extra)) files.push(extra);
  }

  const deps = new Set<string>();
  const importRe = /from\s+["']([^"']+)["']/g;
  for (const rel of files) {
    const abs = path.join(vbMaUiDir, rel);
    if (!fs.existsSync(abs)) continue;
    const content = fs.readFileSync(abs, 'utf8');
    for (let m = importRe.exec(content); m !== null; m = importRe.exec(content)) {
      const spec = m[1];
      if (spec.startsWith('.') || spec.startsWith('$lib')) continue;
      if (spec.startsWith('@lucide/svelte') || spec.startsWith('lucide-svelte')) {
        deps.add('@lucide/svelte');
      } else if (spec.startsWith('@')) {
        const parts = spec.split('/');
        deps.add(parts.slice(0, 2).join('/'));
      } else {
        deps.add(spec.split('/')[0]);
      }
    }
  }

  return {
    sourceFiles: files,
    dependencies: [...deps].sort(),
  };
}

const discoveredUiIds = fs
  .readdirSync(uiDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

const discoveredIds = [...CORE_FOLDERS, ...discoveredUiIds];
const discoveredSet = new Set(discoveredIds);
const metaIds = Object.keys(MA_UI_CURATED_META);
const demoIds = Object.keys(DEMO_COMPONENT_GROUPS);

const driftErrors: string[] = [];
for (const id of discoveredIds) {
  if (!MA_UI_CURATED_META[id]) {
    driftErrors.push(`Component mới "${id}" trong vb-ma-ui chưa có metadata trong scripts/maUiMetadata.ts`);
  }
  if (!DEMO_COMPONENT_GROUPS[id]) {
    driftErrors.push(`Component mới "${id}" trong vb-ma-ui chưa có demo trong tooling/ma-ui-sandbox/src/demos/registry.ts`);
  }
}
for (const id of metaIds) {
  if (!discoveredSet.has(id)) {
    driftErrors.push(`Metadata thừa "${id}" trong scripts/maUiMetadata.ts (không còn tồn tại trong vb-ma-ui)`);
  }
}
for (const id of demoIds) {
  if (!discoveredSet.has(id)) {
    driftErrors.push(`Demo registry thừa "${id}" trong tooling/ma-ui-sandbox/src/demos/registry.ts`);
  }
}

if (driftErrors.length > 0) {
  console.error('❌ PHÁT HIỆN LỆCH ĐỒNG BỘ GIỮA vb-ma-ui VÀ EXPLORER:');
  for (const err of driftErrors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

const components: MiniAppUiComponentEntry[] = [];

for (const coreId of CORE_FOLDERS) {
  const meta = MA_UI_CURATED_META[coreId];
  const folder = path.join(libDir, coreId);
  const extraFiles = coreId === 'header' ? ['src/lib/stores/header.svelte.ts'] : [];
  const { sourceFiles, dependencies } = collectSourceFilesAndDeps(folder, extraFiles);

  let exportsList: string[] = [meta.name];
  if (coreId === 'header') {
    const storeCode = fs.readFileSync(path.join(libDir, 'stores', 'header.svelte.ts'), 'utf8');
    exportsList = ['Header', ...parseExportSymbols(storeCode)];
  } else {
    const idxFile = path.join(folder, 'index.ts');
    if (fs.existsSync(idxFile)) {
      const parsed = parseExportSymbols(fs.readFileSync(idxFile, 'utf8'));
      if (parsed.length > 0) exportsList = parsed;
    }
  }

  components.push({
    id: coreId,
    name: meta.name,
    category: meta.category,
    origin: meta.origin,
    stageLayout: meta.stageLayout,
    description: meta.description,
    importPath: '@vbotma/ui',
    importStyle: meta.importStyle ?? 'named',
    exports: [...new Set(exportsList)],
    sourceFiles,
    dependencies,
    controls: meta.controls ?? [],
    presets: meta.presets ?? [],
    propsTable: meta.propsTable ?? [],
    ...(meta.notes ? { notes: meta.notes } : {}),
  });
}

for (const uiId of discoveredUiIds) {
  const meta = MA_UI_CURATED_META[uiId];
  const folder = path.join(uiDir, uiId);
  const { sourceFiles, dependencies } = collectSourceFilesAndDeps(folder);
  const idxPath = path.join(folder, 'index.ts');
  const rawIndex = fs.existsSync(idxPath) ? fs.readFileSync(idxPath, 'utf8') : '';
  const parsedExports = parseExportSymbols(rawIndex);
  const exportsList = parsedExports.length > 0 ? parsedExports : [meta.name];

  components.push({
    id: uiId,
    name: meta.name,
    category: meta.category,
    origin: meta.origin,
    stageLayout: meta.stageLayout,
    description: meta.description,
    importPath: `@vbotma/ui/components/ui/${uiId}/index.js`,
    importStyle: meta.importStyle ?? 'named',
    exports: exportsList,
    sourceFiles,
    dependencies,
    controls: meta.controls ?? [],
    presets: meta.presets ?? [],
    propsTable: meta.propsTable ?? [],
    ...(meta.notes ? { notes: meta.notes } : {}),
  });
}

const catalog: MiniAppUiCatalogFile = {
  schemaVersion: 1,
  packageName: pkg.name,
  version: pkg.version,
  syncedAt: new Date().toISOString().slice(0, 10),
  repoName: 'VBotDevTeam/vb-ma-ui',
  installSnippet: `// package.json (pnpm v9+ bắt buộc whitelist build script)\n"dependencies": {\n  "@vbotma/ui": "github:VBotDevTeam/vb-ma-ui#v${pkg.version}"\n},\n"pnpm": {\n  "onlyBuiltDependencies": ["@vbotma/ui", "@vbotma/sdk"]\n}`,
  cssSetupSnippet: `/* src/routes/layout.css (Tailwind CSS v4) */\n@source "../../node_modules/@vbotma/ui/dist";`,
  categories: MA_UI_CATEGORIES,
  components,
};

const validated = validateMiniAppUiCatalog(catalog);
if (!validated.ok) {
  console.error('❌ Catalog sau khi đồng bộ không hợp lệ:');
  for (const err of validated.errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

const outCatalogPath = path.join(rootDir, 'data', 'miniapp-ui-catalog.json');
fs.writeFileSync(outCatalogPath, JSON.stringify(validated.data, null, 2) + '\n', 'utf8');
console.log(
  `✅ Đã đồng bộ ${validated.data.components.length} component từ ${pkg.name}@${pkg.version} → data/miniapp-ui-catalog.json`,
);

if (!catalogOnly) {
  console.log('🔨 Đang build Svelte 5 Live Sandbox (public/internal-ma-ui-sandbox)...');
  execFileSync('pnpm', ['--dir', 'tooling/ma-ui-sandbox', 'build'], {
    cwd: rootDir,
    stdio: 'inherit',
  });
  console.log('✅ Đã cập nhật bundle preview tại public/internal-ma-ui-sandbox/');
}

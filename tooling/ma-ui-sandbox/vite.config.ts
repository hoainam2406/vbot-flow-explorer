import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const vbMaUiRoot = path.resolve(
  __dirname,
  process.env.VB_MA_UI_DIR || '../../../vb-ma-ui',
);

if (!fs.existsSync(path.join(vbMaUiRoot, 'src', 'lib'))) {
  throw new Error(
    `Không tìm thấy repo vb-ma-ui tại "${vbMaUiRoot}". Hãy đặt biến môi trường VB_MA_UI_DIR hoặc clone vb-ma-ui cạnh vbot-flow-explorer.`,
  );
}

const sandboxImporter = path.resolve(__dirname, 'src/main.ts');

function resolveVbMaUiDepsPlugin(): import('vite').Plugin {
  return {
    name: 'resolve-vb-ma-ui-deps',
    async resolveId(source, importer) {
      if (!importer || !importer.startsWith(vbMaUiRoot)) return null;
      if (
        source.startsWith('.') ||
        source.startsWith('/') ||
        source.startsWith('\0') ||
        source.startsWith('$') ||
        source.startsWith('@vbotma/')
      ) {
        return null;
      }
      return this.resolve(source, sandboxImporter, { skipSelf: true });
    },
  };
}

export default defineConfig({
  base: './',
  tsconfig: path.resolve(__dirname, 'tsconfig.json'),
  plugins: [
    resolveVbMaUiDepsPlugin(),
    tailwindcss(),
    svelte({
      dynamicCompileOptions: ({ filename }) =>
        filename.includes('node_modules') ? undefined : { runes: true },
    }),
  ],
  resolve: {
    alias: {
      $lib: path.join(vbMaUiRoot, 'src', 'lib'),
      '$vb-ma-ui-css': path.join(vbMaUiRoot, 'src', 'app.css'),
      '$app/navigation': path.resolve(__dirname, 'src/mocks/appNavigation.ts'),
      '@vbotma/sdk/svelte': path.resolve(__dirname, 'src/mocks/vbotmaSdk.ts'),
    },
  },
  server: {
    fs: {
      allow: [__dirname, vbMaUiRoot],
    },
  },
  build: {
    outDir: path.resolve(__dirname, '../../public/internal-ma-ui-sandbox'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/sandbox.js',
        chunkFileNames: 'assets/demo-[name].js',
        assetFileNames: 'assets/sandbox-[name][extname]',
      },
    },
  },
});

// mcp/server.ts
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { handleMcpJsonRpcRequest } from '../src/core/mcpQueryEngine.ts';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(currentDir, '..');

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Number.POSITIVE_INFINITY,
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const msg = JSON.parse(trimmed) as unknown;
    const response = handleMcpJsonRpcRequest(rootDir, msg);
    if (response !== null) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  } catch (err) {
    process.stderr.write(
      `[vbot-flow-explorer mcp] Parse error: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.stdout.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      })}\n`,
    );
  }
});

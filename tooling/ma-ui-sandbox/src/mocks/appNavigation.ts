import { emitSandboxEvent } from '../bridge';

export async function goto(url: string | URL): Promise<void> {
  emitSandboxEvent('$app/navigation', 'goto', { url: String(url) });
}

export async function invalidateAll(): Promise<void> {
  emitSandboxEvent('$app/navigation', 'invalidateAll', { ok: true });
}

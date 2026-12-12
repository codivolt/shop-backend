import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestLogContext {
  requestId: string;
  method: string;
  path: string;
  ip: string | null;
  userId?: string;
}

const storage = new AsyncLocalStorage<RequestLogContext>();

export function runWithRequestContext<T>(
  context: RequestLogContext,
  run: () => T,
): T {
  return storage.run(context, run);
}

export function getRequestContext(): RequestLogContext | undefined {
  return storage.getStore();
}

export function setRequestUserId(userId: string): void {
  const context = storage.getStore();
  if (context) context.userId = userId;
}

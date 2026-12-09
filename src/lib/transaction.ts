import type { AsyncLocalStorage } from "node:async_hooks";

/** Anything with a Drizzle-style `transaction()`: a database or an open transaction. */
export interface TransactionCapable {
  transaction<R>(cb: (tx: any) => Promise<R>): Promise<R>;
}

/** Callbacks waiting for the outermost transaction to commit, by transaction (or savepoint) object. */
const commitCallbacks = new WeakMap<object, Array<() => void>>();

/**
 * Builds `runInTransaction` on top of `storage`, the AsyncLocalStorage that holds the
 * active transaction. Outside a transaction it opens one on `getRoot()`; inside one it
 * opens a savepoint on the active transaction, so a nested call shares its fate: if
 * the outer transaction fails later, what the nested one wrote is rolled back too.
 * Callbacks registered with `afterCommit` run once the outermost transaction commits.
 * Shared by src/lib/client.ts (postgres-js) and tests/support/pglite-client.ts.
 */
export function createTransactionRunner(
  getRoot: () => TransactionCapable,
  storage: AsyncLocalStorage<any>,
) {
  return async function runInTransaction<T>(cb: () => Promise<T>): Promise<T> {
    const parent = storage.getStore();
    const callbacks = parent ? commitCallbacks.get(parent) ?? [] : [];
    const active: TransactionCapable = parent ?? getRoot();
    const result = await active.transaction(async (tx) => {
      commitCallbacks.set(tx, callbacks);
      return storage.run(tx, cb);
    });
    if (!parent) for (const callback of callbacks) callback();
    return result;
  };
}

/**
 * Builds `afterCommit` for `storage`: inside a transaction, `callback` runs after the
 * outermost one commits (never if it rolls back); outside one, it runs right away.
 */
export function createAfterCommit(storage: AsyncLocalStorage<any>) {
  return function afterCommit(callback: () => void): void {
    const active = storage.getStore();
    const callbacks = active ? commitCallbacks.get(active) : undefined;
    if (callbacks) callbacks.push(callback);
    else callback();
  };
}

import type { AsyncLocalStorage } from "node:async_hooks";

/** Anything with a Drizzle-style `transaction()`: a database or an open transaction. */
export interface TransactionCapable {
  transaction<R>(cb: (tx: any) => Promise<R>): Promise<R>;
}

/**
 * Builds `runInTransaction` on top of `storage`, the AsyncLocalStorage that holds the
 * active transaction. Outside a transaction it opens one on `getRoot()`; inside one it
 * opens a savepoint on the active transaction, so a nested call shares its fate: if
 * the outer transaction fails later, what the nested one wrote is rolled back too.
 * Shared by src/lib/client.ts (postgres-js) and tests/support/pglite-client.ts.
 */
export function createTransactionRunner(
  getRoot: () => TransactionCapable,
  storage: AsyncLocalStorage<any>,
) {
  return async function runInTransaction<T>(cb: () => Promise<T>): Promise<T> {
    const active: TransactionCapable = storage.getStore() ?? getRoot();
    return active.transaction(async (tx) => storage.run(tx, cb));
  };
}

import { env } from '../validators/env';
import { AsyncLocalStorage } from "node:async_hooks"; // 👈 1. Importación nativa
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schemas from "../db/_index";
import { createAfterCommit, createTransactionRunner } from "./transaction";

// El cliente se inicia al cargar el módulo
export const queryClient = postgres(env.DATABASE_URL!);

// Renombramos la instancia nativa a 'rawDb' (interna de este archivo)
const rawDb = drizzle(queryClient, { schema: schemas });

// Creamos el almacenamiento local para el hilo de ejecución para hacer operaciones de transacción
// Esto quiere decir que si una operación con la BBDD no se cumple las anteriores no se registrarán tampoco
// Ejemplo, creo un usuario -> lo asocio a un cliente -> la asociación falla.
// En el caso anterior el usuario tampoco se creará gracias a esto y el endpoint deberá contestar no creado
const txStorage = new AsyncLocalStorage<any>();

// EL PROXY: Exportamos la constante 'db' original apuntando a 'rawDb' para los servicios
export const db = new Proxy(rawDb, {
    get(target, prop, receiver) {
        // Si hay una transacción activa en este hilo, el proxy la usa automáticamente
        const activeTx = txStorage.getStore();
        return Reflect.get(activeTx ?? target, prop, receiver);
    },
});

// Opens a transaction; a nested call becomes a savepoint of the active one
export const runInTransaction = createTransactionRunner(() => rawDb, txStorage);

// Runs `cb` detached from the active transaction (background work started inside a request)
export const outsideTransaction = <T>(cb: () => T): T => txStorage.exit(cb);

// Runs `cb` once the active transaction commits (right away outside one)
export const afterCommit = createAfterCommit(txStorage);

// Conservamos tu tipo intacto mapeando al 'rawDb' para que TypeScript no se queje en la app
export type Database = typeof rawDb;
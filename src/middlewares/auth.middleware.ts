import { createMiddleware } from 'hono/factory';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '../lib/client';
import { apikeys } from '../db/models/apikeys';
import { authService } from '../services/auth.service';

// 1. Contexto limpio y tipado únicamente para Usuarios
export type AuthContext = {
    Variables: {
        auth: {
            userId: string; // ID único del usuario dueño del apikey
        }
    }
};

export const authGuard = createMiddleware<AuthContext>(async (c, next) => {
    const apiKey = c.req.header('x-api-key');

    if (!apiKey) {
        return c.json({ message: "No se proporcionó una API Key" }, 401);
    }

    const prefix = authService.extractPrefix(apiKey);

    if (!prefix) {
        return c.json({ message: "Formato de API Key inválido" }, 400);
    }

    // Búsqueda directa por el prefijo indexado: evita comparar el hash contra todas las filas
    const [keyRecord] = await db.select()
        .from(apikeys)
        .where(and(eq(apikeys.keyPrefix, prefix), gt(apikeys.expiresAt, new Date())))
        .limit(1);

    if (!keyRecord) {
        return c.json({ message: "API Key inválida o expirada" }, 401);
    }

    const isMatch = await authService.verifyApiKey(apiKey, keyRecord.keyHash);

    if (!isMatch) {
        return c.json({ message: "API Key inválida o expirada" }, 401);
    }

    // Guardamos los datos del usuario autenticado en el contexto
    c.set('auth', {
        userId: keyRecord.userId,
    });

    return await next();
});

import { env } from '../validators/env';
import { createMiddleware } from 'hono/factory';
import { verify } from 'hono/jwt';

// 1. Contexto limpio y tipado únicamente para Usuarios
export type AuthContext = {
    Variables: {
        auth: {
            userId: string; // ID único del usuario (sub/id del JWT)
        }
    }
};

export const authGuard = createMiddleware<AuthContext>(async (c, next) => {
    const authHeader = c.req.header('authorization');

    // Verificar que exista la cabecera de Authorization y use el esquema Bearer
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return c.json({ message: "No se proporcionaron credenciales de acceso o el formato es inválido" }, 401);
    }

    const token = authHeader.split(' ')[1];

    try {
        // Hono valida la firma y la expiración del JWT
        const payload = await verify(token!, env.JWT_SECRET, "HS256");

        // Guardamos los datos del usuario autenticado en el contexto
        c.set('auth', {
            userId: String(payload.id),
        });

        return await next();
    } catch (err) {
        return c.json({ message: "Token JWT inválido o expirado" }, 401);
    }
});
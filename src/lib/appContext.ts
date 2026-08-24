// types.ts
import type { Context, Env } from 'hono'
import { z } from 'zod'
import type { AuthContext } from '../middlewares/auth.middleware'

// Definimos los posibles "targets" de validación de Hono
type ValidationTargets = 'param' | 'json' | 'query' | 'form' | 'header' | 'cookie'

export type AppContext<T extends Partial<Record<ValidationTargets, z.ZodType>>> = Context<
    Env & AuthContext,
    any,
    {
        // Este "Mapped Type" transforma tus esquemas Zod en tipos de TypeScript 
        // solo para las claves que tú decidas usar
        out: { [K in keyof T]: T[K] extends z.ZodType ? z.infer<T[K]> : never }
    }
>
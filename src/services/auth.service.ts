import { env } from "../validators/env";
import { AppError } from "../lib/appError";
import { users } from "../db/models/users"
import { fromNowPlusDays, fromNowPlusMinutes } from "../lib/utils";
import { sign, verify } from 'hono/jwt'
import type { JWTPayload } from "hono/utils/jwt/types";
import { HTTP_STATUS } from "../lib/appError";

class AuthError extends AppError { }

type TokenType = 'access' | 'refresh'

class AuthService {

    async generateAccess(user: typeof users.$inferSelect, minutes: number = 15): Promise<string> {
        const payload: JWTPayload = {
            id: user.id,
            email: user.email,
            exp: fromNowPlusMinutes(minutes)
        }
        return await sign(payload, env.JWT_SECRET, "HS256")
    }

    async generateRefresh(user: typeof users.$inferSelect, days: number = 7): Promise<string> {
        const payload: JWTPayload = {
            id: user.id,
            email: user.email,
            exp: fromNowPlusDays(days)
        }
        return await sign(payload, env.JWT_REFRESH, "HS256")
    }

    async verifyAccess(token: string, type: TokenType): Promise<JWTPayload> {

        const secrets: Record<TokenType, string> = {
            access: env.JWT_SECRET,
            refresh: env.JWT_REFRESH,
        }

        try {
            const decoded = await verify(token, secrets[type], "HS256")
            return decoded
        }
        catch (err) {
            throw new AuthError("Token not valid or expired", HTTP_STATUS.UNAUTHORIZED, "TOKEN_ACCESS_INVALID")
        }
    }
}

export const authService = new AuthService()

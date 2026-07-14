import { AppError, HTTP_STATUS } from "../lib/appError";
import { db } from "../lib/client";
import { users } from "../db/models/users"
import { eq } from "drizzle-orm";
import { authService } from "./auth.service";
import { refreshTokens } from "../db/models/refreshTokens";
import { fromNowPlusDays } from "../lib/utils";

class UserError extends AppError { }

//#region TYPES
type UserInsert = typeof users.$inferInsert
//#endregion

class UserService {
    async insert(data: UserInsert) {
        const hashPassword = await Bun.password.hash(data.password, {
            algorithm: "argon2id",
            memoryCost: 19456,
            timeCost: 2
        })

        const newUser = {
            ...data,
            password: hashPassword
        }

        const [row] = await db.insert(users).values(newUser).returning()

        if (!row)
            throw new UserError("User cannot be inserted", HTTP_STATUS.SERVICE_UNAVAILABLE, "USER_NOT_INSERTED")

        return row
    }

    async login(email: string, password: string) {
        const [user] = await db.select()
            .from(users)
            .where(eq(users.email, email))
            .limit(1)

        if (!user)
            throw new UserError("Invalid credentials", HTTP_STATUS.UNAUTHORIZED, "INVALID_CREDENTIALS")

        const passwordValid = await Bun.password.verify(password, user.password)

        if (!passwordValid)
            throw new UserError("Invalid credentials", HTTP_STATUS.UNAUTHORIZED, "INVALID_CREDENTIALS")

        const accessToken = await authService.generateAccess(user)
        const _refreshToken = await authService.generateRefresh(user)

        const hashToken = await Bun.password.hash(_refreshToken, {
            algorithm: "bcrypt",
            cost: 10
        })

        await db.insert(refreshTokens).values(
            {
                userId: user.id,
                token: hashToken,
                expiresAt: new Date(fromNowPlusDays(7))
            }
        )

        return {
            user,
            accessToken,
            refreshTokens
        }
    }

    async update(id: string, data: Partial<UserInsert>) {
        const [row] = await db.update(users)
            .set(data)
            .where(
                eq(users.id, id)
            )
            .returning()

        if (!row)
            throw new UserError("User cannot be updated", HTTP_STATUS.SERVICE_UNAVAILABLE, "USER_NOT_UPDATED")

        return row
    }
}

export const userService = new UserService()

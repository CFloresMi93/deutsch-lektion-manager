import { AppError, HTTP_STATUS } from "../lib/appError";
import { db, runInTransaction } from "../lib/client";
import { users } from "../db/models/users"
import { eq } from "drizzle-orm";
import { authService } from "./auth.service";
import { apikeys } from "../db/models/apikeys";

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

        return runInTransaction(async () => {
            const [row] = await db.insert(users).values(newUser).returning()

            if (!row)
                throw new UserError("User cannot be inserted", HTTP_STATUS.SERVICE_UNAVAILABLE, "USER_NOT_INSERTED")

            const apiKey = await this.issueApiKey(row.id)

            return { user: row, apiKey }
        })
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

        const apiKey = await runInTransaction(async () => {
            await db.delete(apikeys).where(eq(apikeys.userId, user.id))
            return this.issueApiKey(user.id)
        })

        return { user, apiKey }
    }

    async update(id: string, data: Partial<UserInsert>) {
        const updateData = { ...data }

        if (updateData.password) {
            updateData.password = await Bun.password.hash(updateData.password, {
                algorithm: "argon2id",
                memoryCost: 19456,
                timeCost: 2
            })
        }

        const [row] = await db.update(users)
            .set(updateData)
            .where(
                eq(users.id, id)
            )
            .returning()

        if (!row)
            throw new UserError("User cannot be updated", HTTP_STATUS.SERVICE_UNAVAILABLE, "USER_NOT_UPDATED")

        return row
    }

    private async issueApiKey(userId: string) {
        const { plain, keyPrefix, keyHash, expiresAt } = await authService.generateApiKey()

        const [row] = await db.insert(apikeys).values({
            userId,
            keyPrefix,
            keyHash,
            expiresAt
        }).returning()

        if (!row)
            throw new UserError("Apikey cannot be issued", HTTP_STATUS.SERVICE_UNAVAILABLE, "APIKEY_NOT_ISSUED")

        return { key: plain, expiresAt: row.expiresAt }
    }
}

export const userService = new UserService()

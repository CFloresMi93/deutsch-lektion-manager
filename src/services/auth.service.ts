import { randomBytes } from "node:crypto";
import { fromNowPlusDays } from "../lib/utils";

const APIKEY_TTL_DAYS = 90;
const APIKEY_PREFIX = "dlm";

class AuthService {

    async generateApiKey(): Promise<{ plain: string; keyPrefix: string; keyHash: string; expiresAt: Date }> {
        const prefixSecret = randomBytes(4).toString("hex");
        const keyPrefix = `${APIKEY_PREFIX}_${prefixSecret}`;

        const secret = randomBytes(20).toString("hex");
        const plain = `${keyPrefix}_${secret}`;

        const keyHash = await this.hashApiKey(plain);
        const expiresAt = new Date(fromNowPlusDays(APIKEY_TTL_DAYS));

        return { plain, keyPrefix, keyHash, expiresAt };
    }

    async hashApiKey(plain: string): Promise<string> {
        return Bun.password.hash(plain, {
            algorithm: "argon2id",
            memoryCost: 19456,
            timeCost: 2
        });
    }

    async verifyApiKey(plain: string, hash: string): Promise<boolean> {
        return Bun.password.verify(plain, hash);
    }

    // La key trae el prefijo embebido: "dlm_<prefixSecret>_<secret>".
    // El prefijo (todo menos el último segmento) es texto plano indexado en DB,
    // así evitamos escanear/hashear contra cada fila para encontrar la key.
    extractPrefix(plain: string): string | null {
        const lastUnderscoreIndex = plain.lastIndexOf('_');

        if (lastUnderscoreIndex === -1)
            return null;

        return plain.substring(0, lastUnderscoreIndex);
    }
}

export const authService = new AuthService()

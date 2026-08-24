import { createHash, randomBytes } from "node:crypto";
import { AppError, HTTP_STATUS } from "../lib/appError";

class PowError extends AppError { }

type Challenge = {
    difficulty: number;
    expiresAt: number;
}

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const DIFFICULTY = 5;

class PowService {
    private challenges = new Map<string, Challenge>();

    generateChallenge() {
        this.cleanup();

        const nonce = randomBytes(16).toString("hex");
        const expiresAt = Date.now() + CHALLENGE_TTL_MS;

        this.challenges.set(nonce, { difficulty: DIFFICULTY, expiresAt });

        return { nonce, difficulty: DIFFICULTY };
    }

    verify(nonce: string, n: number) {
        const challenge = this.challenges.get(nonce);

        if (!challenge)
            throw new PowError("Challenge not found or already used", HTTP_STATUS.UNAUTHORIZED, "POW_CHALLENGE_INVALID");

        this.challenges.delete(nonce);

        if (Date.now() > challenge.expiresAt)
            throw new PowError("Challenge expired", HTTP_STATUS.UNAUTHORIZED, "POW_CHALLENGE_EXPIRED");

        const hash = createHash("sha256").update(nonce + n).digest("hex");
        const requiredPrefix = "0".repeat(challenge.difficulty);

        if (!hash.startsWith(requiredPrefix))
            throw new PowError("Proof of work is invalid", HTTP_STATUS.UNAUTHORIZED, "POW_INVALID");
    }

    private cleanup() {
        const now = Date.now();

        for (const [nonce, challenge] of this.challenges) {
            if (challenge.expiresAt < now)
                this.challenges.delete(nonce);
        }
    }
}

export const powService = new PowService();

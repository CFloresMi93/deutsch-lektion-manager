// Test helper: a user with a valid API key, created directly in the database
// (no proof of work, no login round trip).
import { db } from "../../src/lib/client";
import { apikeys, users } from "../../src/db/_index";
import { authService } from "../../src/services/auth.service";

export async function createUserWithApiKey(name = "Test User") {
  const email = `${crypto.randomUUID()}@test.local`;
  const password = await Bun.password.hash("secret-password");
  const [user] = await db.insert(users).values({ name, email, password }).returning();
  if (!user) throw new Error("test user not created");

  const { plain, keyPrefix, keyHash, expiresAt } = await authService.generateApiKey();
  await db.insert(apikeys).values({ userId: user.id, keyPrefix, keyHash, expiresAt });

  return { user, apiKey: plain, headers: { "x-api-key": plain } };
}

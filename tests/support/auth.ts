// Test helpers: users created directly in the database (no proof of work,
// no login round trip).
import { db } from "../../src/lib/client";
import { apikeys, users } from "../../src/db/_index";
import { authService } from "../../src/services/auth.service";

export const TEST_PASSWORD = "secret-password";

/** A user with known credentials and no API key (log in to get one). */
export async function createUser(
  name = "Test User",
  email = `${crypto.randomUUID()}@test.local`,
  password = TEST_PASSWORD,
) {
  const hash = await Bun.password.hash(password);
  const [user] = await db.insert(users).values({ name, email, password: hash }).returning();
  if (!user) throw new Error("test user not created");
  return { user, email, password };
}

/** A user with a valid API key; `headers` carries `x-api-key`. */
export async function createUserWithApiKey(name = "Test User") {
  const { user, email, password } = await createUser(name);

  const { plain, keyPrefix, keyHash, expiresAt } = await authService.generateApiKey();
  await db.insert(apikeys).values({ userId: user.id, keyPrefix, keyHash, expiresAt });

  return { user, email, password, apiKey: plain, headers: { "x-api-key": plain } };
}

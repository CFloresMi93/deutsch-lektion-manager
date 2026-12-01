FROM oven/bun:1.3.14-alpine

WORKDIR /app

# Install production dependencies first so this layer is cached
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

# Only what the server needs at runtime (migrations run on startup)
COPY tsconfig.json index.ts ./
COPY src ./src
COPY drizzle ./drizzle

# LOC (the app default) requires pino-pretty, which is not installed
ENV ENV=PROD
# The app only accepts ports up to 9999; set PORT to the same value on the host
ENV PORT=6020
EXPOSE 6020

USER bun

CMD ["bun", "run", "index.ts"]

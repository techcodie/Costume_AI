# syntax=docker/dockerfile:1
#
# THE PRODUCTION IMAGES — Update 5, Prompt 19.3. One file, three targets, used by
# docker-compose.prod.yml:
#
#   migrate  applies packages/db/migrations and sets the app role's password,
#            then exits (scripts/deploy-migrate.mts). The API waits for it.
#   api      the Fastify API (apps/api), with ffmpeg and ffprobe for
#            transcription and training videos.
#   web      the Next.js app (apps/web), built with `next build`.
#
# BUILD FROM A CLEAN CHECKOUT OF THE RELEASE COMMIT (a fresh clone or
# `git worktree add`), never from a working tree. .dockerignore is an allowlist
# and keeps out what it knows about, but a clean checkout cannot contain a .env,
# a .local/ or a client script at all — and a client screenplay in an image is a
# breach of contract (CLAUDE.md).
#
# The whole workspace, node_modules included, goes into each image: the API
# resolves the workspace packages and pdfjs-dist at run time and the migration
# runner reads packages/db/migrations beside its own dist (docs/deploy-plan.md
# §1.10). Smaller images are possible later; correct ones come first.

# Major version pinned, as docker-compose.yml pins its images.
FROM node:22-bookworm-slim AS base
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
# In dependency order: parser, llm, db, api, then the web app. API_BASE_URL and
# S3_ENDPOINT are read when the web server starts, not baked into the build.
RUN pnpm --filter @costume/screenplay-parser build \
 && pnpm --filter @costume/llm build \
 && pnpm --filter @costume/db build \
 && pnpm --filter @costume/api build \
 && pnpm --filter @costume/web build

FROM base AS migrate
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app /app
USER node
CMD ["node_modules/.bin/tsx", "scripts/deploy-migrate.mts"]

FROM base AS api
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app /app
USER node
WORKDIR /app/apps/api
EXPOSE 3001
CMD ["node", "dist/server.js"]

FROM base AS web
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app /app
USER node
WORKDIR /app/apps/web
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3000"]

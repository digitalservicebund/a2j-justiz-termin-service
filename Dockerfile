# Hardened Alpine base image with security upgrades
# See: https://stackoverflow.com/a/76440791/1239760
# Pinned by digest, so a re-pushed tag can't change what we build on. Dependabot updates tag and digest.
FROM node:26.15.1-alpine3.25@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS alpine-upgraded
# CI passes the current date. Without it the build cache keeps the layer of an earlier upgrade, and
# Alpine security fixes released since then never reach the image. Corepack is pinned by hand: Dependabot
# doesn't see versions in RUN lines. It checks pnpm's npm signature before running it.
ARG APK_UPGRADE_DATE=unknown
RUN echo "apk upgrade on $APK_UPGRADE_DATE" && apk upgrade --no-cache && npm install -g corepack@0.37.0 && corepack enable

# Download and install dependencies required to build the app
FROM alpine-upgraded AS build-dependencies
WORKDIR /build-deps

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY app ./app
COPY public ./public
# The daily job, built into build/server/daily.js next to the server (see vite.config.ts).
COPY scripts/daily.ts ./scripts/daily.ts
COPY tsconfig.json vite.config.ts react-router.config.ts ./
# The build uploads its source maps to Sentry under this release, when CI passes the token as a
# secret (ADR 18). Without the token it builds the same, without source maps.
ARG COMMIT_SHA=unknown
RUN --mount=type=secret,id=SENTRY_AUTH_TOKEN,env=SENTRY_AUTH_TOKEN COMMIT_SHA=$COMMIT_SHA pnpm build

# Download and install production dependencies only
FROM alpine-upgraded AS app-dependencies
WORKDIR /app-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile --ignore-scripts \
    # Optional peer dependencies (vitest of better-auth, typescript of
    # @react-router/* and valibot) are resolved against our devDependencies, so
    # pnpm installs them together with their whole tool chain, even with --prod.
    # None of it is needed at runtime (Node strips types from the .ts scripts
    # itself), and the native Go compiler is flagged by Trivy for Go stdlib CVEs.
    && cd node_modules/.pnpm \
    && rm -rf typescript@* @typescript+* vite@* vitest@* @vitest+* esbuild@* @esbuild+* \
              @rolldown+* rolldown@* lightningcss* jsdom@*

# Production runtime image
FROM alpine-upgraded AS prod
RUN apk add --no-cache dumb-init \
    && rm -rf /usr/local/lib/node_modules/npm \
               /usr/local/lib/node_modules/corepack \
               /usr/local/bin/npm \
               /usr/local/bin/npx \
               /usr/local/bin/corepack

WORKDIR /app
ENV NODE_ENV=production
# The commit the image was built from, passed by CI. The app names it as its version, e.g. in ERV
# messages.
ARG COMMIT_SHA=unknown
ENV COMMIT_SHA=$COMMIT_SHA

COPY --from=build-dependencies /build-deps/build ./build
COPY --from=app-dependencies /app-deps/node_modules ./node_modules
COPY package.json server.js ./
COPY app/database ./app/database
COPY app/lib ./app/lib
COPY app/core/domain/user.ts ./app/core/domain/user.ts
COPY app/adapters/users ./app/adapters/users
COPY scripts ./scripts

EXPOSE 3000
USER 1000
ENTRYPOINT ["/usr/bin/dumb-init", "--"]
CMD ["node", "server.js"]

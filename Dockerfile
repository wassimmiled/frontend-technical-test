FROM node:22-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
# Inlined in the browser bundle: it must be an address the *visitor's device* can reach.
ARG NEXT_PUBLIC_API_URL=http://localhost:3005
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
# Security headers are fixed at build time: 1 = plain HTTP (local network), no https upgrade or HSTS.
ARG ALLOW_HTTP=0
ENV ALLOW_HTTP=$ALLOW_HTTP
COPY . .
RUN npm run build

FROM base AS api
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --chown=node:node src/server ./src/server
USER node
EXPOSE 3005
HEALTHCHECK CMD wget -qO- http://localhost:3005/users >/dev/null || exit 1
CMD ["node_modules/.bin/json-server", "src/server/db.json", "--routes", "src/server/routes.json", "--middlewares", "src/server/middleware/conversations.js", "--host", "0.0.0.0", "--port", "3005"]

FROM base AS web
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY package.json next.config.js ./
COPY public ./public
USER node
EXPOSE 3000
HEALTHCHECK CMD wget -qO- http://localhost:3000/ >/dev/null || exit 1
CMD ["node_modules/.bin/next", "start", "-H", "0.0.0.0"]

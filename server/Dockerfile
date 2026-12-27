# Three images for one version. GitHub builds them, because a small server lacks the memory.
FROM node:24-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npx next build

# The website and portal.
FROM base AS app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/.next ./.next
COPY next.config.ts tsconfig.json ./
COPY public ./public
COPY src ./src
COPY scripts ./scripts
COPY db ./db
# The only place in the image where the site may write: smaller copies of photos.
RUN mkdir -p .next/cache && chown -R node:node .next/cache
USER node
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]

# The same, plus what backups need. It never faces the internet and runs only for a moment.
FROM app AS tools
USER root
RUN apk add --no-cache docker-cli tar

# The web server with its rules inside, so going back to an old version brings its rules back too.
FROM caddy:2-alpine AS web
COPY server/Caddyfile /etc/caddy/Caddyfile
RUN DOMAIN=localhost caddy validate --config /etc/caddy/Caddyfile

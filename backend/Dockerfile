# syntax=docker/dockerfile:1

# ---- Dependencies (production only) -----------------------------------------
FROM node:24-alpine AS deps
RUN apk update && apk upgrade --no-cache
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ---- Runtime -----------------------------------------------------------------
FROM node:24-alpine
RUN apk update && apk upgrade --no-cache
ENV NODE_ENV=production
WORKDIR /app

# Dedicated unprivileged user (no shell login, no home directory contents).
RUN addgroup -S -g 10001 app && adduser -S -u 10001 -G app -H -s /sbin/nologin app

COPY --from=deps --chown=app:app /app/node_modules ./node_modules
COPY --chown=app:app package.json package-lock.json ./
COPY --chown=app:app src ./src

USER root
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
USER app
EXPOSE 5000

# Reports healthy only when the API is up AND can reach MySQL (/api/health runs SELECT 1).
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "require('http').get({host:'127.0.0.1',port:process.env.PORT||5000,path:'/api/health',timeout:4000},r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"

CMD ["node", "src/server.js"]


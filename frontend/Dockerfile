# syntax=docker/dockerfile:1

# ---- Stage 1: build the React app -------------------------------------------
FROM node:24-alpine AS build
USER root
RUN apk update RUN apk update && apk upgrade --no-cacheRUN apk update && apk upgrade --no-cache apk upgrade --no-cache
USER 101
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
RUN npm run build

# ---- Stage 2: serve static files with unprivileged Nginx ----------------------
# nginx-unprivileged runs as a non-root user and listens on 8080.
FROM nginxinc/nginx-unprivileged:stable-alpine
USER root
RUN apk update RUN apk update && apk upgrade --no-cacheRUN apk update && apk upgrade --no-cache apk upgrade --no-cache
USER 101
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 \
  CMD wget -q --spider http://127.0.0.1:8080/nginx-health || exit 1


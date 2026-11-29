#!/usr/bin/env sh
# Creates .env from .env.example with freshly generated random secrets.
# Refuses to overwrite an existing .env.
set -eu

cd "$(dirname "$0")/.."

if [ -f .env ]; then
  echo ".env already exists - leaving it untouched." >&2
  exit 1
fi

rand() { openssl rand -hex "$1"; }

DB_PASSWORD="$(rand 16)"
DB_ROOT_PASSWORD="$(rand 16)"
JWT_SECRET="$(rand 48)"

sed \
  -e "s|^DB_PASSWORD=.*|DB_PASSWORD=${DB_PASSWORD}|" \
  -e "s|^DB_ROOT_PASSWORD=.*|DB_ROOT_PASSWORD=${DB_ROOT_PASSWORD}|" \
  -e "s|^JWT_SECRET=.*|JWT_SECRET=${JWT_SECRET}|" \
  .env.example > .env

chmod 600 .env
echo "Created .env with random secrets. Start the stack with: docker compose up -d --build"

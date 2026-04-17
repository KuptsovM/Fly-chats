#!/bin/sh
set -e

cd /var/www/html

if [ ! -f ".env" ] || ! grep -q "^SIGNALING_PORT=" .env; then
  cp .env.docker .env
fi

if [ ! -f "vendor/autoload.php" ]; then
  composer install --no-interaction --prefer-dist
fi

if ! grep -Eq "^APP_KEY=base64:[A-Za-z0-9+/=]+$" .env; then
  php artisan key:generate --force
fi

if [ ! -f "database/database.sqlite" ]; then
  touch database/database.sqlite
fi

php artisan migrate --force

if [ ! -d "node_modules" ]; then
  npm install --legacy-peer-deps
fi

npm run build

php artisan serve --host=0.0.0.0 --port=8000

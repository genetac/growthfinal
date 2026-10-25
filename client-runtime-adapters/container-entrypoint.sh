#!/bin/sh
set -eu
PORT="${PORT:-10000}"
case "$PORT" in ''|*[!0-9]*) echo 'PORT must be numeric' >&2; exit 1;; esac
if [ "$PORT" -lt 1 ] || [ "$PORT" -gt 65535 ]; then echo 'PORT is out of range' >&2; exit 1; fi
sed -ri "s/^Listen [0-9]+/Listen ${PORT}/" /etc/apache2/ports.conf
php /usr/local/bin/client-container-init.php
chown www-data:www-data /var/www/almachaab-app/config.php
chown -R www-data:www-data "${CLIENT_DATA_DIR:-/var/lib/growthos-client}"
exec docker-php-entrypoint "$@"

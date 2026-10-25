FROM php:8.3-apache
RUN apt-get update \
 && apt-get install -y --no-install-recommends libpng-dev libjpeg62-turbo-dev libwebp-dev libfreetype6-dev libicu-dev \
 && docker-php-ext-configure gd --with-jpeg --with-webp --with-freetype \
 && docker-php-ext-install -j"$(nproc)" gd intl exif \
 && a2enmod rewrite headers \
 && rm -rf /var/lib/apt/lists/*
RUN php -r 'foreach (["pdo_sqlite","sodium","openssl","gd","curl","mbstring"] as $e) {if (!extension_loaded($e)) {fwrite(STDERR, "Missing PHP extension: ".$e."\n"); exit(1);}}'
COPY docker/php.ini /usr/local/etc/php/conf.d/client.ini
COPY docker/apache.conf /etc/apache2/sites-available/000-default.conf
COPY docker/entrypoint.sh /usr/local/bin/client-entrypoint
COPY docker/container-init.php /usr/local/bin/client-container-init.php
COPY public_html/ /var/www/html/
COPY almachaab-app/ /var/www/almachaab-app/
COPY seed-uploads/ /var/www/seed-uploads/
RUN chmod +x /usr/local/bin/client-entrypoint && mkdir -p /var/lib/growthos-client
ENV PORT=10000 CLIENT_DATA_DIR=/var/lib/growthos-client
EXPOSE 10000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD php -r '$r=@file_get_contents("http://127.0.0.1:".(getenv("PORT") ?: "10000")."/api/health"); exit($r && !empty(json_decode($r,true)["ok"]) ? 0 : 1);'
ENTRYPOINT ["client-entrypoint"]
CMD ["apache2-foreground"]

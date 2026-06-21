# ---- Stage 1: Composer dependencies ----
FROM composer:2.8 AS vendor

WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install \
    --no-dev \
    --no-interaction \
    --no-plugins \
    --no-scripts \
    --prefer-dist \
    --optimize-autoloader

# ---- Stage 2: Production image ----
FROM php:8.2-fpm-alpine

# System dependencies
RUN apk add --no-cache \
    nginx \
    supervisor \
    libpng-dev \
    libzip-dev \
    oniguruma-dev \
    zip \
    unzip \
    curl \
    gettext

# PHP extensions
RUN docker-php-ext-install \
    pdo_mysql \
    mbstring \
    bcmath \
    zip \
    opcache

# PHP runtime config
COPY docker/php.ini /usr/local/etc/php/conf.d/app.ini

# Nginx template (PORT injected at runtime by entrypoint)
COPY docker/nginx.conf.template /etc/nginx/nginx.conf.template

# Supervisor (runs nginx + php-fpm together)
COPY docker/supervisord.conf /etc/supervisord.conf

# Application
WORKDIR /var/www/html
COPY --from=vendor /app/vendor ./vendor
COPY . .

RUN chown -R www-data:www-data storage bootstrap/cache \
    && chmod -R 775 storage bootstrap/cache

# Entrypoint
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

ENTRYPOINT ["/entrypoint.sh"]

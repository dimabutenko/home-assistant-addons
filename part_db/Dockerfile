FROM jbtronics/part-db1:2.22.5

COPY ha-ingress.conf /etc/apache2/conf-available/ha-ingress.conf
COPY ha-entrypoint.sh /usr/local/bin/ha-entrypoint.sh
COPY ha-path-sync.js /var/www/html/public/ha-path-sync.js
RUN sed -i 's/\r$//' /usr/local/bin/ha-entrypoint.sh /etc/apache2/conf-available/ha-ingress.conf \
    && chmod 0755 /usr/local/bin/ha-entrypoint.sh \
    && a2enconf ha-ingress

# Load ha-path-sync.js on every page: it keeps the open page in the HA URL. asset() adds the ingress prefix.
# The compiled templates are dropped so that Twig builds them again from the changed one.
RUN sed -i "s|{# Turbo control headers #}|<script src=\"{{ asset('ha-path-sync.js') }}\" defer></script>\n    &|" /var/www/html/templates/base.html.twig \
    && grep -q ha-path-sync /var/www/html/templates/base.html.twig \
    && rm -rf /var/www/html/var/cache/prod/twig

# Part-DB caches the menu trees per user and locale, but their links hold the path prefix of the request
# that built them (ingress or direct port). The prefix becomes part of the cache key.
RUN f=/var/www/html/src/Services/Cache/UserCacheKeyGenerator.php \
    && sed -i '/\$locale = \$request instanceof Request ? /a\        if ($request instanceof Request) { $locale .= "_".md5($request->getBaseUrl()); }' "$f" \
    && grep -q getBaseUrl "$f" \
    && php -l "$f"

# Defaults for a single-user Home Assistant add-on. APP_SECRET is generated on first start.
ENV DEFAULT_LANG=ru \
    DEFAULT_TIMEZONE=Europe/Warsaw \
    INSTANCE_NAME=Part-DB \
    DB_AUTOMIGRATE=true \
    DATABASE_SQLITE_ENFORCE_FOREIGN_KEYS=1 \
    MCP_ENABLED=1 \
    TRUSTED_PROXIES=127.0.0.0/8,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16

# A new ENTRYPOINT resets CMD, so repeat the upstream one.
ENTRYPOINT ["ha-entrypoint.sh"]
CMD ["/usr/local/bin/apache2-foreground"]

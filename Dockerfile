FROM nginx:stable-alpine-slim

COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
WORKDIR /usr/share/nginx/html
COPY index.html .
COPY apps/web/public/ .
COPY docs/workspace-agents.md ./workspace-agents.md
RUN revision="$(sha256sum index.html *.js *.css *.png *.svg *.webmanifest *.md | sha256sum | cut -d' ' -f1)" \
    && sed -i "s/BUILD_HASH/$revision/" sw.js

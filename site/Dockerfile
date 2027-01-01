ARG PREVIOUS_IMAGE=scratch
FROM ${PREVIOUS_IMAGE} AS previous

FROM node:24-slim@sha256:0e0ff40c39bc087845bfb27465a0df4ea419520094bc35842ff83dd8cbe6f9b6 AS build
RUN corepack enable
WORKDIR /repo
COPY generated/catalog.json generated/events.json generated/
COPY CONTRIBUTING.md ./
COPY data/categories.yaml data/category-redirects.yaml data/tool-redirects.yaml data/groups.yaml data/
COPY data/migrations data/migrations/
COPY data/benchmarks data/benchmarks/
COPY scripts/lib/types.ts scripts/lib/rules.ts scripts/lib/trending.ts scripts/lib/contributors.ts scripts/lib/order.ts scripts/lib/tool-redirects.ts scripts/lib/
COPY site/package.json site/pnpm-lock.yaml site/pnpm-workspace.yaml site/
WORKDIR /repo/site
RUN pnpm install --frozen-lockfile
COPY site/ ./
ARG PUBLIC_API_URL=/api
ENV NODE_OPTIONS=--max-old-space-size=2048
RUN pnpm build \
 && find dist -type f \( -name '*.html' -o -name '*.css' -o -name '*.js' -o -name '*.svg' \
      -o -name '*.json' -o -name '*.xml' -o -name '*.txt' -o -name '*.md' \
      -o -name '*.webmanifest' \) -print0 \
    | xargs -0 -r -n 64 -P "$(nproc)" gzip -9 \
 && find dist -type f -name '*.gz' -exec sh -c 'for gz; do touch -r "$gz" "${gz%.gz}"; done' sh {} +
RUN --mount=type=bind,from=previous,target=/previous \
    sh scripts/carry-assets.sh /previous/usr/share/nginx dist shipped-assets.txt

FROM nginxinc/nginx-unprivileged:1-alpine@sha256:6a23acdfca2b9cfbcec61419e3f1426bcbedb91362f2f19306a8567423bb4612
COPY site/nginx.conf /etc/nginx/conf.d/default.conf
COPY site/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /repo/site/generated/redirects.conf /etc/nginx/conf.d/00-redirects.conf
COPY --from=build /repo/site/dist /usr/share/nginx/html
COPY --from=build /repo/site/shipped-assets.txt /usr/share/nginx/
RUN nginx -t
EXPOSE 8080

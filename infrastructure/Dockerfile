FROM node:22.22.0-alpine@sha256:e4bf2a82ad0a4037d28035ae71529873c069b13eb0455466ae0bc13363826e34 AS manifests
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY packages/config/package.json packages/config/
COPY packages/designer-core/package.json packages/designer-core/

FROM manifests AS build
RUN npm ci --no-audit --no-fund
COPY packages ./packages
COPY scripts ./scripts
COPY apps ./apps

FROM build AS web-build
RUN npm run build -w @solarcad/web

FROM nginx:1.28-alpine@sha256:a8b39bd9cf0f83869a2162827a0caf6137ddf759d50a171451b335cecc87d236 AS web
COPY infrastructure/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=web-build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80

FROM build AS api-build
RUN npm run build -w @solarcad/api

FROM manifests AS api
ENV NODE_ENV=production API_PORT=3000 API_HOST=0.0.0.0
# Reuse the lockfile-verified package cache from the full workspace install.
RUN --mount=type=bind,from=build,source=/root/.npm,target=/root/.npm,rw npm ci --workspace @solarcad/api --omit=dev --prefer-offline --no-audit --no-fund
ARG SOLARCAD_BUILD_ID=local
ENV SOLARCAD_BUILD_ID=$SOLARCAD_BUILD_ID
COPY apps/api/drizzle ./apps/api/drizzle
COPY --from=api-build /app/apps/api/dist ./apps/api/dist
USER node
EXPOSE 3000
CMD ["node", "apps/api/dist/main.js"]

FROM manifests AS worker
ENV NODE_ENV=production
RUN npm ci --workspace @solarcad/worker --omit=dev --no-audit --no-fund
COPY apps/worker/src ./apps/worker/src
USER node
CMD ["node", "apps/worker/src/main.mjs"]

FROM node:22.22.0-alpine@sha256:e4bf2a82ad0a4037d28035ae71529873c069b13eb0455466ae0bc13363826e34 AS smoke
WORKDIR /app
COPY tests/services.mjs ./services.mjs
USER node
ENTRYPOINT ["node", "services.mjs"]

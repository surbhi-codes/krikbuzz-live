FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY public public
COPY client client
COPY scripts/build.js scripts/build.js
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DB_PATH=/data/krikbuzz.sqlite
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY server server
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
CMD ["node","server/index.js"]

FROM node:20-bookworm-slim
WORKDIR /backend
COPY backend/package*.json backend/tsconfig.json ./
RUN npm ci --omit=optional --ignore-scripts
COPY frontend/package*.json ../frontend/
RUN npm ci --prefix ../frontend
COPY frontend ../frontend
RUN npm --prefix ../frontend run build
COPY backend/src src
COPY backend/openapi.json backend/vercel-postbuild.mjs backend/setup-telegram.mjs ./
# npm test recompiles the TypeScript sources as the unprivileged user.
RUN npm run build && chown -R node:node dist
COPY backend/migrations migrations
COPY backend/tests tests
USER node
CMD ["node","dist/main.js"]

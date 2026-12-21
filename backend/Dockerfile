FROM node:20-bookworm-slim
WORKDIR /app
COPY package*.json tsconfig.json ./
RUN npm ci --omit=optional --ignore-scripts
COPY src src
COPY openapi.json ./
# npm test recompiles the TypeScript sources as the unprivileged user.
RUN npm run build && chown -R node:node dist
COPY migrations migrations
COPY tests tests
USER node
CMD ["node","dist/main.js"]

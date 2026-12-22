FROM node:22-bookworm-slim AS client-build
WORKDIR /app/client
COPY client/package*.json ./
RUN npm install
COPY client/ ./
RUN npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app/server
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY server/package*.json ./
RUN npm install --omit=dev
COPY server/src ./src
COPY --from=client-build /app/client/dist ./public

ENV NODE_ENV=production
ENV PORT=4000
ENV DB_PATH=/app/data/equipment.db
ENV PUBLIC_DIR=/app/server/public

EXPOSE 4000
CMD ["node", "src/index.js"]

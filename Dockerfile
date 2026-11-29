# Praxis Carousel Generator — Multi-stage Docker build
FROM oven/bun:canary AS deps
WORKDIR /app
COPY package.json ./
RUN bun install

FROM oven/bun:canary AS test
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN bun run check && bun run test

FROM oven/bun:canary AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN bun run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0
RUN useradd -r -u 1001 praxis
COPY --from=build --chown=praxis:praxis /app/build ./build
COPY --from=build --chown=praxis:praxis /app/package.json ./
COPY --from=build --chown=praxis:praxis /app/node_modules ./node_modules
USER praxis
EXPOSE 3000
CMD ["node", "build"]

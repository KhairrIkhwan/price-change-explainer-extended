FROM node:26-bookworm-slim AS build

WORKDIR /app

RUN apt-get update && \
    apt-get install -y python3 make g++ && \
    rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./

RUN npm ci

COPY . .

RUN npm run build


FROM node:26-bookworm-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3001
ENV DATA_DIR=/app/data

COPY --from=build /app/.output ./.output

RUN mkdir -p /app/data && \
    chown -R node:node /app/data

USER node

EXPOSE 3001

CMD ["node", ".output/server/index.mjs"]
FROM node:24.22.1-slim
WORKDIR /app
COPY universal-engine/package.json universal-engine/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && mkdir -p /state && chown node:node /state
COPY universal-engine/src ./src
COPY universal-engine/bin ./bin
COPY universal-engine/web ./web
USER node
VOLUME /state
ENV UE_STATE_DIR=/state
EXPOSE 4188
CMD ["node","bin/server.mjs"]

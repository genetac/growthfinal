FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts && npx playwright install --with-deps chromium
COPY collector ./collector
ENV GROWTH_OS_COLLECTOR_BIND=0.0.0.0
ENV GROWTH_OS_COLLECTOR_HEADLESS=true
EXPOSE 4319
CMD ["node", "collector/server.mjs"]

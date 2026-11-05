ARG NODE_IMAGE=node:24.22.1-bookworm-slim
FROM ${NODE_IMAGE}
WORKDIR /opt/growthfinal-expansion
COPY --chown=node:node . .
USER node
ENV NODE_ENV=production GF_PORT=4178
EXPOSE 4178
CMD ["node","bin/serve.mjs"]

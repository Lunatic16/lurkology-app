FROM node:26-alpine

WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000

COPY package.json server.js ./
COPY public ./public

RUN mkdir -p /tmp/lurk-logs-cache && chown -R node:node /tmp/lurk-logs-cache

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]

FROM node:22-alpine

ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY package.json server.js ./
COPY lib ./lib
COPY public ./public

USER node
EXPOSE 3000
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "server.js"]

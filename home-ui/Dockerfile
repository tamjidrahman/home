# The page in web/ is built in the home-mobile repo, so there is nothing to build here.
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY server.mjs package.json ./
COPY public ./public
COPY web ./web
USER node
EXPOSE 3000
CMD ["node", "server.mjs"]

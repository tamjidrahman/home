# home.basha.cloud: the app built as a page, and the small server in front of it.
FROM node:24-alpine AS build
WORKDIR /app
ENV CI=1 EXPO_NO_TELEMETRY=1 EXPO_PUBLIC_SERVED_PAGE=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run check
# Every icon set comes along, and the app draws from two.
RUN npx expo export --platform web --output-dir web \
  && find web/assets -path '*react-native-vector-icons*' -name '*.ttf' \
       ! -name 'Ionicons.*' ! -name 'MaterialCommunityIcons.*' -delete

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY server/server.mjs ./
COPY server/public ./public
COPY --from=build /app/web ./web
USER node
EXPOSE 3000
CMD ["node", "server.mjs"]

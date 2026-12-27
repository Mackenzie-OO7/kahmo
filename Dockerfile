# Builds the site and the history service into one small image.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY packages/disguise/package.json packages/disguise/
COPY apps/wallet/package.json apps/wallet/
COPY services/history/package.json services/history/
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 DATA=/data BEHIND_PROXY=1
COPY --from=build /app/services/history/dist services/history/dist
COPY --from=build /app/apps/wallet/dist apps/wallet/dist
RUN mkdir /data && chown node /data
USER node
VOLUME /data
EXPOSE 8080
CMD ["node", "services/history/dist/serve.mjs"]

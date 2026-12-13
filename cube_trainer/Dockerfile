FROM node:24-alpine AS build
WORKDIR /src
COPY app/package.json app/package-lock.json ./
RUN npm ci
COPY app/ ./
RUN npm run build

FROM node:24-alpine
WORKDIR /opt/cube
COPY app/package.json app/server.js ./
COPY app/src/cube.js ./src/
COPY --from=build /src/dist ./dist
EXPOSE 8099
CMD ["node", "server.js"]

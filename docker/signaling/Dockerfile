FROM node:20-alpine

WORKDIR /app

COPY docker/signaling/package.json /app/package.json
COPY docker/signaling/server.js /app/server.js

RUN npm install --omit=dev

EXPOSE 8080

CMD ["node", "server.js"]

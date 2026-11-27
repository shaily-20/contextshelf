FROM node:20-alpine
ENV NODE_ENV=production PORT=3000 DATA_FILE=/app/data/items.json
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev && npm cache clean --force
COPY src ./src
COPY public ./public
EXPOSE 3000
VOLUME ["/app/data"]
USER node
CMD ["node", "src/server.js"]

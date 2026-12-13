# Web app for local development (docker compose): the Vite dev server with hot reload.
# The source folder is mounted over /app; node_modules stay inside the container.
FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173", "--strictPort"]

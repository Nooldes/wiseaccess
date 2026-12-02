# Build frontend assets
FROM node:20-alpine AS build-web
WORKDIR /app/web-app
COPY web-app/package*.json ./
RUN npm install
COPY web-app/ ./
RUN npm run build

# Production image
FROM node:20-alpine
WORKDIR /app

# Backend dependencies
COPY backend/package*.json ./backend/
RUN npm --prefix backend install --omit=dev

# Backend source
COPY backend/ ./backend/

# Bundle frontend assets into backend
COPY --from=build-web /app/web-app/dist ./backend/src/dist

# Set environment defaults
ENV PORT=80
ENV NODE_ENV=production

EXPOSE 80

# Start the unified server
CMD ["node", "backend/src/server.js"]

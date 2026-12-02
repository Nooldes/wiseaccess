# Multi-stage build keeps runtime image small and limits shipped tooling.
# Stage 1 compiles the Vite app into static assets under /app/dist.
FROM node:20-alpine AS build
WORKDIR /app

# Copy dependency manifests first to maximize Docker layer cache reuse
# when application source changes but dependencies do not.
COPY package*.json ./

# Install project dependencies required for production build output.
RUN npm install

# Copy remaining source files and execute the production build.
COPY . .
RUN npm run build

# Stage 2 serves only static build artifacts using Nginx.
# This avoids shipping Node.js tooling in the runtime container.
FROM nginx:alpine

# Publish built frontend assets to the default Nginx web root.
COPY --from=build /app/dist /usr/share/nginx/html

# Replace default server config with SPA-aware routing and API proxy rules.
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Expose container HTTP port and run Nginx in foreground mode.
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
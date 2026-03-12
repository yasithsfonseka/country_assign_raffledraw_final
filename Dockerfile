# Multi-stage build for frontend and backend
# Stage 1: Build the frontend
FROM node:22-alpine AS build-stage
WORKDIR /app

# Copy package files first for better caching
COPY package*.json ./

# Install dependencies with SSL workaround from sample
RUN npm config set strict-ssl false && \
    npm install

# Copy rest of the application and build
COPY . .
RUN npm run build

# Stage 2: Production environment
FROM node:22-alpine AS production-stage
WORKDIR /app

# Install production dependencies only
COPY package*.json ./
RUN npm config set strict-ssl false && \
    npm ci --only=production

# Copy server files
COPY server.js ./
COPY --from=build-stage /app/dist ./dist
COPY --from=build-stage /app/public ./public

# Create empty server-data.json if it doesn't exist
RUN echo "{}" > server-data.json

# Expose the server port (keeping your 3000)
EXPOSE 3000

# Environment variables
ENV PORT=3000
ENV HOST=0.0.0.0
ENV NODE_ENV=production

# Start the server
CMD ["node", "server.js"]

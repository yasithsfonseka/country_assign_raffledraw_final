# Multi-stage build for frontend and backend
# Stage 1: Build the frontend
FROM node:18-alpine AS build-stage
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

# Stage 2: Production environment
FROM node:18-alpine AS production-stage
WORKDIR /app

# Install production dependencies only
COPY package*.json ./
RUN npm ci --only=production

# Copy server files
COPY server.js ./
COPY --from=build-stage /app/dist ./dist
COPY --from=build-stage /app/public ./public

# Create empty server-data.json if it doesn't exist
# This will be mounted as a volume in docker-compose for persistence
RUN echo "{}" > server-data.json

# Expose the server port
EXPOSE 3000

# Environment variables
ENV PORT=3000
ENV HOST=0.0.0.0
ENV NODE_ENV=production

# Start the server
CMD ["node", "server.js"]

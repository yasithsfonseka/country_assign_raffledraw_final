#!/bin/bash

# Deployment script for Country Shuffle Application
# This script builds and starts the application using Docker Compose

# Ensure script is executable
# chmod +x deploy.sh

echo "🚀 Starting deployment..."

# 1. Check if required files exist on host to avoid mounting directories as files
if [ ! -f server-data.json ]; then
    echo "📝 Creating initial server-data.json..."
    echo "{}" > server-data.json
fi

# Ensure public folder configuration files exist
mkdir -p public
if [ ! -f public/countries.txt ]; then touch public/countries.txt; fi
if [ ! -f public/operators.txt ]; then touch public/operators.txt; fi
if [ ! -f public/robots.txt ]; then touch public/robots.txt; fi
if [ ! -f public/officers.json ]; then echo "[]" > public/officers.json; fi

# 2. Build the application
echo "🏗️ Building Docker containers..."
docker compose build

# 3. Start the application
echo "⚡ Starting Docker containers..."
docker compose up -d

# 4. Status Check
echo "📊 Deployment Status:"
docker compose ps

echo "✅ Deployment complete!"
echo "🌐 Frontend available on: http://localhost"
echo "🔌 API available on: http://localhost/api"
echo "💓 Health check: http://localhost/health"

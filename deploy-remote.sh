#!/bin/bash

# Configuration variables
LOCAL_IMAGE="country-shuffle"
REMOTE_IMAGE="country-shuffle"
REMOTE_SERVER="202.124.168.157"
REMOTE_USER="noble"
TAG="latest"
HOST_PORT="5000"      # Updated to port 5000 as requested
CONTAINER_PORT="3000"  # Keep 3000 (internal to container)
DOCKER_FILE_NAME="Dockerfile"

# Function to check if the last command was successful
check_error() {
    if [ $? -ne 0 ]; then
        echo "Error: $1"
        exit 1
    fi
}

# Step 1: Build Docker image locally with CORRECT PLATFORM for the server
echo "🏗️ Building Docker image locally for linux/amd64..."
# Using --platform linux/amd64 to fix the platform mismatch error
docker build --platform linux/amd64 -f "${DOCKER_FILE_NAME}" -t "${LOCAL_IMAGE}:${TAG}" .
check_error "Failed to build Docker image locally"

# Save the current image to a tar file
echo "💾 Saving Docker image to tar file..."
docker save ${LOCAL_IMAGE}:${TAG} > image.tar
check_error "Failed to save Docker image"

# Copy the tar file to remote server
echo "📤 Copying image to remote server (${REMOTE_SERVER})..."
scp image.tar ${REMOTE_USER}@${REMOTE_SERVER}:~/
check_error "Failed to copy image to remote server"

# Load and run the image on remote server
echo "🚀 Loading and running image on remote server..."
ssh ${REMOTE_USER}@${REMOTE_SERVER} << EOF
    # Load the image
    echo "📦 Loading Docker image..."
    docker load < ~/image.tar
    
    # Stop and remove existing container if it exists
    echo "🛑 Stopping existing container '${REMOTE_IMAGE}' if it exists..."
    docker stop ${REMOTE_IMAGE} 2>/dev/null || true
    docker rm ${REMOTE_IMAGE} 2>/dev/null || true
    
    # Run the new container
    mkdir -p ~/country-shuffle-data
    if [ ! -f ~/country-shuffle-data/server-data.json ]; then
        echo "{}" > ~/country-shuffle-data/server-data.json
    fi

    echo "⚡ Starting the new container on port ${HOST_PORT}..."
    docker run -d \
        --name ${REMOTE_IMAGE} \
        -p ${HOST_PORT}:${CONTAINER_PORT} \
        -v ~/country-shuffle-data/server-data.json:/app/server-data.json \
        --restart unless-stopped \
        ${REMOTE_IMAGE}:${TAG}
    
    if [ \$? -ne 0 ]; then
        echo "Failed to run Docker container on port ${HOST_PORT}. Check if this port is free on your server."
        exit 1
    fi
    
    # Verify container is running
    docker ps | grep ${REMOTE_IMAGE}
    
    # Cleanup remote tar
    rm ~/image.tar
EOF
check_error "Failed to execute commands on remote server"

# Cleanup local tar file
echo "🧹 Cleaning up local files..."
rm image.tar

echo "✅ Deployment completed successfully!"
echo "🌐 You can access your application at: http://${REMOTE_SERVER}:${HOST_PORT}"

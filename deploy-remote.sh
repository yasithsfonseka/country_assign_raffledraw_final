#!/bin/bash

# Configuration variables
LOCAL_IMAGE="country-shuffle-test"
REMOTE_IMAGE="country-shuffle-test"
REMOTE_SERVER="202.124.168.157" # Updated to your server IP
REMOTE_USER="noble"             # Updated to your username
TAG="latest"
HOST_PORT="5000"      
CONTAINER_PORT="3000"  
DOCKER_FILE_NAME="Dockerfile"

# Function to check if the last command was successful
check_error() {
    if [ $? -ne 0 ]; then
        echo "Error: $1"
        exit 1
    fi
}

# Step 1: Build Docker image locally
echo "🏗️ Building Docker image locally for linux/amd64..."
docker build --platform linux/amd64 -f "${DOCKER_FILE_NAME}" -t "${LOCAL_IMAGE}:${TAG}" .
check_error "Failed to build Docker image locally"

# Save the current image to a tar file
echo "💾 Saving Docker image to tar file..."
docker save ${LOCAL_IMAGE}:${TAG} > image-test.tar
check_error "Failed to save Docker image"

# Copy the tar file to remote server
echo "📤 Copying image to remote server (${REMOTE_SERVER})..."
scp image-test.tar ${REMOTE_USER}@${REMOTE_SERVER}:~/
check_error "Failed to copy image to remote server"

# Load and run the image on remote server
echo "🚀 Loading and running image on remote server..."
ssh ${REMOTE_USER}@${REMOTE_SERVER} << EOF
    # Load the image using sudo
    echo "📦 Loading Docker image as root..."
    sudo docker load < ~/image-test.tar
    
    # Stop and remove existing container if it exists
    echo "🛑 Stopping existing container '${REMOTE_IMAGE}'..."
    sudo docker stop ${REMOTE_IMAGE} 2>/dev/null || true
    sudo docker rm ${REMOTE_IMAGE} 2>/dev/null || true
    
    # Setup data directory and config files with sudo
    echo "📁 Setting up data directories and config files..."
    sudo mkdir -p /root/country-shuffle-data/public

    # Create files if they don't exist on the remote server
    if ! sudo test -f /root/country-shuffle-data/server-data.json; then
        echo "{}" | sudo tee /root/country-shuffle-data/server-data.json > /dev/null
    fi
    if ! sudo test -f /root/country-shuffle-data/public/countries.txt; then
        echo "" | sudo tee /root/country-shuffle-data/public/countries.txt > /dev/null
    fi
    if ! sudo test -f /root/country-shuffle-data/public/operators.txt; then
        echo "" | sudo tee /root/country-shuffle-data/public/operators.txt > /dev/null
    fi
    if ! sudo test -f /root/country-shuffle-data/public/officers.json; then
        echo "[]" | sudo tee /root/country-shuffle-data/public/officers.json > /dev/null
    fi

    # Sync local config files to the remote data directory
    echo "🔄 Syncing latest configuration files..."
    rsync -avz -e ssh ./public/ /root/country-shuffle-data/public/
    scp ./server-data.json ${REMOTE_USER}@${REMOTE_SERVER}:/root/country-shuffle-data/server-data.json

    echo "⚡ Starting the new container on port ${HOST_PORT}..."
    sudo docker run -d \
        --name ${REMOTE_IMAGE} \
        -p ${HOST_PORT}:${CONTAINER_PORT} \
        -v /root/country-shuffle-data/server-data.json:/app/server-data.json \
        -v /root/country-shuffle-data/public/countries.txt:/app/public/countries.txt \
        -v /root/country-shuffle-data/public/operators.txt:/app/public/operators.txt \
        -v /root/country-shuffle-data/public/officers.json:/app/public/officers.json \
        --restart unless-stopped \
        ${REMOTE_IMAGE}:${TAG}
    
    if [ \$? -ne 0 ]; then
        echo "Failed to run Docker container. Check if port ${HOST_PORT} is free."
        exit 1
    fi
    
    # Verify container is running
    sudo docker ps | grep ${REMOTE_IMAGE}
    
    # Cleanup remote tar
    rm ~/image-test.tar
EOF
check_error "Failed to execute commands on remote server"

# Cleanup local tar file
echo "🧹 Cleaning up local files..."
rm image-test.tar

echo "✅ Deployment completed successfully!"
echo "🌐 You can access your application at: http://${REMOTE_SERVER}:${HOST_PORT}"

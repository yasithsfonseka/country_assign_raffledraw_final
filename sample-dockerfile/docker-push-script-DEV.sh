


#!/bin/bash

# Configuration variables
LOCAL_IMAGE="pnr-user-management-frontend"
REMOTE_IMAGE="pnr-user-management-frontend"
REMOTE_SERVER="10.10.220.15"
REMOTE_USER="root"
TAG="latest"
HOST_PORT="7700"  # Port on the host machine
CONTAINER_PORT="7700"  # Port inside the container
FILE_LOCATION="docker-compose.dev.yml"
DOCKER_FILE_NAME="Dockerfile.dev"


# Function to check if the last command was successful
check_error() {
    if [ $? -ne 0 ]; then
        echo "Error: $1"
        exit 1
    fi
}

# Step 1: Build Docker image locally
echo "Building Docker image locally..."
docker build -f "${DOCKER_FILE_NAME}" -t "${LOCAL_IMAGE}:${TAG}" .
docker-compose -f "${FILE_LOCATION}" up --build -d
check_error "Failed to build Docker image"

# Save the current image to a tar file
echo "Saving Docker image to tar file..."
docker save ${LOCAL_IMAGE}:${TAG} > image.tar
check_error "Failed to save Docker image"

# Copy the tar file to remote server
echo "Copying image to remote server..."
scp image.tar ${REMOTE_USER}@${REMOTE_SERVER}:~/
check_error "Failed to copy image to remote server"

# Load and run the image on remote server
echo "Loading and running image on remote server..."
ssh ${REMOTE_USER}@${REMOTE_SERVER} << EOF
    # Load the image
    docker load < image.tar
    if [ \$? -ne 0 ]; then
        echo "Failed to load Docker image on remote server"
        exit 1
    fi
    
    # Stop and remove existing container if it exists
    echo "Stop and remove existing container if it exists"
    docker stop ${REMOTE_IMAGE} 2>/dev/null || true
    docker rm ${REMOTE_IMAGE} 2>/dev/null || true
    
    # Run the new container with port mapping
    docker run -d \
        --name ${REMOTE_IMAGE} \
        -p ${HOST_PORT}:${CONTAINER_PORT} \
        ${REMOTE_IMAGE}:${TAG}
    if [ \$? -ne 0 ]; then
        echo "Failed to run Docker container on remote server"
        exit 1
    fi
    
    # Verify container is running
    docker ps | grep ${REMOTE_IMAGE}
    if [ \$? -ne 0 ]; then
        echo "Container is not running after deployment"
        exit 1
    fi
    
    # Cleanup
    rm image.tar
EOF
check_error "Failed to execute commands on remote server"

# Cleanup local tar file
echo "Cleaning up local files..."
rm image.tar
check_error "Failed to clean up local files"

echo "Deployment completed successfully!"
echo "You can access your application at: http://${REMOTE_SERVER}:${HOST_PORT}"
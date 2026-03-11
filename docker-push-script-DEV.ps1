# PowerShell script for Angular Docker deployment

$LOCAL_IMAGE = "angular-frontend-dev"
$REMOTE_IMAGE = "angular-frontend-dev"
$REMOTE_SERVER = "10.10.220.15"
$REMOTE_USER = "root"
$TAG = "latest-dev"
$HOST_PORT = "4202"
$CONTAINER_PORT = "4202"
$FILE_LOCATION = "docker-compose.dev.yml"
$DOCKER_FILE_NAME = "Dockerfile.dev"
$TAR_FILE = "angular-image-dev.tar"

function Check-Error {
    param ([string]$message)
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Error: $message" -ForegroundColor Red
        exit 1
    }
}

# Step 1: Build Docker image
Write-Host "Building Angular Docker image..."
docker build -f ${DOCKER_FILE_NAME} -t "${LOCAL_IMAGE}:${TAG}" .
Check-Error "Failed to build Docker image"

# Step 2: Start container locally
Write-Host "Starting container locally for testing..."
docker-compose -f $FILE_LOCATION up -d
Check-Error "Failed to start local container"

Start-Sleep -Seconds 5

# Step 3: Verify container is running
$containerRunning = docker ps | Select-String $LOCAL_IMAGE
if (-not $containerRunning) {
    Write-Warning "Container might not be running correctly. Check logs before continuing."
    $response = Read-Host "Continue with deployment? (y/n)"
    if ($response -ne "y" -and $response -ne "Y") {
        Write-Host "Deployment aborted."
        exit 1
    }
}

# Step 4: Stop local container
Write-Host "Stopping local container..."
docker-compose -f $FILE_LOCATION down
Check-Error "Failed to stop local container"

# Step 5: Save image to tar
Write-Host "Saving Docker image to tar file..."
docker save "${LOCAL_IMAGE}:${TAG}" -o ${TAR_FILE}
Check-Error "Failed to save Docker image"

# Step 6: Copy image to remote server
Write-Host "Copying image to remote server..."
scp $TAR_FILE "${REMOTE_USER}@${REMOTE_SERVER}:~/"
Check-Error "Failed to copy image to remote"

# Step 7: Run commands on remote server
Write-Host "Deploying on remote server..."
ssh ${REMOTE_USER}@${REMOTE_SERVER} @"
docker load < $TAR_FILE || exit 1

docker stop ${REMOTE_IMAGE} 2>/dev/null || true
docker rm ${REMOTE_IMAGE} 2>/dev/null || true

docker run -d --name ${REMOTE_IMAGE} -p ${HOST_PORT}:${CONTAINER_PORT} --restart unless-stopped ${REMOTE_IMAGE}:${TAG} || exit 1

docker ps | grep ${REMOTE_IMAGE} || (echo 'Container not running' && exit 1)

docker logs ${REMOTE_IMAGE} | tail -n 20

rm $TAR_FILE
"@
Check-Error "Remote deployment failed"

# Step 8: Clean up local tar
Write-Host "Cleaning up local tar file..."
Remove-Item $TAR_FILE -Force
Check-Error "Failed to clean local tar"

# Done
Write-Host "====================================================="
Write-Host "Angular deployment completed successfully!" -ForegroundColor Green
Write-Host "App available at: http://${REMOTE_SERVER}:${HOST_PORT}"
Write-Host "====================================================="

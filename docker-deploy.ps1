# PowerShell script for Country Assignment System Docker deployment

$LOCAL_IMAGE = "country-assignment"
$REMOTE_IMAGE = "country-assignment"
$REMOTE_SERVER = "10.10.220.15"
$REMOTE_USER = "root"
$TAG = "latest"
$HOST_PORT = "3000"
$CONTAINER_PORT = "3000"
$FILE_LOCATION = "docker-compose.yml"
$DOCKER_FILE_NAME = "Dockerfile"
$TAR_FILE = "country-assignment-image.tar"

function Check-Error {
    param ([string]$message)
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Error: $message" -ForegroundColor Red
        exit 1
    }
}

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "Country Assignment System Docker Deployment" -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan

# Step 1: Build Docker image
Write-Host "Building Country Assignment Docker image..."
docker build -f ${DOCKER_FILE_NAME} -t "${LOCAL_IMAGE}:${TAG}" .
Check-Error "Failed to build Docker image"

Write-Host "✅ Docker image built successfully!" -ForegroundColor Green

# Step 2: Save Docker image to tar file
Write-Host "Saving Docker image to tar file..."
docker save "${LOCAL_IMAGE}:${TAG}" -o $TAR_FILE
Check-Error "Failed to save Docker image"

# Step 3: Copy to remote server
Write-Host "Copying image to remote server ${REMOTE_SERVER}..."
scp $TAR_FILE ${REMOTE_USER}@${REMOTE_SERVER}:~/
Check-Error "Failed to copy to remote server"

# Step 4: Load and run on remote server
Write-Host "Deploying to remote server..."
ssh ${REMOTE_USER}@${REMOTE_SERVER} @"
echo 'Loading Docker image...'
docker load < $TAR_FILE || exit 1

echo 'Stopping existing container...'
docker stop country-assignment-app 2>/dev/null || true
docker rm country-assignment-app 2>/dev/null || true

echo 'Creating data directory...'
mkdir -p /app/data || true

echo 'Running new container...'
docker run -d `
  --name country-assignment-app `
  -p ${HOST_PORT}:${CONTAINER_PORT} `
  -v /app/data:/app/data `
  -v /app/server-data.json:/app/server-data.json `
  --restart unless-stopped `
  ${REMOTE_IMAGE}:${TAG} || exit 1

echo 'Checking container status...'
docker ps | grep country-assignment-app || (echo 'Container not running' && exit 1)

echo 'Showing recent logs...'
docker logs country-assignment-app | tail -n 10

echo 'Cleaning up...'
rm $TAR_FILE
"@
Check-Error "Remote deployment failed"

# Step 5: Clean up local tar
Write-Host "Cleaning up local tar file..."
Remove-Item $TAR_FILE -Force
Check-Error "Failed to clean local tar"

# Done
Write-Host "=====================================================" -ForegroundColor Green
Write-Host "Country Assignment System deployment completed!" -ForegroundColor Green
Write-Host "🌐 Application available at: http://${REMOTE_SERVER}:${HOST_PORT}" -ForegroundColor Green
Write-Host "📊 Health check: http://${REMOTE_SERVER}:${HOST_PORT}/api/health" -ForegroundColor Green
Write-Host "=====================================================" -ForegroundColor Green

Write-Host "📋 What's running in the container:" -ForegroundColor Yellow
Write-Host "  ✅ Frontend (React/Vite) - Served from /dist" -ForegroundColor White
Write-Host "  ✅ Backend (Node.js/Express) - API on port 3000" -ForegroundColor White
Write-Host "  ✅ Real-time Updates (SSE) - /api/updates" -ForegroundColor White
Write-Host "  ✅ Static Files - /public directory" -ForegroundColor White
Write-Host "  ✅ Data Persistence - /app/data mounted" -ForegroundColor White

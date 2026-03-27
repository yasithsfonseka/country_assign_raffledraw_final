# 🚀 Server Deployment Guide

## 📋 Required Changes for Server Deployment

### 1. **Frontend Configuration** (`src/components/CountryAssignment.tsx`)

**By default, the server is set to use relative URLs in production:**
```typescript
if (isProduction) {
  return {
    API_BASE_URL: "/api",
    WEBSOCKET_URL: `ws://${window.location.host}/ws`,
    SSE_URL: "/api/updates"
  };
}
```
This is the recommended setting for Docker/Nginx deployments as it avoids CORS issues.

**If your API is on a DIFFERENT server/subdomain, update these:**
- `API_BASE_URL: "https://your-api-domain.com/api"`
- `SSE_URL: "https://your-api-domain.com/api/updates"`
- `WEBSOCKET_URL: "wss://your-api-domain.com"`

### 2. **Server Configuration** (`server.js`)

**Already configured for production:**
- ✅ Listens on `0.0.0.0` (all interfaces)
- ✅ Uses environment variables for PORT
- ✅ CORS enabled for cross-origin requests
- ✅ Server-Sent Events for real-time updates

### 3. **Build for Production**

```bash
# Build the frontend
npm run build

# The build will be in the `dist/` folder
```

### 4. **Deployment Options**

#### **Option A: Simple Node.js Deployment**
```bash
# Upload files to server
# Install dependencies
npm install --production

# Start server
npm run server
```

#### **Option B: Using PM2 (Recommended)**
```bash
# Install PM2
npm install -g pm2

# Start server with PM2
pm2 start server.js --name "country-assignment"

# View logs
pm2 logs country-assignment

# Restart server
pm2 restart country-assignment
```

#### **Option C: Docker Deployment**
```dockerfile
# Dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
EXPOSE 3001
CMD ["node", "server.js"]
```

### 5. **Environment Variables**

Create `.env` file on server:
```env
PORT=3001
HOST=0.0.0.0
NODE_ENV=production
```

### 6. **Reverse Proxy (Nginx Example)**

```nginx
server {
    listen 80;
    server_name your-domain.com;

    # Frontend static files
    location / {
        root /path/to/dist;
        try_files $uri $uri/ /index.html;
    }

    # API endpoints
    location /api {
        proxy_pass http://localhost:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

### 7. **HTTPS Setup**

For production, use HTTPS:
```typescript
// Update frontend URLs for HTTPS
const API_BASE_URL = "https://your-domain.com/api";
const SSE_URL = "https://your-domain.com/api/updates";
const WEBSOCKET_URL = "wss://your-domain.com"; // Note: wss:// for secure
```

### 8. **Database (Optional)**

For better persistence, replace file storage with a database:
- MongoDB
- PostgreSQL
- Redis (for real-time data)

### 9. **Firewall Configuration**

Make sure these ports are open:
- `80` (HTTP)
- `443` (HTTPS)
- `3001` (API server - can be internal)

### 10. **Testing the Deployment**

1. **Health Check:** `https://your-domain.com/api/health`
2. **Frontend:** `https://your-domain.com`
3. **Real-time Updates:** Test with multiple browsers

## 🔧 Quick Deployment Checklist

- [ ] Update domain URLs in `CountryAssignment.tsx`
- [ ] Build frontend: `npm run build`
- [ ] Upload files to server
- [ ] Install dependencies: `npm install --production`
- [ ] Set environment variables
- [ ] Configure reverse proxy (optional)
- [ ] Set up SSL certificate
- [ ] Test all functionality
- [ ] Monitor server logs

## 🌐 Access URLs After Deployment

- **Frontend:** `https://your-domain.com`
- **API Health:** `https://your-domain.com/api/health`
- **Real-time Updates:** `https://your-domain.com/api/updates`

## 📱 Multi-User Testing

1. Open `https://your-domain.com` in multiple browsers
2. Make assignments in one browser
3. Verify updates appear in other browsers instantly
4. Check server logs for real-time connections

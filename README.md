# Welcome to your Lovable project

## Project info

**URL**: https://lovable.dev/projects/REPLACE_WITH_PROJECT_ID

## How can I edit this code?

There are several ways of editing your application.

**Use Lovable**

Simply visit the [Lovable Project](https://lovable.dev/projects/REPLACE_WITH_PROJECT_ID) and start prompting.

Changes made via Lovable will be committed automatically to this repo.

**Use your preferred IDE**

If you want to work locally using your own IDE, you can clone this repo and push changes. Pushed changes will also be reflected in Lovable.

The only requirement is having Node.js & npm installed - [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating)

Follow these steps:

```sh
# Step 1: Clone the repository using the project's Git URL.
git clone <YOUR_GIT_URL>

# Step 2: Navigate to the project directory.
cd <YOUR_PROJECT_NAME>

# Step 3: Install the necessary dependencies.
npm i

# Step 4: Start the development server with auto-reloading and an instant preview.
npm run dev
```

**Edit a file directly in GitHub**

- Navigate to the desired file(s).
- Click the "Edit" button (pencil icon) at the top right of the file view.
- Make your changes and commit the changes.

**Use GitHub Codespaces**

- Navigate to the main page of your repository.
- Click on the "Code" button (green button) near the top right.
- Select the "Codespaces" tab.
- Click on "New codespace" to launch a new Codespace environment.
- Edit files directly within the Codespace and commit and push your changes once you're done.

## What technologies are used for this project?

This project is built with:

- Vite
- TypeScript
- React
- shadcn-ui
- Tailwind CSS

## How can I deploy this project?

Simply open [Lovable](https://lovable.dev/projects/REPLACE_WITH_PROJECT_ID) and click on Share -> Publish.

## Can I connect a custom domain to my Lovable project?

Yes, you can!

To connect a domain, navigate to Project > Settings > Domains and click Connect Domain.

Read more here: [Setting up a custom domain](https://docs.lovable.dev/features/custom-domain#custom-domain)

## 🎯 Country Assignment System

A real-time country assignment system with NDC confirmation, PDF generation, and multi-user synchronization.

## 🚀 Features

- ✅ **NDC Confirmation System** - Enter NDC numbers to assign countries
- ✅ **Real-time Updates** - Multi-user synchronization via Server-Sent Events
- ✅ **PDF Generation** - Automatic certificates after assignment
- ✅ **Country Limits** - Dynamic country assignment limits
- ✅ **Pre-assigned NDCs** - Special NDCs auto-assign to specific countries
- ✅ **Responsive Design** - Works on desktop and mobile
- ✅ **Export to Excel** - Download assignment data
- ✅ **Auto-save Option** - Toggle for automatic file downloads

## 📋 Prerequisites

- Node.js 18+ installed
- npm or yarn package manager
- Modern web browser (Chrome, Firefox, Safari, Edge)

## 🔧 Installation & Setup

### 1. Clone/Download Project
```bash
git clone <repository-url>
cd country-quest-shuffle-main
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Environment Configuration

#### **Development (Default)**
No configuration needed - uses automatic detection:
- Frontend automatically detects if running locally or on network
- Backend runs on port `3000`
- Frontend runs on port `8080` (or available port)

#### **Production Deployment**
Create `.env` file in project root:
```env
# Production Environment Variables
VITE_API_BASE_URL=https://your-domain.com/api
VITE_WEBSOCKET_URL=wss://your-domain.com
VITE_SSE_URL=https://your-domain.com/api/updates
```

## 🚀 Running the Application

### Development Mode

#### **Option 1: Start Both Servers Together**
```bash
npm start
```

#### **Option 2: Start Separately**
```bash
# Terminal 1 - Backend Server
node server.js

# Terminal 2 - Frontend Development
npm run dev
```

#### **Access URLs**
- **Frontend**: http://localhost:8080/
- **Backend API**: http://localhost:3000/api
- **Health Check**: http://localhost:3000/api/health

### Production Mode

#### **Build for Production**
```bash
npm run build
# Creates optimized build in 'dist/' folder
```

#### **Start Production Server**
```bash
npm run server
```

## 🌐 Deployment Guide

### **Server Requirements**
- Node.js 18+ 
- 2GB RAM minimum
- 1GB disk space minimum

### **Deployment Steps**

#### **1. Prepare Production Configuration**
Update `src/components/CountryAssignment.tsx`:
```typescript
// Lines 40-44 - Update for your domain
if (isProduction) {
  return {
    API_BASE_URL: "https://your-domain.com/api",
    WEBSOCKET_URL: "wss://your-domain.com",
    SSE_URL: "https://your-domain.com/api/updates"
  };
}
```

#### **2. Build Frontend**
```bash
npm run build
# Creates optimized build in 'dist/' folder
```

#### **3. Upload to Server**
```bash
# Upload entire project to server
scp -r ./dist/ user@your-server:/var/www/country-assignment/
scp -r ./server.js user@your-server:/var/www/country-assignment/
scp -r ./package.json user@your-server:/var/www/country-assignment/
```

#### **4. Install Dependencies on Server**
```bash
ssh user@your-server
cd /var/www/country-assignment/
npm install --production
```

#### **5. Start Application**
```bash
# Simple start
npm run server

# Or use PM2 for production (recommended)
npm install -g pm2
pm2 start server.js --name "country-assignment"
pm2 startup
pm2 save
```

### **6. Reverse Proxy (Nginx Configuration)**

Create `/etc/nginx/sites-available/country-assignment`:
```nginx
server {
    listen 80;
    server_name your-domain.com;

    # Frontend static files
    location / {
        root /var/www/country-assignment/dist;
        try_files $uri $uri/ /index.html;
    }

    # API endpoints
    location /api {
        proxy_pass http://localhost:3000;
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

### **7. SSL/HTTPS Setup**
```bash
# Install SSL certificate
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com

# Nginx will auto-configure for HTTPS
```

## 📁 File Structure

```
country-quest-shuffle-main/
├── src/
│   ├── components/
│   │   └── CountryAssignment.tsx    # Main React component
│   └── ...                         # Other React components
├── public/
│   ├── countries.txt               # Country list with limits
│   └── operators.txt              # NDC numbers list
├── server.js                      # Express backend server
├── server-data.json               # Server storage (development)
├── package.json                  # Dependencies and scripts
├── vite.config.ts               # Vite configuration
└── dist/                        # Production build output
```

## ⚙️ Configuration Files

### **countries.txt Format**
```
CountryName:Limit
Pakistan:10
India:11
Indonesia:11
Malaysia:11
```

### **operators.txt Format**
```
NDC-150
NDC-151
NDC-152
...
```

### **server-data.json Format**
```json
{
  "assignments": {
    "1": {
      "country": "Indonesia",
      "lockedAt": 1773200353396,
      "selectedAt": 1773200353396
    }
  },
  "countryLimits": {
    "Pakistan": 10,
    "India": 11,
    "Indonesia": 11,
    "Malaysia": 11
  },
  "lastUpdated": 1773203114942
}
```

## 🔧 Configuration Changes Required

### **For Port Changes**

#### **Backend Port (Default: 3000)**
Update `server.js`:
```javascript
const PORT = 3001; // Change this line
```

#### **Frontend Port (Auto-detected)**
Vite automatically finds available port starting from 8080

#### **CORS Configuration**
Update `server.js` if you change ports:
```javascript
app.use(cors({
  origin: [
    'http://localhost:8081', 
    'http://10.7.113.137:8081',
    'http://localhost:5173', 
    'http://10.7.113.137:5173',
    'http://localhost:8082',      // Add your frontend port
    'http://10.7.113.137:8082',  // Add your network URLs
    // Add all URLs you'll use
  ],
  credentials: true
}));
```

### **For Domain Changes**

#### **Development URLs**
Update `src/components/CountryAssignment.tsx`:
```typescript
// Lines 53-57 - Update localhost ports if needed
if (isLocalhost) {
  return {
    API_BASE_URL: "http://localhost:3000/api",    // Update port
    WEBSOCKET_URL: "ws://localhost:3000",         // Update port
    SSE_URL: "http://localhost:3000/api/updates"  // Update port
  };
}
```

#### **Production URLs**
```typescript
// Lines 40-44 - Update for your domain
if (isProduction) {
  return {
    API_BASE_URL: "https://your-domain.com/api",
    WEBSOCKET_URL: "wss://your-domain.com",
    SSE_URL: "https://your-domain.com/api/updates"
  };
}
```

### **For Pre-assigned NDCs**
Update `src/components/CountryAssignment.tsx`:
```typescript
// Around line 35 - Update pre-assigned NDCs
const PRE_ASSIGNED_NDCS: { [key: string]: string } = {
  "NDC-150": "Indonesia",    // Add your pre-assignments
  "NDC-184": "Indonesia",    // Add more as needed
};
```

## 🚨 Troubleshooting

### **Port Already in Use**
```bash
# Find process using port
netstat -ano | findstr :3000

# Kill process (Windows)
taskkill /PID [PID] /F

# Kill process (Linux/Mac)
kill -9 [PID]
```

### **Real-time Updates Not Working**

#### **Check CORS Configuration**
Ensure frontend URL is in CORS origins list in `server.js`

#### **Check Network Tab**
Open browser developer tools → Network tab to see connection errors

#### **Check Console**
Open browser developer tools → Console for error messages

#### **Verify URLs**
Frontend and backend must use same hostname:
- Frontend: `http://10.7.113.137:8080/`
- Backend: `http://10.7.113.137:3000/api` 
- Backend: `http://localhost:3000/api` 

### **Build Errors**
```bash
# Clear node modules
rm -rf node_modules package-lock.json

# Reinstall
npm install

# Clear build cache
npm run build -- --force
```

### **Memory Issues**
```bash
# Use PM2 for production with memory limit
pm2 start server.js --name "country-assignment" --max-memory-restart 500M
```

## 📱 Testing

### **Unit Tests**
```bash
npm run test
```

### **E2E Tests**
```bash
npm run test:e2e
```

### **Manual Testing Checklist**

- [ ] NDC confirmation dialog works
- [ ] Real-time updates between browsers
- [ ] PDF generation after assignment
- [ ] Country limits enforced
- [ ] Pre-assigned NDCs work correctly
- [ ] Export to Excel functions
- [ ] Mobile responsive design
- [ ] Error handling works

## 📊 API Endpoints

### **GET /api/health**
Returns server health status
```json
{
  "status": "healthy",
  "timestamp": 1773203114942,
  "data": {
    "assignmentsCount": 2,
    "connectedClients": 3
  }
}
```

### **GET /api/load**
Returns all server data (assignments + country limits)

### **GET /api/assignments**
Returns assignments only

### **GET /api/countries-limits**
Returns country limits from `countries.txt`

### **POST /api/save**
Saves assignments and country limits

### **POST /api/broadcast**
Broadcasts updates to connected clients

### **GET /api/updates**
Server-Sent Events endpoint for real-time updates

## 🔐 Security Considerations

### **Production Security**
- Use HTTPS in production
- Implement rate limiting
- Add authentication if needed
- Validate input data
- Use environment variables for secrets

### **CORS Security**
```javascript
// Restrict to specific domains in production
app.use(cors({
  origin: ['https://your-domain.com'],  // Only your domain
  credentials: true
}));
```

## 📈 Performance Optimization

### **Frontend**
- React.memo for expensive components
- Virtual scrolling for large lists
- Code splitting with lazy loading
- Image optimization

### **Backend**
- Redis for session storage
- Database for persistence
- CDN for static assets
- Compression middleware

## 🔄 Version Updates

### **Development Updates**
```bash
git pull origin main
npm install
npm run dev
```

### **Production Updates**
```bash
git pull origin main
npm run build
pm2 restart country-assignment
```

## 📞 Support

### **Common Issues**
1. **Port Conflicts** - Change ports in configuration
2. **CORS Errors** - Update origins list
3. **Real-time Not Working** - Check URL configuration
4. **Build Failures** - Clear cache and reinstall
5. **Memory Issues** - Use PM2 with limits

### **Debug Mode**
Add to `.env`:
```env
VITE_DEBUG=true
```

## 📄 License

MIT License - Feel free to use and modify

---

**🎯 For deployment support and issues, refer to the DEPLOYMENT.md file for detailed server configuration instructions.**

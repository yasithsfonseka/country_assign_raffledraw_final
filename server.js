import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

// Middleware
app.use(cors({
  origin: [
    'http://localhost:3000',
    'http://localhost:5173',
    'http://10.10.220.15:5000',
    'http://10.10.220.15:3001',
    'http://10.10.220.15:3000',
    'http://10.10.220.15',
    'http://localhost',
    'http://localhost:8080',
    'http://10.7.113.137:8080',
    'http://10.7.113.137:8081',
    'http://10.7.113.137:5173',
    'http://10.7.113.137:8082',
    'http://192.168.137.1:8082',
    'http://172.18.0.1:8082'
  ],
  credentials: true
}));
app.use(express.json());

// Server storage (in production, use a database)
let serverData = {
  assignments: {},
  countryLimits: {},
  lastUpdated: Date.now()
};

// Load existing data from file if exists
const dataFile = path.join(__dirname, 'server-data.json');
if (fs.existsSync(dataFile)) {
  try {
    const fileData = fs.readFileSync(dataFile, 'utf8');
    serverData = JSON.parse(fileData);
    console.log('📁 Loaded existing server data');
  } catch (error) {
    console.log('📝 Starting with fresh server data');
  }
}

// Safe async file writing function
async function saveServerDataToFile() {
  try {
    const tempFile = `${dataFile}.tmp`;
    await fs.promises.writeFile(tempFile, JSON.stringify(serverData, null, 2));
    await fs.promises.rename(tempFile, dataFile);
  } catch (error) {
    console.error('❌ Error saving server data:', error);
  }
}

// Save data to file periodically as a fallback
setInterval(() => {
  saveServerDataToFile();
}, 10000); // Save every 10 seconds

// Store all connected clients for real-time updates
const connectedClients = new Set();

// Load country limits from countries.txt file
app.get('/api/countries-limits', (req, res) => {
  try {
    const countriesFile = path.join(__dirname, 'public', 'countries.txt');
    if (fs.existsSync(countriesFile)) {
      const countriesText = fs.readFileSync(countriesFile, 'utf8');
      const countryLines = countriesText.split('\n').map(s => s.trim()).filter(Boolean);
      const limits = {};

      countryLines.forEach(line => {
        const parts = line.split(':');
        if (parts.length === 2) {
          const country = parts[0].trim();
          const limit = parseInt(parts[1].trim());
          if (country && !isNaN(limit)) {
            limits[country] = limit;
          }
        }
      });

      serverData.countryLimits = limits;
      console.log('🌍 Loaded country limits from file:', limits);
      res.json({ success: true, limits });
    } else {
      res.json({ success: false, error: 'countries.txt not found' });
    }
  } catch (error) {
    console.error('❌ Error loading country limits:', error);
    res.json({ success: false, error: error.message });
  }
});

// Real-time update endpoint using Server-Sent Events
app.get('/api/updates', (req, res) => {
  // Set CORS headers for SSE
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Cache-Control');

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*'
  });

  // Send initial data
  res.write(`data: ${JSON.stringify({ type: 'initial', data: serverData })}\n\n`);

  // Add client to connected clients
  connectedClients.add(res);

  // Remove client on disconnect
  req.on('close', () => {
    connectedClients.delete(res);
  });

  // Send periodic updates
  const interval = setInterval(() => {
    if (connectedClients.has(res)) {
      res.write(`data: ${JSON.stringify({ type: 'update', data: serverData, timestamp: Date.now() })}\n\n`);
    } else {
      clearInterval(interval);
    }
  }, 1000); // Send updates every second

  console.log('📡 Client connected to real-time updates');
});

// Broadcast to all connected clients
function broadcastToClients(data) {
  const message = `data: ${JSON.stringify({ type: 'broadcast', data, timestamp: Date.now() })}\n\n`;
  connectedClients.forEach(client => {
    try {
      client.write(message);
    } catch (error) {
      console.error('❌ Error sending to client:', error);
      connectedClients.delete(client);
    }
  });

  // Special handling for reset events
  if (data.reset) {
    console.log(`🔄 RESET broadcasted to ${connectedClients.size} clients - all assignments cleared`);
  } else {
    console.log(`📡 Broadcasted to ${connectedClients.size} clients`);
  }
}

// API Routes
app.post('/api/save', (req, res) => {
  try {
    const { assignments, countryLimits } = req.body;

    // Update server data
    if (assignments) serverData.assignments = { ...serverData.assignments, ...assignments };
    if (countryLimits) serverData.countryLimits = { ...serverData.countryLimits, ...countryLimits };
    serverData.lastUpdated = Date.now();

    console.log('💾 Data saved to server:', {
      assignmentsCount: Object.keys(serverData.assignments).length,
      countryLimitsCount: Object.keys(serverData.countryLimits).length
    });

    // Broadcast to all connected clients
    broadcastToClients({ assignments: serverData.assignments, countryLimits: serverData.countryLimits });

    // Save reliably to file immediately
    saveServerDataToFile();

    res.json({
      success: true,
      timestamp: serverData.lastUpdated,
      message: 'Data saved successfully'
    });
  } catch (error) {
    console.error('❌ Error saving data:', error);
    res.status(500).json({ success: false, error: 'Failed to save data' });
  }
});

app.get('/api/load', (req, res) => {
  try {
    console.log('📖 Data requested from server');
    // Ensure country limits are included in the response
    const responseData = {
      ...serverData,
      countryLimits: serverData.countryLimits || {}
    };
    res.json(responseData);
  } catch (error) {
    console.error('❌ Error loading data:', error);
    res.status(500).json({ error: 'Failed to load data' });
  }
});

app.get('/api/assignments', (req, res) => {
  try {
    res.json({ assignments: serverData.assignments });
  } catch (error) {
    console.error('❌ Error loading assignments:', error);
    res.status(500).json({ success: false, error: 'Failed to load assignments' });
  }
});

// Reset all data endpoint
app.get('/api/reset', (req, res) => {
  try {
    console.log('🔥 Reset requested via URL');
    
    // Clear assignments
    serverData.assignments = {};
    serverData.lastUpdated = Date.now();
    
    // Reload country limits from file
    try {
      const countriesFile = path.join(__dirname, 'public', 'countries.txt');
      if (fs.existsSync(countriesFile)) {
        const countriesText = fs.readFileSync(countriesFile, 'utf8');
        const countryLines = countriesText.split('\n').map(s => s.trim()).filter(Boolean);
        const limits = {};

        countryLines.forEach(line => {
          const parts = line.split(':');
          if (parts.length === 2) {
            const country = parts[0].trim();
            const limit = parseInt(parts[1].trim());
            if (country && !isNaN(limit)) {
              limits[country] = limit;
            }
          }
        });
        serverData.countryLimits = limits;
        console.log('🌍 Reloaded country limits during reset');
      }
    } catch (e) {
      console.error('⚠️ Error reloading limits during reset:', e);
    }

    // Save to file immediately
    saveServerDataToFile();
    
    // Broadcast reset to all connected clients
    broadcastToClients({ 
      reset: true, 
      assignments: {}, 
      countryLimits: serverData.countryLimits 
    });
    
    console.log('✅ All data reset successfully via URL');
    
    res.json({
      success: true,
      message: 'All assignments have been reset and country limits reloaded.',
      timestamp: serverData.lastUpdated
    });
  } catch (error) {
    console.error('❌ Error during reset:', error);
    res.status(500).json({ success: false, error: 'Failed to reset data' });
  }
});

app.post('/api/broadcast', (req, res) => {
  try {
    const { assignments, countryLimits } = req.body;

    // Update server data
    if (assignments) serverData.assignments = { ...serverData.assignments, ...assignments };
    if (countryLimits) serverData.countryLimits = { ...serverData.countryLimits, ...countryLimits };
    serverData.lastUpdated = Date.now();

    // Save to file immediately
    saveServerDataToFile();

    console.log('📡 Broadcast received and saved');

    res.json({
      success: true,
      timestamp: serverData.lastUpdated,
      message: 'Broadcast received successfully'
    });
  } catch (error) {
    console.error('❌ Error processing broadcast:', error);
    res.status(500).json({ success: false, error: 'Failed to process broadcast' });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: Date.now(),
    data: {
      assignmentsCount: Object.keys(serverData.assignments).length,
      countryLimitsCount: Object.keys(serverData.countryLimits).length,
      lastUpdated: serverData.lastUpdated
    }
  });
});

// Serve static files (for development)
app.use(express.static(path.join(__dirname, 'public')));

// Serve production frontend if it exists
const distPath = path.join(__dirname, 'dist');
if (fs.existsSync(distPath)) {
  console.log('📦 Serving production frontend from /dist');
  app.use(express.static(distPath));

  // SPA routing: send index.html for non-API routes
  app.get('*', (req, res) => {
    if (!req.path.startsWith('/api')) {
      res.sendFile(path.join(distPath, 'index.html'));
    }
  });
}

// Start server
const SERVER_PORT = process.env.PORT || PORT; // Use existing PORT or environment variable
const HOST = process.env.HOST || '0.0.0.0'; // Listen on all interfaces for production

app.listen(SERVER_PORT, HOST, () => {
  console.log(`🚀 Country Assignment Server running on:`);
  console.log(`   📍 Local: http://localhost:${PORT}`);
  console.log(`   🌐 Network: http://0.0.0.0:${PORT}`);
  console.log(`📊 API endpoints available:`);
  console.log(`   POST /api/save - Save data`);
  console.log(`   GET  /api/load - Load all data`);
  console.log(`   GET  /api/assignments - Load assignments only`);
  console.log(`   POST /api/broadcast - Broadcast changes`);
  console.log(`   GET  /api/health - Health check`);
  console.log(`   GET  /api/updates - Real-time updates (SSE)`);
  console.log(`📁 Data file: ${dataFile}`);
  console.log(`\n🔗 For frontend deployment, update these URLs:`);
  console.log(`   API_BASE_URL: "https://your-domain.com/api"`);
  console.log(`   SSE_URL: "https://your-domain.com/api/updates"`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n🛑 Shutting down server...');

  // Save final data
  try {
    fs.writeFileSync(dataFile, JSON.stringify(serverData, null, 2));
    console.log('💾 Final server data saved');
  } catch (error) {
    console.error('❌ Error saving final data:', error);
  }

  process.exit(0);
});

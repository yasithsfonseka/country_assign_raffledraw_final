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
    'http://10.7.113.235:8080',
    'http://192.168.137.235:8080',
    'http://202.124.168.157:8080',
    'http://202.124.168.157:80',
    'http://202.124.168.157',
    'http://10.7.113.235:8081',
    'http://10.7.113.235:5173',
    'http://10.7.113.235:8082',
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

  // Send periodic heartbeat (keep-alive) — real updates are pushed via broadcastToClients()
  const interval = setInterval(() => {
    if (connectedClients.has(res)) {
      res.write(`data: ${JSON.stringify({ type: 'heartbeat', timestamp: Date.now() })}\n\n`);
    } else {
      clearInterval(interval);
    }
  }, 10000); // Heartbeat every 10 seconds — real updates arrive instantly via broadcast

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

// Helper: count how many operators are assigned to each country (server-side)
function getServerCountryStats() {
  const stats = {};
  for (const assignment of Object.values(serverData.assignments || {})) {
    if (assignment && assignment.country) {
      stats[assignment.country] = (stats[assignment.country] || 0) + 1;
    }
  }
  return stats;
}

// API Routes
app.post('/api/save', (req, res) => {
  try {
    const { assignments, countryLimits, reset } = req.body;

    if (reset) {
      // Full reset: clear all assignments, then apply the (empty) incoming assignments
      serverData.assignments = {};
      console.log('🔄 Reset flag received — clearing all server assignments');
    }

    // ── Server-side limit enforcement (prevents race conditions) ──────────────
    // Only validate individual assignments (not bulk resets)
    if (!reset && assignments) {
      const limits = serverData.countryLimits || {};
      const violations = [];

      for (const [userId, assignment] of Object.entries(assignments || {})) {
        if (!assignment || !assignment.country) continue;

        const country = assignment.country;
        const limit = limits[country];
        if (!limit) continue; // No limit set for this country — allow

        // Count how many are already assigned to this country on the SERVER
        // Exclude the current userId in case this is a re-assignment
        let currentCount = 0;
        for (const [existingId, existing] of Object.entries(serverData.assignments || {})) {
          if (existingId !== String(userId) && existing && existing.country === country) {
            currentCount++;
          }
        }

        if (currentCount >= limit) {
          violations.push({ userId, country, limit, currentCount });
          console.warn(`⚠️ LIMIT EXCEEDED: ${country} is at ${currentCount}/${limit} — rejecting assignment for user ${userId}`);
        }
      }

      if (violations.length > 0) {
        // Reject the whole request and send back current server state so client can re-pick
        return res.status(409).json({
          success: false,
          error: 'Country limit exceeded',
          violations,
          // Send current server assignments so the client immediately re-syncs
          assignments: serverData.assignments,
          countryLimits: serverData.countryLimits
        });
      }
    }
    // ─────────────────────────────────────────────────────────────────────────

    // Update server data
    if (assignments) serverData.assignments = { ...serverData.assignments, ...assignments };
    if (countryLimits) serverData.countryLimits = { ...serverData.countryLimits, ...countryLimits };
    serverData.lastUpdated = Date.now();

    console.log('💾 Data saved to server:', {
      assignmentsCount: Object.keys(serverData.assignments).length,
      countryLimitsCount: Object.keys(serverData.countryLimits).length
    });

    // Broadcast to all connected clients — include reset flag so they can clear local state
    broadcastToClients({
      assignments: serverData.assignments,
      countryLimits: serverData.countryLimits,
      reset: reset ?? false
    });

    // Save reliably to file immediately
    saveServerDataToFile();

    res.json({
      success: true,
      timestamp: serverData.lastUpdated,
      message: reset ? 'Data reset successfully' : 'Data saved successfully'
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
// Show a confirmation page before resetting — visit this URL first
app.get('/api/reset', (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Reset Confirmation</title>
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
          font-family: 'Segoe UI', sans-serif;
          background: #0f172a;
          color: #e2e8f0;
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .card {
          background: #1e293b;
          border: 2px solid #ef4444;
          border-radius: 16px;
          padding: 40px;
          max-width: 480px;
          width: 90%;
          text-align: center;
          box-shadow: 0 0 40px rgba(239,68,68,0.2);
        }
        .icon { font-size: 56px; margin-bottom: 16px; }
        h1 { color: #ef4444; font-size: 24px; margin-bottom: 12px; }
        p { color: #94a3b8; font-size: 15px; line-height: 1.6; margin-bottom: 28px; }
        .warn { color: #fbbf24; font-weight: bold; }
        .btn-reset {
          display: inline-block;
          background: linear-gradient(135deg, #ef4444, #dc2626);
          color: white;
          font-size: 17px;
          font-weight: bold;
          padding: 14px 40px;
          border-radius: 10px;
          text-decoration: none;
          border: none;
          cursor: pointer;
          transition: transform 0.1s, box-shadow 0.1s;
          box-shadow: 0 4px 15px rgba(239,68,68,0.4);
        }
        .btn-reset:hover {
          transform: scale(1.05);
          box-shadow: 0 6px 20px rgba(239,68,68,0.6);
        }
        .btn-cancel {
          display: inline-block;
          margin-top: 16px;
          color: #64748b;
          font-size: 14px;
          text-decoration: underline;
          cursor: pointer;
          background: none;
          border: none;
        }
        .connected { color: #4ade80; font-size: 13px; margin-top: 20px; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="icon">⚠️</div>
        <h1>Reset All Assignments?</h1>
        <p>
          This will <span class="warn">permanently clear all country assignments</span>
          and notify all connected devices instantly.<br><br>
          Country limits will be reloaded from the <code>countries.txt</code> file.
        </p>
        <a href="/api/reset/confirm" class="btn-reset">🔄 Yes, Reset Everything</a>
        <br>
        <button class="btn-cancel" onclick="window.close()">Cancel</button>
        <div class="connected">
          Connected clients will receive the reset in real-time.
        </div>
      </div>
    </body>
    </html>
  `);
});

// Actual reset — called from the confirmation page button above
app.get('/api/reset/confirm', (req, res) => {
  try {
    console.log('🔥 Reset confirmed via URL');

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

    // Broadcast reset to ALL connected SSE clients instantly
    broadcastToClients({
      reset: true,
      assignments: {},
      countryLimits: serverData.countryLimits
    });

    console.log('✅ All data reset successfully via URL');

    // Show a success page
    res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Reset Complete</title>
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <style>
          body {
            font-family: 'Segoe UI', sans-serif;
            background: #0f172a;
            color: #e2e8f0;
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .card {
            background: #1e293b;
            border: 2px solid #22c55e;
            border-radius: 16px;
            padding: 40px;
            max-width: 420px;
            width: 90%;
            text-align: center;
            box-shadow: 0 0 40px rgba(34,197,94,0.2);
          }
          h1 { color: #22c55e; font-size: 24px; margin: 16px 0 12px; }
          p { color: #94a3b8; font-size: 15px; }
          a { color: #818cf8; text-decoration: underline; display: block; margin-top: 20px; }
        </style>
      </head>
      <body>
        <div class="card">
          <div style="font-size:56px">✅</div>
          <h1>Reset Complete!</h1>
          <p>All assignments have been cleared and all connected devices have been notified.</p>
          <a href="/">← Back to App</a>
        </div>
      </body>
      </html>
    `);
  } catch (error) {
    console.error('❌ Error during reset:', error);
    res.status(500).send('Failed to reset data');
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

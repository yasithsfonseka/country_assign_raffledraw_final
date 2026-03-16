import { useState, useEffect, useCallback, useRef } from "react";

// Constants
const COUNTRIES_URL = "/countries.txt";
const OPERATORS_URL = "/operators.txt";
const LOCK_DURATION_MS = 60 * 60 * 1000; // 1 hour
const OPERATOR_STATUS_URL = "/operator_status.txt";
const OPERATOR_DETAILS_URL = "/operator_details.txt";
const ASSIGNMENTS_KEY = "countryQuestAssignments";
const OPERATOR_NAMES_KEY = "countryQuestOperatorNames";
const COUNTRY_LIMITS_KEY = "countryQuestCountryLimits";
const SELECTION_TIME_KEY = "countryQuestSelectionTime";
const STORAGE_KEY = "country-assignments";
const SELECTION_START_TIME_KEY = "selection-start-time";
const SHUFFLE_DURATION = 1500;
const SHUFFLE_INTERVAL = 80;
const SELECTION_TIME_LIMIT_MS = 60 * 60 * 1000; // 1 hour

// Dynamic environment configuration
const isDevelopment = import.meta.env.DEV;
const isProduction = import.meta.env.PROD;

// Auto-detect current environment
const getEnvConfig = () => {
  // Check for environment variables first
  const envApiUrl = import.meta.env.VITE_API_BASE_URL;
  const envWsUrl = import.meta.env.VITE_WEBSOCKET_URL;
  const envSseUrl = import.meta.env.VITE_SSE_URL;

  if (envApiUrl && envWsUrl && envSseUrl) {
    return {
      API_BASE_URL: envApiUrl,
      WEBSOCKET_URL: envWsUrl,
      SSE_URL: envSseUrl
    };
  }

  // Fallback to environment detection
  if (isProduction) {
    // In Docker/Nginx setup, the API is served from the same origin
    return {
      API_BASE_URL: "/api",
      WEBSOCKET_URL: `ws://${window.location.host}/ws`,
      SSE_URL: "/api/updates"
    };
  }

  // Default development (current setup)
  // Detect if we're running on localhost vs netwo
  // Running on network - use same host as frontend but different port
  const currentHost = window.location.hostname;
  return {
    API_BASE_URL: `http://${currentHost}:3000/api`,
    WEBSOCKET_URL: `ws://${currentHost}:3000`,
    SSE_URL: `http://${currentHost}:3000/api/updates`
  };
};

const config = getEnvConfig();

// Extract configuration
const { API_BASE_URL, WEBSOCKET_URL, SSE_URL } = config;

// Real-time sync constants - DYNAMIC BASED ON ENVIRONMENT
const SYNC_INTERVAL = 5000; // Fallback polling interval

// Alternative: Use environment variables in .env file
// Create .env file with:
// VITE_API_BASE_URL=http://localhost:3001/api
// VITE_WEBSOCKET_URL=ws://localhost:8080
// VITE_SSE_URL=http://localhost:3001/api/updates

interface CountryLimit {
  country: string;
  limit: number;
}

interface Assignment {
  country: string;
  lockedAt: number | null;
  selectedAt: number | null;
}

interface Officer {
  ndc: string;
  rank: string;
  name: string;
}

interface Assignments {
  [userId: number]: Assignment;
}


function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function loadAssignments(): Assignments {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { }
  return {};
}

function saveAssignments(a: Assignments) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(a));
}

function loadOperatorNames(): { [key: number]: string } {
  try {
    const raw = localStorage.getItem(OPERATOR_NAMES_KEY);
    if (raw) return JSON.parse(raw);
  } catch { }
  return {};
}

function saveOperatorNames(names: { [key: number]: string }) {
  localStorage.setItem(OPERATOR_NAMES_KEY, JSON.stringify(names));
}

function loadSelectionStartTime(): number | null {
  try {
    const raw = localStorage.getItem(SELECTION_TIME_KEY);
    return raw ? parseInt(raw) : null;
  } catch { }
  return null;
}

function saveSelectionStartTime(time: number) {
  localStorage.setItem(SELECTION_TIME_KEY, time.toString());
}

function clearSelectionStartTime() {
  localStorage.removeItem(SELECTION_TIME_KEY);
}

function getCountryStatistics(assignments: Assignments, operatorCount: number): { [country: string]: number } {
  const stats: { [country: string]: number } = {};
  for (let i = 1; i <= operatorCount; i++) {
    const assignment = assignments[i];
    if (assignment?.country) {
      stats[assignment.country] = (stats[assignment.country] || 0) + 1;
    }
  }
  return stats;
}

function loadCountryLimits(): { [country: string]: number } {
  try {
    const raw = localStorage.getItem(COUNTRY_LIMITS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { }
  return {};
}

function saveCountryLimits(limits: { [country: string]: number }) {
  localStorage.setItem(COUNTRY_LIMITS_KEY, JSON.stringify(limits));
}

// Functions to save/load operator status and details to/from notepad files
async function loadOperatorStatusFromNotepad(): Promise<Assignments | null> {
  try {
    // Try to load from server first
    const response = await fetch(`${API_BASE_URL}/assignments`);
    if (response.ok) {
      const data = await response.json();
      return data.assignments;
    }

    // Fallback to localStorage
    const stored = localStorage.getItem(ASSIGNMENTS_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
    return null;
  } catch (error) {
    console.error('Error loading operator status:', error);
    // Fallback to localStorage
    const stored = localStorage.getItem(ASSIGNMENTS_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
    return null;
  }
}

async function saveToServer(assignments: Assignments, countryLimits: { [country: string]: number }, fullAssignments?: Assignments): Promise<void> {
  try {
    const response = await fetch(`${API_BASE_URL}/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        assignments, // Sends only the change if from assignment click
        countryLimits,
        timestamp: Date.now()
      })
    });

    if (!response.ok) {
      throw new Error('Failed to save to server');
    }

    console.log('✅ Data saved to server successfully');
  } catch (error) {
    console.error('❌ Error saving to server:', error);
    // Fallback to localStorage
    if (fullAssignments) {
      localStorage.setItem(ASSIGNMENTS_KEY, JSON.stringify(fullAssignments));
    } else {
      const storedStr = localStorage.getItem(ASSIGNMENTS_KEY);
      const stored = storedStr ? JSON.parse(storedStr) : {};
      localStorage.setItem(ASSIGNMENTS_KEY, JSON.stringify({ ...stored, ...assignments }));
    }
    localStorage.setItem(COUNTRY_LIMITS_KEY, JSON.stringify(countryLimits));
  }
}

async function loadFromServer(): Promise<{ assignments: Assignments; countryLimits: { [country: string]: number } } | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/load`);
    if (response.ok) {
      const data = await response.json();
      return {
        assignments: data.assignments || {},
        countryLimits: data.countryLimits || {}
      };
    }
    return null;
  } catch (error) {
    console.error('❌ Error loading from server:', error);
    // Fallback to localStorage
    const assignments = loadAssignments();
    const countryLimits = loadCountryLimits();
    return { assignments, countryLimits };
  }
}

// Real-time synchronization using Server-Sent Events
class RealTimeSync {
  private eventSource: EventSource | null = null;
  private fallbackInterval: NodeJS.Timeout | null = null;

  constructor(
    private onSync: (data: any) => void,
    private onStatusChange: (status: string) => void,
    private onReset?: () => void,
    private SSE_URL: string = ''
  ) { }

  connect() {
    console.log(' Attempting to connect to SSE:', this.SSE_URL);
    console.log(' Current environment:', import.meta.env.MODE);
    console.log(' Full URL config:', { API_BASE_URL, WEBSOCKET_URL, SSE_URL });

    try {
      this.eventSource = new EventSource(this.SSE_URL);

      this.eventSource.onopen = () => {
        console.log('✅ SSE connection established');
        this.onStatusChange('🟢 Connected');
        this.fallbackInterval && clearInterval(this.fallbackInterval);
        this.fallbackInterval = null;
      };

      this.eventSource.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          console.log('📡 Received SSE data:', data);
          if (data.type === 'initial' || data.type === 'update' || data.type === 'broadcast') {
            // Special handling for reset events
            if (data.data.reset && this.onReset) {
              console.log('🔄 Received reset event - clearing all assignments');
              this.onReset();
            }

            this.onSync(data.data);
            console.log(`📡 Received ${data.type} update`);
          }
        } catch (error) {
          console.error('❌ Error parsing SSE message:', error);
        }
      };

      this.eventSource.onerror = (error) => {
        console.error('❌ SSE connection error:', error);
        console.log('🔌 SSE failed, falling back to polling');
        this.onStatusChange('🟡 Polling');
        this.startFallbackPolling();
      };

    } catch (error) {
      console.log('🔌 SSE not available, using polling fallback');
      this.startFallbackPolling();
    }
  }

  private startFallbackPolling() {
    if (this.fallbackInterval) return;

    this.onStatusChange('🟡 Polling');
    this.fallbackInterval = setInterval(() => {
      loadFromServer().then(data => {
        if (data) {
          this.onSync(data);
        }
      }).catch(() => {
        this.onStatusChange('🔴 Offline');
      });
    }, SYNC_INTERVAL);
  }

  broadcast(data: any) {
    // Save to server when broadcasting
    if (data.assignments || data.countryLimits) {
      saveToServer(data.assignments || {}, data.countryLimits || {}, data.fullAssignments);
    }

    console.log('📡 Broadcasting changes to server');
  }

  disconnect() {
    if (this.eventSource) {
      this.eventSource.close();
    }
    if (this.fallbackInterval) {
      clearInterval(this.fallbackInterval);
    }
  }
}

// Pre-assigned NDC to Country mappings
const PRE_ASSIGNED_NDCS: { [ndc: string]: string } = {
  // "NDC-150": "Indonesia",
  // "NDC-183": "Indonesia",
  // "NDC-184": "India",
};

export default function CountryAssignment() {
  // Log current configuration for debugging
  console.log('🔧 Current Configuration:');
  console.log('  API_BASE_URL:', API_BASE_URL);
  console.log('  WEBSOCKET_URL:', WEBSOCKET_URL);
  console.log('  SSE_URL:', SSE_URL);
  console.log('  Environment:', isDevelopment ? 'Development' : 'Production');

  const [countries, setCountries] = useState<string[]>([]);
  const [operators, setOperators] = useState<string[]>([]);
  const [assignments, setAssignments] = useState<Assignments>(loadAssignments);
  const [operatorNames, setOperatorNames] = useState<{ [key: number]: string }>(loadOperatorNames);
  const [countryLimits, setCountryLimits] = useState<{ [country: string]: number }>(loadCountryLimits);
  const [selectedUser, setSelectedUser] = useState<number | null>(null);
  const [, setTick] = useState(0);
  const [shufflingDisplay, setShufflingDisplay] = useState<string | null>(null);
  const [isShuffling, setIsShuffling] = useState(false);
  const [editingOperator, setEditingOperator] = useState<number | null>(null);
  const [tempName, setTempName] = useState("");
  const [selectionStartTime, setSelectionStartTime] = useState<number | null>(loadSelectionStartTime);
  const [countdownRemaining, setCountdownRemaining] = useState<number>(0);
  const [showSummary, setShowSummary] = useState(false);
  const [editingLimits, setEditingLimits] = useState(false);
  const [officerDetails, setOfficerDetails] = useState<{ [ndc: string]: Officer }>({});
  const [syncStatus, setSyncStatus] = useState<string>('🔄 Connecting...');
  const [autoSaveFiles, setAutoSaveFiles] = useState<boolean>(false); // Toggle for auto file downloads - OFF by default
  const [showNdcConfirmation, setShowNdcConfirmation] = useState<boolean>(false);
  const [pendingUserId, setPendingUserId] = useState<number | null>(null);
  const [ndcConfirmationInput, setNdcConfirmationInput] = useState<string>('');
  const [ndcConfirmationError, setNdcConfirmationError] = useState<string>('');
  const [isConfirmingNdc, setIsConfirmingNdc] = useState<boolean>(false);
  const [showResetConfirmation, setShowResetConfirmation] = useState(false);
  const shuffleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncRef = useRef<RealTimeSync | null>(null);

  // Helper functions inside component
  function getAvailableCountries(countries: string[], assignments: Assignments, limits: { [country: string]: number }, operatorCount: number): string[] {
    const stats = getCountryStatistics(assignments, operatorCount);
    console.log(' Country Statistics:', stats);
    console.log(' Country Limits:', limits);

    const available = countries.filter(country => {
      const limit = limits[country];
      const current = stats[country] || 0;
      const isAvailable = limit ? current < limit : true;

      console.log(` ${country}: ${current}/${limit || '∞'} - Available: ${isAvailable}`);
      return isAvailable;
    });

    console.log(' Available countries:', available);
    return available;
  }

  function isLocked(assignment: Assignment | undefined): boolean {
    if (!assignment?.lockedAt) return false;
    return Date.now() - assignment.lockedAt < LOCK_DURATION_MS;
  }

  function remainingMs(assignment: Assignment | undefined): number {
    if (!assignment?.lockedAt) return 0;
    const remaining = LOCK_DURATION_MS - (Date.now() - assignment.lockedAt);
    return Math.max(0, remaining);
  }

  function formatRemaining(ms: number): string {
    const totalSec = Math.ceil(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  }

  // Get pre-assigned country for NDC, or null if not pre-assigned
  function getPreAssignedCountry(ndcNumber: string): string | null {
    return PRE_ASSIGNED_NDCS[ndcNumber] || null;
  }

  // Check if country is available for pre-assigned NDC
  function isPreAssignedCountryAvailable(country: string, assignments: Assignments, limits: { [country: string]: number }, operatorCount: number): boolean {
    const stats = getCountryStatistics(assignments, operatorCount);
    const limit = limits[country];
    const current = stats[country] || 0;

    // Allow pre-assigned NDCs to exceed limits slightly (up to +1)
    return limit ? current <= limit : true;
  }

  // Check if all operators are locked
  function getAllOperatorsLocked(assignments: Assignments, operatorCount: number): boolean {
    for (let i = 1; i <= operatorCount; i++) {
      if (!isLocked(assignments[i])) {
        return false;
      }
    }
    return true;
  }

  // Functions to save operator status and details to notepad files
  async function saveOperatorStatusToNotepad(assignments: Assignments, operators: string[], autoSave: boolean = true): Promise<void> {
    if (!autoSave) {
      console.log('Auto-save disabled - skipping file download');
      return;
    }

    try {
      const statusData = operators.map((name, index) => {
        const id = index + 1;
        const assignment = assignments[id];
        const isLockedStatus = isLocked(assignment);
        const timeRemaining = remainingMs(assignment);

        return {
          id,
          name,
          country: assignment?.country || 'Unassigned',
          status: isLockedStatus ? 'LOCKED' : 'AVAILABLE',
          timeRemaining: isLockedStatus ? formatRemaining(timeRemaining) : 'N/A',
          lockedAt: assignment?.lockedAt || null,
          selectedAt: assignment?.selectedAt || null
        };
      });

      const statusText = statusData.map(item =>
        `ID: ${item.id} | Name: ${item.name} | Country: ${item.country} | Status: ${item.status} | Time Remaining: ${item.timeRemaining} | Locked At: ${item.lockedAt || 'N/A'} | Selected At: ${item.selectedAt || 'N/A'}`
      ).join('\n');

      // Create a blob and download as text file
      const blob = new Blob([statusText], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'operator_status.txt';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      console.log('✅ Officer status saved to notepad');
    } catch (error) {
      console.error('❌ Error saving operator status:', error);
    }
  }

  async function saveOperatorDetailsToNotepad(assignments: Assignments, operators: string[], operatorNames: { [key: number]: string }): Promise<void> {
    try {
      const detailsText = `=== OFFICER DETAILS ===
${operators.map((name, index) => {
        const id = index + 1;
        const assignment = assignments[id];
        return `Officer ${id}: ${name} - ${assignment ? `Assigned to ${assignment.country}` : 'Unassigned'}`;
      }).join('\n')}

=== COUNTRY ASSIGNMENTS ===
${Object.entries(assignments).map(([id, assignment]) =>
        `Officer ${id}: ${assignment?.country || 'Unassigned'}`
      ).join('\n')}

=== COUNTRY LIMITS ===
${Object.entries(countryLimits).map(([country, limit]) =>
        `${country}: ${limit}`
      ).join('\n')}

=== STATISTICS ===
Total Officers: ${operators.length}
Total Assigned: ${Object.values(assignments).filter(a => a).length}
Locked Officers: ${Object.values(assignments).filter(a => isLocked(a)).length}
`;

      // Create a blob and download as text file
      const blob = new Blob([detailsText], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'operator_details.txt';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      console.log('✅ Officer details saved to notepad');
    } catch (error) {
      console.error('❌ Error saving operator details:', error);
    }
  }

  useEffect(() => {
    // Load data from server on startup
    loadFromServer().then(data => {
      if (data) {
        setAssignments(data.assignments);
        setCountryLimits(data.countryLimits);
        console.log('🌐 Loaded data from server');
        setSyncStatus('🟢 Live');
      } else {
        console.log('📱 Using local storage fallback');
        setSyncStatus('🟡 Local');
      }

      // Initialize real-time sync after loading initial data
      syncRef.current = new RealTimeSync(
        (syncData) => {
          if (syncData.assignments) {
            setAssignments(syncData.assignments);
            saveAssignments(syncData.assignments);
          }
          if (syncData.countryLimits) {
            setCountryLimits(syncData.countryLimits);
          }

          // Fix: syncData is already the data object, so check syncData.reset directly
          if (syncData.reset) {
            console.log('🔄 Reset event received via sync - clearing all assignments');
            setAssignments({});
            saveAssignments({});
            setSelectedUser(null);
            setShowSummary(false);
            setSelectionStartTime(null);
            setCountdownRemaining(0);
            clearSelectionStartTime();
            setOperatorNames({});
            saveOperatorNames({});
          }
        },
        (status) => setSyncStatus(status),
        () => {
          console.log('🔄 Reset callback triggered');
          setAssignments({});
          saveAssignments({});
          setSelectedUser(null);
          setShowSummary(false);
          setSelectionStartTime(null);
          setCountdownRemaining(0);
          clearSelectionStartTime();
          setOperatorNames({});
          saveOperatorNames({});
        },
        SSE_URL
      );

      syncRef.current.connect();
    });

    return () => {
      if (syncRef.current) {
        syncRef.current.disconnect();
      }
    };
  }, []);

  useEffect(() => {
    // Load both countries and operators
    Promise.all([
      fetch(COUNTRIES_URL).then(r => r.text()),
      fetch(OPERATORS_URL).then(r => r.text()).catch(() => null), // Operators file is optional
      fetch('/officers.json').then(r => r.json()).catch(() => null) // Officer details file is optional
    ]).then(([countriesText, operatorsText, officerData]) => {
      // Load officer details into a map
      if (officerData) {
        const officerMap = officerData.reduce((acc: { [key: string]: Officer }, officer: Officer) => {
          acc[officer.ndc] = officer;
          return acc;
        }, {});
        setOfficerDetails(officerMap);
        console.log('👮‍♂️ Loaded officer details');
      }

      // Load countries with limits from server
      if (countriesText && typeof countriesText === 'string') {
        console.log('📂 Raw countries.txt content:', countriesText);
        const countryLines = countriesText.split("\n").map((s) => s.trim()).filter(Boolean);
        console.log('📋 Parsed country lines:', countryLines);
        const parsedCountries: string[] = [];

        countryLines.forEach(line => {
          const parts = line.split(':');
          if (parts.length === 2) {
            const country = parts[0].trim();
            if (country) {
              parsedCountries.push(country);
            }
          } else if (parts.length === 1) {
            const country = parts[0].trim();
            if (country) {
              parsedCountries.push(country);
            }
          }
        });

        setCountries(parsedCountries);
        console.log('🎯 Final countries:', parsedCountries);

        // Load country limits from server
        console.log('🌐 Loading country limits from server...');
        fetch(`${API_BASE_URL}/countries-limits`)
          .then(res => {
            console.log('📡 Server response status:', res.status);
            return res.json();
          })
          .then(data => {
            console.log('📦 Server response data:', data);
            if (data.success) {
              setCountryLimits(data.limits);
              console.log('⚖️ Country limits from server:', data.limits);
              console.log('🎯 Country limits state set successfully');
            } else {
              console.error('❌ Failed to load country limits:', data.error);
            }
          })
          .catch(error => {
            console.error('❌ Error loading country limits from server:', error);
            console.error('🔗 Failed URL:', `${API_BASE_URL}/countries-limits`);
          });
      }

      // Load operators if file exists and is valid text, otherwise use default 1-16
      if (operatorsText && typeof operatorsText === 'string') {
        const operatorList = operatorsText.split("\n").map((s) => s.trim()).filter(Boolean);
        console.log('📋 Loaded operators from file:', operatorList);
        console.log('🔢 Total operators loaded:', operatorList.length);
        setOperators(operatorList);
      } else {
        // Default operators 1-16 if no file found
        const defaultOperators = Array.from({ length: 16 }, (_, i) => (i + 1).toString());
        console.log('📋 Using default operators:', defaultOperators);
        setOperators(defaultOperators);
      }
    }).catch(error => {
      console.error('Error loading data:', error);
      // Fallback to defaults
      const defaultCountries = ["Pakistan", "India", "Indonesia", "Malaysia"];
      const defaultOperators = Array.from({ length: 16 }, (_, i) => (i + 1).toString());
      setCountries(defaultCountries);
      setOperators(defaultOperators);
    });
  }, []);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  // Countdown timer effect
  useEffect(() => {
    const id = setInterval(() => {
      if (selectionStartTime) {
        const elapsed = Date.now() - selectionStartTime;
        const remaining = Math.max(0, SELECTION_TIME_LIMIT_MS - elapsed);
        setCountdownRemaining(remaining);

        if (remaining === 0) {
          // Time expired, reset selection
          handleReset();
        }
      }
    }, 1000);
    return () => clearInterval(id);
  }, [selectionStartTime]);

  useEffect(() => {
    let changed = false;
    const next = { ...assignments };
    for (const key of Object.keys(next)) {
      const id = Number(key);
      if (next[id]?.lockedAt && !isLocked(next[id])) {
        next[id] = { ...next[id], lockedAt: null };
        changed = true;
      }
    }
    if (changed) {
      setAssignments(next);
      saveAssignments(next);
    }
  });

  useEffect(() => {
    return () => {
      if (shuffleTimerRef.current) clearTimeout(shuffleTimerRef.current);
    };
  }, []);

  const runShuffleAnimation = useCallback(
    (finalCountry: string, onDone: () => void) => {
      if (countries.length === 0) { onDone(); return; }
      setIsShuffling(true);
      const steps = Math.floor(SHUFFLE_DURATION / SHUFFLE_INTERVAL);
      let step = 0;
      const tick = () => {
        if (step < steps) {
          setShufflingDisplay(countries[Math.floor(Math.random() * countries.length)]);
          step++;
          shuffleTimerRef.current = setTimeout(tick, SHUFFLE_INTERVAL);
        } else {
          setShufflingDisplay(finalCountry);
          setIsShuffling(false);
          onDone();
        }
      };
      tick();
    },
    [countries]
  );

  const handleOperatorNameEdit = useCallback((operatorId: number) => {
    setEditingOperator(operatorId);
    setTempName(operatorNames[operatorId] || "");
  }, [operatorNames]);

  const handleOperatorNameSave = useCallback(() => {
    if (editingOperator !== null) {
      const newNames = { ...operatorNames };
      if (tempName.trim()) {
        newNames[editingOperator] = tempName.trim();
      } else {
        delete newNames[editingOperator];
      }
      setOperatorNames(newNames);
      saveOperatorNames(newNames);
      setEditingOperator(null);
      setTempName("");
    }
  }, [editingOperator, tempName, operatorNames]);

  const handleOperatorNameCancel = useCallback(() => {
    setEditingOperator(null);
    setTempName("");
  }, []);

  const handleNdcConfirmation = useCallback(async () => {
    if (!pendingUserId || isConfirmingNdc) return;

    const expectedNdc = operators[pendingUserId - 1];
    const expectedNumber = expectedNdc.replace('NDC-', '');

    if (ndcConfirmationInput.trim() === expectedNumber) {
      // Start loading state
      setIsConfirmingNdc(true);

      // Simulate processing time (2 seconds)
      await new Promise(resolve => setTimeout(resolve, 2000));

      // Proceed with assignment
      proceedWithAssignment(pendingUserId);

      // Close dialog and reset states
      setShowNdcConfirmation(false);
      setNdcConfirmationInput('');
      setNdcConfirmationError('');
      setIsConfirmingNdc(false);
    } else {
      // Wrong NDC number entered, show error message
      setNdcConfirmationError(`❌ Incorrect NDC number! Please enter: ${expectedNumber}`);
      setNdcConfirmationInput('');
      // Clear error after 3 seconds
      setTimeout(() => setNdcConfirmationError(''), 3000);
    }
  }, [pendingUserId, ndcConfirmationInput, operators, isConfirmingNdc]);

  const handleNdcConfirmationCancel = useCallback(() => {
    setShowNdcConfirmation(false);
    setPendingUserId(null);
    setNdcConfirmationInput('');
    setNdcConfirmationError('');
    setIsConfirmingNdc(false);
  }, []);

  const proceedWithAssignment = useCallback((userId: number) => {
    if (isShuffling) return;
    setSelectedUser(userId);
    if (isLocked(assignments[userId])) return;
    if (countries.length === 0) return;

    // Start selection timer if this is the first selection
    if (!selectionStartTime) {
      const now = Date.now();
      setSelectionStartTime(now);
      saveSelectionStartTime(now);
      setCountdownRemaining(SELECTION_TIME_LIMIT_MS);
    }

    // Check if this NDC has a pre-assigned country
    const ndcName = operators[userId - 1];
    const preAssignedCountry = getPreAssignedCountry(ndcName);

    let finalCountry: string;

    if (preAssignedCountry) {
      // Use pre-assigned country if available
      console.log(`🎯 Pre-assigned country for ${ndcName}: ${preAssignedCountry}`);

      // Check if pre-assigned country is available (allow slight limit override)
      if (!isPreAssignedCountryAvailable(preAssignedCountry, assignments, countryLimits, operators.length)) {
        console.log(`⚠️ Pre-assigned country ${preAssignedCountry} is at limit, but allowing pre-assigned NDC ${ndcName}`);
      }

      finalCountry = preAssignedCountry;
    } else {
      // Normal shuffling process for other NDCs
      const availableCountries = getAvailableCountries(countries, assignments, countryLimits, operators.length);
      if (availableCountries.length === 0) {
        // No available countries, show summary with warning
        setShowSummary(true);
        return;
      }

      // Use available countries for the selected user
      finalCountry = availableCountries[Math.floor(Math.random() * availableCountries.length)];
    }

    runShuffleAnimation(finalCountry, () => {
      const next = { ...assignments };

      // Only update the selected user
      next[userId] = {
        country: finalCountry,
        lockedAt: Date.now(),
        selectedAt: Date.now(),
      };

      setAssignments(next);
      saveAssignments(next);
      setShufflingDisplay(null);
      setShowSummary(true); // Show summary after selection

      // Save operator status to notepad after assignment
      saveOperatorStatusToNotepad(next, operators, autoSaveFiles);

      // Broadcast change to all connected users
      if (syncRef.current) {
        syncRef.current.broadcast({
          assignments: { [userId]: next[userId] },
          fullAssignments: next
        });
      }

      // Generate PDF for the assigned user
      setTimeout(() => {
        generateUserPdf(userId, next[userId]);
      }, 1000); // Generate PDF after 1 second delay
    });
  }, [isShuffling, assignments, countries, selectionStartTime, countryLimits, operators, autoSaveFiles, syncRef]);

  const generateFullReportPdf = useCallback(() => {
    try {
      console.log('📄 Generating Full PDF Report...');

      const assignedOperators = Object.entries(assignments).filter(([, assignment]) => assignment && assignment.country);
      const unassignedOperators = operators.map((op, i) => ({ id: i + 1, name: op })).filter(op => !assignments[op.id]?.country);
      const countryStats = getCountryStatistics(assignments, operators.length);

      const reportHtml = `
        <div style="font-family: Arial, sans-serif; padding: 25px; max-width: 800px; margin: auto;">
          <style>
            body { font-family: Arial, sans-serif; }
            h1, h2, h3 { color: #333; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
            th, td { border: 1px solid #ddd; padding: 8px; text-align: left; font-size: 12px; }
            th { background-color: #f2f2f2; }
            .header { text-align: center; margin-bottom: 30px; border-bottom: 2px solid #8b5cf6; padding-bottom: 10px; }
            .header h1 { color: #8b5cf6; margin: 0; }
            .summary-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; margin-bottom: 30px; text-align: center;}
            .summary-box { padding: 15px; border: 1px solid #ddd; border-radius: 8px; background-color: #f9f9f9; }
            .summary-box h3 { margin: 0 0 5px 0; font-size: 16px; color: #6b21a8; }
            .summary-box p { font-size: 20px; font-weight: bold; margin: 0; }
            .section-title { color: #7c3aed; border-bottom: 1px solid #eee; padding-bottom: 5px; margin-top: 30px; margin-bottom: 15px; }
          </style>
          
          <div class="header">
            <h1>National Defence College</h1>
            <h2>Country Assignment Final Report</h2>
            <p>Generated on: ${new Date().toLocaleString()}</p>
          </div>
  
          <div class="summary-grid">
            <div class="summary-box">
              <h3>Total Officers</h3>
              <p>${operators.length}</p>
            </div>
            <div class="summary-box">
              <h3>Assigned</h3>
              <p>${assignedOperators.length}</p>
            </div>
            <div class="summary-box">
              <h3>Unassigned</h3>
              <p>${unassignedOperators.length}</p>
            </div>
          </div>
  
          <h2 class="section-title">Country Statistics</h2>
          <table>
            <thead>
              <tr>
                <th>Country</th>
                <th>Assigned Count</th>
                <th>Limit</th>
              </tr>
            </thead>
            <tbody>
              ${Object.entries(countryStats).map(([country, count]) => `
                <tr>
                  <td>${country}</td>
                  <td>${count}</td>
                  <td>${countryLimits[country] || 'N/A'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
  
          <h2 class="section-title">Detailed Assignments</h2>
          <table>
            <thead>
              <tr>
                <th>NDC No</th>
                <th>Rank</th>
                <th>Name</th>
                <th>Country</th>
                <th>Assigned At</th>
              </tr>
            </thead>
            <tbody>
              ${assignedOperators.map(([id, assignment]) => {
        const ndc = operators[parseInt(id) - 1];
        const officer = officerDetails[ndc];
        return `
                  <tr>
                    <td>${ndc}</td>
                    <td>${officer?.rank || 'N/A'}</td>
                    <td>${officer?.name || 'N/A'}</td>
                    <td>${assignment.country}</td>
                    <td>${assignment.selectedAt ? new Date(assignment.selectedAt).toLocaleString() : 'N/A'}</td>
                  </tr>
                `;
      }).join('')}
            </tbody>
          </table>
          </div>
          `;

      const printWindow = window.open('', '_blank');
      if (printWindow) {
        printWindow.document.write(`
          <!DOCTYPE html>
          <html>
          <head>
            <title>Country Assignment - Final Report</title>
          </head>
          <body>${reportHtml}</body>
          </html>
          `);
        printWindow.document.close();
        setTimeout(() => {
          printWindow.print();
          printWindow.close();
        }, 500);
      } else {
        alert('Please allow pop-ups for this site to generate the report.');
      }
    } catch (error) {
      console.error('❌ Error generating full report PDF:', error);
      alert('Failed to generate PDF report.');
    }
  }, [assignments, operators, countryLimits, officerDetails]);
  const proceedWithReset = useCallback(async () => {
    // Generate and download the full PDF report before resetting
    generateFullReportPdf();

    const emptyAssignments: Assignments = {};
    for (let i = 1; i <= operators.length; i++) {
      emptyAssignments[i] = { country: "", lockedAt: null, selectedAt: null };
    }

    // Update local state
    setAssignments(emptyAssignments);
    saveAssignments(emptyAssignments);
    setSelectedUser(null);
    setShowSummary(false);
    setSelectionStartTime(null);
    setCountdownRemaining(0);
    clearSelectionStartTime();

    // Reset operator names
    const emptyNames: { [key: number]: string } = {};
    setOperatorNames(emptyNames);
    saveOperatorNames(emptyNames);

    // Broadcast reset to all connected users
    if (syncRef.current) {
      syncRef.current.broadcast({ reset: true, assignments: emptyAssignments });
    }

    console.log('🔄 All assignments reset');
    setShowResetConfirmation(false); // Close the dialog
  }, [assignments, operators, operatorNames, generateFullReportPdf, syncRef]);

  const handleReset = useCallback(() => {
    setShowResetConfirmation(true);
  }, []);

  // Function to generate PDF for selected user
  const generateUserPdf = useCallback((userId: number, assignment: Assignment) => {
    try {
      console.log('📄 Generating PDF for user:', userId);

      // Create PDF content using jsPDF-like approach (using browser print for now)
      const operatorName = operators[userId - 1];
      const officer = officerDetails[operatorName];
      const officerName = officer?.name || 'N/A';
      const officerRank = officer?.rank || '';
      const fullName = officerRank ? `${officerRank} ${officerName}` : officerName;

      const country = assignment.country;
      const assignedAt = assignment.selectedAt ? new Date(assignment.selectedAt).toLocaleString() : 'N/A';
      const lockedAt = assignment.lockedAt ? new Date(assignment.lockedAt).toLocaleString() : 'N/A';
      const status = isLocked(assignment) ? '🔒 LOCKED' : '🎉 AVAILABLE';
      const timeRemaining = isLocked(assignment) ? formatRemaining(remainingMs(assignment)) : 'N/A';

      // Create HTML content for PDF
      const pdfContent = `
        <div style="font-family: monospace; padding: 20px; max-width: 600px; margin: 0 auto;">
          <div style="text-align: center; margin-bottom: 30px;">
            <h1 style="color: #8b5cf6; font-size: 24px; margin-bottom: 10px;">🎯 Country Assignment Certificate</h1>
            <p style="color: #9333ea; font-size: 14px;">Official Assignment Record</p>
          </div>
          
          <div style="border: 2px solid #8b5cf6; border-radius: 10px; padding: 20px; margin-bottom: 20px; background: #f9fafb;">
            <h2 style="color: #7c3aed; font-size: 18px; margin-bottom: 15px;">👤 Officer Details</h2>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 15px;">
              <div>
                <strong style="color: #6b21a8;">Officer ID:</strong> ${userId}
              </div>
              <div>
                <strong style="color: #6b21a8;">NDC Number:</strong> ${operatorName}
              </div>
              <div>
                <strong style="color: #6b21a8;">Name:</strong> ${fullName}
              </div>
              <div>
                <strong style="color: #6b21a8;">Assigned Country:</strong> <span style="color: #059669; font-weight: bold;">${country}</span>
              </div>
              <div>
                <strong style="color: #6b21a8;">Status:</strong> ${status}
              </div>
            </div>
          </div>
          
          <div style="border: 1px solid #e5e7eb; border-radius: 8px; padding: 15px; margin-bottom: 20px; background: #fafafa;">
            <h3 style="color: #4b5563; font-size: 16px; margin-bottom: 10px;">⏰ Timestamp Information</h3>
            <div style="font-size: 14px; line-height: 1.6;">
              <div><strong>Assigned At:</strong> ${assignedAt}</div>
              <div><strong>Locked At:</strong> ${lockedAt}</div>
              <div><strong>Time Remaining:</strong> ${timeRemaining}</div>
            </div>
          </div>
          
          <div style="border: 1px solid #e5e7eb; border-radius: 8px; padding: 15px; margin-bottom: 20px; background: #fef3c7;">
            <h3 style="color: #92400e; font-size: 16px; margin-bottom: 10px;">📋 Assignment Summary</h3>
            <div style="font-size: 14px; line-height: 1.6;">
              <p><strong>Officer ${userId} (${operatorName}) - ${fullName}</strong> has been successfully assigned to <strong>${country}</strong>.</p>
              <p>This assignment is ${isLocked(assignment) ? 'currently locked and cannot be changed' : 'available and can be modified'}.</p>
            </div>
          </div>
          
          <div style="text-align: center; margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb;">
            <p style="color: #6b7280; font-size: 12px;">
              Generated on ${new Date().toLocaleString()} | Country Assignment System
            </p>
            <p style="color: #9ca3af; font-size: 10px; margin-top: 5px;">
              This is an official system-generated document
            </p>
          </div>
        </div>
      `;

      // Create a new window and print
      const printWindow = window.open('', '_blank');
      if (printWindow) {
        // Check if device is mobile/tablet using user agent or screen width
        const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || window.innerWidth < 768;

        // Add a manual print button for mobile devices
        const manualPrintBtn = isMobile ? `
          <div style="text-align: center; margin: 20px 0;">
            <button onclick="window.print()" style="padding: 10px 20px; background-color: #8b5cf6; color: white; border: none; border-radius: 5px; font-size: 16px; font-weight: bold; cursor: pointer; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
              🖨️ Print Certificate
            </button>
            <p style="color: #6b7280; font-size: 12px; margin-top: 10px;">Click above to print or save as PDF</p>
          </div>
        ` : '';

        // Add a script to either auto-print (desktop) or just adjust view for mobile
        printWindow.document.write(`
          <!DOCTYPE html>
          <html>
          <head>
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Assignment Certificate - ${operatorName}</title>
            <style>
              body { font-family: sans-serif; }
              @media print {
                body { margin: 0; }
                @page { margin: 1cm; }
                .no-print { display: none !important; }
              }
            </style>
          </head>
          <body>
            <div class="no-print">
              ${manualPrintBtn}
            </div>
            ${pdfContent}
            ${!isMobile ? `
            <script>
              setTimeout(function() {
                window.print();
                window.close();
              }, 500);
            </script>
            ` : ''}
          </body>
          </html>
        `);
        printWindow.document.close();

        console.log('✅ PDF generation initiated for user:', userId);
      } else {
        console.error('❌ Failed to open print window');
        alert('Please allow pop-ups for this site to generate PDF');
      }
    } catch (error) {
      console.error('❌ Error generating PDF:', error);
      alert('Failed to generate PDF. Please try again.');
    }
  }, [operators, officerDetails, isLocked, formatRemaining, remainingMs]);

  const handleUserClick = useCallback((userId: number) => {
    if (isShuffling) return;
    setSelectedUser(userId);
    if (isLocked(assignments[userId])) return;
    if (countries.length === 0) return;

    // Show NDC confirmation dialog
    setPendingUserId(userId);
    setShowNdcConfirmation(true);
    setNdcConfirmationInput('');
  }, [isShuffling, assignments, countries]);

  const exportToExcel = useCallback(() => {
    try {
      console.log('📊 Exporting assignments to Excel...');

      // Create CSV content (Excel can open CSV files)
      let csvContent = 'Officer ID,Officer Name,Country,Assigned At,Locked At,Status\n';

      // Add ALL operators (both assigned and unassigned)
      operators.forEach((operatorName, index) => {
        const operatorId = index + 1;
        const assignment = assignments[operatorId];
        const assignedAt = assignment?.selectedAt ? new Date(assignment.selectedAt).toLocaleString() : '';
        const lockedAt = assignment?.lockedAt ? new Date(assignment.lockedAt).toLocaleString() : '';
        const status = isLocked(assignment) ? 'Locked' : (assignment ? 'Unlocked' : 'Not Assigned');

        csvContent += `"${operatorId}","${operatorName}","${assignment?.country || 'Not Assigned'}","${assignedAt}","${lockedAt}","${status}"\n`;
      });

      // Add summary section
      csvContent += '\n\nSummary\n';
      csvContent += 'Total Officers,' + operators.length + '\n';
      csvContent += 'Total Assigned,' + Object.keys(assignments).length + '\n';
      csvContent += 'Total Locked,' + Object.values(assignments).filter(a => isLocked(a)).length + '\n';

      // Add country statistics
      csvContent += '\n\nCountry Statistics\n';
      const stats = getCountryStatistics(assignments, operators.length);
      Object.entries(stats).forEach(([country, count]) => {
        const limit = countryLimits[country] || 'No Limit';
        csvContent += `"${country}","${count}","${limit}"\n`;
      });

      // Create blob and download
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);

      // Generate filename with timestamp
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = `country-assignments-${timestamp}.csv`;

      link.setAttribute('href', url);
      link.setAttribute('download', filename);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      console.log('✅ Excel export completed:', filename);
    } catch (error) {
      console.error('❌ Error exporting to Excel:', error);
    }
  }, [assignments, operatorNames, operators.length, countryLimits]);

  const handleDownloadReport = useCallback(() => {
    generateFullReportPdf();
  }, [generateFullReportPdf]);

  const handleResetLimits = useCallback(() => {
    setCountryLimits({});
    saveCountryLimits({});
    setEditingLimits(false);
  }, []);

  const handleClearAllAssignments = useCallback(() => {
    const emptyAssignments: Assignments = {};
    setAssignments(emptyAssignments);
    saveAssignments(emptyAssignments);
    setSelectedUser(null);
    setShowSummary(false);
  }, []);

  const selectedAssignment = selectedUser !== null ? assignments[selectedUser] : undefined;
  const locked = isLocked(selectedAssignment);
  const remaining = remainingMs(selectedAssignment);
  const drainPercent = selectedAssignment?.lockedAt
    ? (remaining / LOCK_DURATION_MS) * 100
    : 0;

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-slate-900 via-purple-900 to-slate-800 flex flex-col">
      {/* Header */}
      <header className="border-b border-purple-500/20 bg-gradient-to-r from-purple-900/20 to-purple-800/10 px-4 sm:px-8 py-4 sm:py-5 flex-shrink-0 shadow-lg">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <h1 className="font-mono text-base sm:text-xl tracking-[0.15em] sm:tracking-[0.2em] uppercase text-white drop-shadow-lg">
            Country Assignment System
          </h1>

          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2 sm:gap-4 w-full sm:w-auto">
            {/* Sync Status */}
            <div className="px-2 sm:px-3 py-1.5 sm:py-2 bg-black/50 border border-cyan-400 rounded-lg font-mono text-[10px] sm:text-xs text-cyan-300 whitespace-nowrap">
              {syncStatus}
            </div>

            {/* Summary Button */}
            <button
              onClick={() => setShowSummary(!showSummary)}
              className="px-2 sm:px-4 py-1.5 sm:py-2 bg-gradient-to-r from-purple-600 to-pink-600 text-white font-mono text-[10px] sm:text-sm border border-purple-400 hover:from-purple-700 to-pink-700 hover:shadow-lg transform hover:scale-105 transition-all duration-200 whitespace-nowrap"
            >
              {showSummary ? 'Hide' : 'Show'} Summary
            </button>

            {/* Download Report Button */}
            <button
              onClick={handleDownloadReport}
              className="px-2 sm:px-4 py-1.5 sm:py-2 bg-gradient-to-r from-blue-500 to-sky-500 text-white font-mono text-[10px] sm:text-sm border border-blue-400 hover:from-blue-600 hover:to-sky-600 hover:shadow-lg transform hover:scale-105 transition-all duration-200 whitespace-nowrap"
            >
              📄 Report
            </button>

            {/* Export to Excel Button */}
            <button
              onClick={exportToExcel}
              className="px-2 sm:px-4 py-1.5 sm:py-2 bg-gradient-to-r from-green-500 to-emerald-500 text-white font-mono text-[10px] sm:text-sm border border-green-400 hover:from-green-600 to-emerald-600 hover:shadow-lg transform hover:scale-105 transition-all duration-200 whitespace-nowrap"
            >
              📊 Excel
            </button>

            {/* Countdown Timer */}
            {selectionStartTime && (
              <div className={`font-mono text-sm sm:text-base ${countdownRemaining < 60000 ? 'text-red-400 animate-pulse' : 'text-yellow-300'} bg-black/50 px-3 py-2 rounded-lg border ${countdownRemaining < 60000 ? 'border-red-400' : 'border-yellow-400'}`}>
                <span className="flex items-center gap-2">
                  ⏰ Time Remaining: {formatRemaining(countdownRemaining)}
                </span>
              </div>
            )}

            {/* Reset Button */}
            {getAllOperatorsLocked(assignments, operators.length) && (
              <button
                onClick={handleReset}
                className="px-2 sm:px-4 py-1.5 sm:py-2 bg-gradient-to-r from-red-500 to-orange-500 text-white font-mono text-[10px] sm:text-sm border border-red-400 hover:from-red-600 to-orange-600 hover:shadow-lg transform hover:scale-105 transition-all duration-200 whitespace-nowrap"
              >
                Reset All
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Content — operators and assignment in one line */}
      <div className="flex-1 flex flex-col gap-6 p-4 sm:p-6 md:p-8 items-center max-w-7xl mx-auto w-full">

        {/* Live Assignment Display */}
        <div className="w-full max-w-6xl mb-6">
          <div className="border-2 border-yellow-400/50 bg-yellow-900/20 p-4 rounded-lg backdrop-blur-sm">
            <h3 className="font-mono text-sm font-bold mb-3 text-yellow-300 text-center">
              📡 LIVE ASSIGNMENTS 📡
            </h3>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
              {operators.map((name, index) => {
                const id = index + 1;
                const assignment = assignments[id];
                const isLockedStatus = isLocked(assignment);

                return (
                  <div key={id} className={`p-2 rounded-lg border text-center font-mono text-xs ${isLockedStatus
                    ? 'border-purple-400 bg-purple-900/30 text-purple-300'
                    : assignment?.country
                      ? 'border-green-400 bg-green-900/30 text-green-300'
                      : 'border-gray-400 bg-gray-900/30 text-gray-400'
                    }`}>
                    <div className="font-bold text-xs">{name}</div>
                    <div className="text-xs mt-1">
                      {assignment?.country || 'Unassigned'}
                    </div>
                    {isLockedStatus && (
                      <div className="text-xs text-purple-400 mt-1">
                        🔒 {formatRemaining(remainingMs(assignment))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Combined: Officer Selection + Assignment Card in One Line */}
        <div className="flex flex-col-reverse lg:flex-row gap-6 w-full max-w-7xl">

          {/* Left: Officer Selection */}
          <div className="flex-1">
            <h2 className="font-mono text-sm tracking-widest uppercase text-purple-300 text-center mb-4">
              ✨ Officer NDC No ✨
            </h2>
            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-3 sm:gap-4 justify-center">
              {operators.map((operatorName, index) => {
                const id = index + 1;
                const a = assignments[id];
                const userLocked = isLocked(a);
                const isSelected = selectedUser === id;
                // Display operator name directly from file, don't add custom names
                const displayName = operatorName;

                return (
                  <button
                    key={id}
                    onClick={() => handleUserClick(id)}
                    onDoubleClick={() => handleOperatorNameEdit(id)}
                    disabled={isShuffling}
                    className={`
                      aspect-square w-full max-w-[4.5rem] sm:max-w-[6rem] border-2 font-mono transition-all duration-300 transform hover:scale-110
                      flex flex-col items-center justify-center gap-0.5 sm:gap-1 relative
                      ${userLocked
                        ? "border-purple-400 bg-purple-900/50 text-purple-300 cursor-default shadow-lg"
                        : isSelected
                          ? "border-pink-400 bg-pink-600/20 text-pink-300 shadow-xl ring-2 ring-pink-400"
                          : "border-blue-400 bg-blue-600/20 text-blue-300 hover:border-cyan-400 hover:bg-cyan-600/30 hover:shadow-lg"
                      }
                      ${isShuffling ? "opacity-50 cursor-wait animate-pulse" : ""}
                    `}
                  >
                    <span className="text-base sm:text-xl font-bold leading-tight text-center px-1 drop-shadow">
                      {displayName}
                    </span>

                    {/* Main countdown timer - show on all buttons when countdown is active */}
                    {selectionStartTime && (
                      <span className={`text-[10px] sm:text-[11px] tracking-wider uppercase font-bold ${countdownRemaining < 60000
                        ? 'text-red-400 animate-pulse'
                        : 'text-yellow-300'
                        }`}>
                        ⏰ {formatRemaining(countdownRemaining)}
                      </span>
                    )}

                    {/* Locked indicator - only show when not in countdown mode */}
                    {!selectionStartTime && userLocked && (
                      <span className="text-[11px] sm:text-[12px] tracking-wider uppercase text-purple-400">
                        🔒 Locked
                      </span>
                    )}

                    {/* Selection indicator */}
                    {isSelected && !userLocked && (
                      <div className="absolute top-1 right-1 w-2 h-2 bg-pink-400 rounded-full animate-ping" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Assignment Card */}
          <div className="flex-1 lg:flex-initial lg:w-96">
            <h2 className="font-mono text-sm tracking-widest uppercase text-purple-300 text-center mb-4">
              🎯 Country Assignment 🎯
            </h2>
            <div
              className={`
                relative border-2 bg-gradient-to-br from-purple-900/50 to-pink-900/50 p-6 sm:p-10 flex flex-col gap-4 sm:gap-6 min-h-[250px] sm:min-h-[350px] flex-1 md:flex-initial rounded-xl shadow-2xl backdrop-blur-sm
                ${isShuffling
                  ? "border-pink-400 shadow-pink-500/50"
                  : !selectedAssignment
                    ? "border-blue-400/50"
                    : locked
                      ? "border-purple-400 bg-purple-900/30"
                      : "border-green-400 bg-green-900/30"
                }
              `}
            >
              {isShuffling ? (
                <>
                  <span className="font-mono text-xs tracking-widest uppercase text-pink-300">
                    Officer {selectedUser}
                  </span>
                  <span className="font-mono text-3xl sm:text-4xl font-bold text-pink-300 animate-pulse drop-shadow-lg">
                    {shufflingDisplay}
                  </span>
                  <div className="border border-pink-400 bg-pink-500/20 p-3 sm:p-4 rounded-lg">
                    <span className="font-mono text-xs tracking-widest uppercase text-pink-300 animate-bounce">
                      ✨ Shuffling... ✨
                    </span>
                  </div>
                </>
              ) : selectedUser !== null && selectedAssignment ? (
                <>
                  <span
                    className={`font-mono text-xs tracking-widest uppercase ${locked ? "text-purple-300" : "text-green-300"
                      }`}
                  >
                    {operators[selectedUser - 1] || `Officer ${selectedUser}`}
                  </span>
                  <span
                    className={`font-mono text-3xl sm:text-4xl font-bold ${locked ? "text-purple-200" : "text-green-200"
                      } drop-shadow-lg`}
                  >
                    {selectedAssignment.country}
                  </span>

                  <div className={`border-2 ${locked
                    ? "border-purple-400 bg-purple-900/30"
                    : "border-green-400 bg-green-900/30"
                    } p-3 sm:p-4 rounded-lg backdrop-blur-sm`}>
                    <span
                      className={`font-mono text-xs tracking-widest uppercase ${locked ? "text-purple-300" : "text-green-300"
                        }`}
                    >
                      {locked ? "🔒 Locked" : "🎉 Available"}
                    </span>

                    {locked && selectedAssignment.lockedAt && (
                      <>
                        <span className="font-sans text-xs text-purple-400 block mt-1">
                          Locked at {new Date(selectedAssignment.lockedAt).toLocaleTimeString()}
                        </span>
                        <span className="font-mono text-xs text-purple-300 block mt-1">
                          ⏰ Unlocks in {formatRemaining(remaining)}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Individual Officer Summary */}
                  <div className="border border-purple-400/50 bg-purple-900/20 p-3 sm:p-4 rounded-lg backdrop-blur-sm mt-2">
                    <h4 className="font-mono text-xs font-bold text-purple-300 mb-2">
                      📋 OFFICER SUMMARY 📋
                    </h4>
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="font-mono text-xs text-purple-400">ID:</span>
                        <span className="font-mono text-xs text-purple-200">{selectedUser}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="font-mono text-xs text-purple-400">Name:</span>
                        <span className="font-mono text-xs text-purple-200">{operators[selectedUser - 1]}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="font-mono text-xs text-purple-400">Country:</span>
                        <span className="font-mono text-xs text-purple-200">{selectedAssignment.country}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="font-mono text-xs text-purple-400">Status:</span>
                        <span className={`font-mono text-xs font-bold ${locked ? 'text-purple-300' : 'text-green-300'
                          }`}>
                          {locked ? '🔒 LOCKED' : '🎉 AVAILABLE'}
                        </span>
                      </div>
                      {locked && (
                        <div className="flex justify-between items-center">
                          <span className="font-mono text-xs text-purple-400">Time Left:</span>
                          <span className="font-mono text-xs text-purple-300">{formatRemaining(remaining)}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {locked && (
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-gradient-to-r from-purple-400 to-pink-400 rounded-full">
                      <div
                        className="h-full bg-gradient-to-r from-purple-400 to-pink-400 transition-all duration-1000 ease-linear"
                        style={{ width: `${drainPercent}%` }}
                      />
                    </div>
                  )}
                </>
              ) : (
                <span className="font-mono text-sm text-purple-400">
                  Select an officer
                </span>
              )}
            </div>
          </div>
        </div>
        ```
      </div>

      {/* Summary Panel */}
      {showSummary && (
        <div className="border-t border-muted px-4 sm:px-8 py-6">
          <div className="max-w-7xl mx-auto">
            <h2 className="font-mono text-lg font-bold mb-4">Country Assignment Summary</h2>

            {/* Warning when all countries are at limit */}
            {(() => {
              const available = getAvailableCountries(countries, assignments, countryLimits, operators.length);
              if (available.length === 0) {
                return (
                  <div className="mb-6 p-4 border-2 border-red-400 bg-red-900/30 rounded-lg backdrop-blur-sm">
                    <p className="font-mono text-sm text-red-300 text-center">
                      ⚠️ All countries have reached their limits! ⚠️
                    </p>
                    <p className="font-mono text-xs text-red-400 text-center mt-2">
                      Consider resetting assignments or increasing country limits.
                    </p>
                  </div>
                );
              }
              return null;
            })()}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Country Selections */}
              <div className="border-2 border-purple-400/50 bg-purple-900/20 p-4 rounded-lg backdrop-blur-sm">
                <h3 className="font-mono text-sm font-bold mb-3 text-purple-300">
                  📊 Country Selections 📊
                </h3>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {(() => {
                    const stats = getCountryStatistics(assignments, operators.length);
                    return Object.entries(stats)
                      .sort(([, a], [, b]) => b - a)
                      .map(([country, count]) => {
                        const limit = countryLimits[country];
                        const isAtLimit = limit && count >= limit;
                        return (
                          <div key={country} className="flex justify-between items-center font-mono text-sm">
                            <span className={isAtLimit ? 'text-red-300' : 'text-purple-200'}>
                              {country}
                            </span>
                            <span className="text-purple-400">
                              {count} {limit && `/ ${limit}`}
                            </span>
                          </div>
                        );
                      });
                  })()}
                </div>
              </div>

              {/* Available Countries */}
              <div className="border-2 border-green-400/50 bg-green-900/20 p-4 rounded-lg backdrop-blur-sm">
                <h3 className="font-mono text-sm font-bold mb-3 text-green-300">
                  🌍 Available Countries 🌍
                </h3>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {(() => {
                    const available = getAvailableCountries(countries, assignments, countryLimits, operators.length);
                    const stats = getCountryStatistics(assignments, operators.length);
                    return available.map(country => {
                      const count = stats[country] || 0;
                      const limit = countryLimits[country];
                      return (
                        <div key={country} className="flex justify-between items-center font-mono text-sm">
                          <span className="text-green-200">{country}</span>
                          <span className="text-green-400">
                            {count} {limit && `/ ${limit}`}
                          </span>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>
            </div>

            {/* Total Statistics */}
            <div className="mt-6 border-2 border-blue-400/50 bg-blue-900/20 p-4 rounded-lg backdrop-blur-sm">
              <h3 className="font-mono text-sm font-bold mb-3 text-blue-300">
                📈 Overall Statistics 📈
              </h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 font-mono text-sm">
                <div className="bg-black/30 p-3 rounded-lg">
                  <span className="text-blue-400 block">Total Selected:</span>
                  <span className="ml-2 text-blue-200 font-bold">
                    {Object.values(getCountryStatistics(assignments, operators.length)).reduce((a, b) => a + b, 0)} / {operators.length}
                  </span>
                </div>
                <div className="bg-black/30 p-3 rounded-lg">
                  <span className="text-blue-400 block">Countries Available:</span>
                  <span className="ml-2 text-blue-200 font-bold">
                    {getAvailableCountries(countries, assignments, countryLimits, operators.length).length}
                  </span>
                </div>
                <div className="bg-black/30 p-3 rounded-lg">
                  <span className="text-blue-400 block">Countries at Limit:</span>
                  <span className="ml-2 text-blue-200 font-bold">
                    {(() => {
                      const stats = getCountryStatistics(assignments, operators.length);
                      return Object.entries(countryLimits).filter(([country, limit]) =>
                        (stats[country] || 0) >= limit
                      ).length;
                    })()}
                  </span>
                </div>
                <div className="bg-black/30 p-3 rounded-lg">
                  <span className="text-blue-400 block">Officers Locked:</span>
                  <span className="ml-2 text-blue-200 font-bold">
                    {Object.values(assignments).filter(a => isLocked(a)).length} / {operators.length}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Officer Name Modal */}
      {editingOperator !== null && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-card border border-foreground p-6 rounded-lg max-w-sm w-full">
            <h3 className="font-mono text-lg font-bold mb-4">
              Edit Officer {editingOperator} Name
            </h3>
            <input
              type="text"
              value={tempName}
              onChange={(e) => setTempName(e.target.value)}
              placeholder="Enter officer name (e.g., Alpha, Bravo, Charlie)"
              className="w-full px-3 py-2 border border-foreground bg-background font-mono text-sm focus:outline-none focus:border-primary mb-4"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleOperatorNameSave();
                } else if (e.key === 'Escape') {
                  handleOperatorNameCancel();
                }
              }}
            />
            <div className="flex gap-2">
              <button
                onClick={handleOperatorNameSave}
                className="flex-1 px-4 py-2 bg-primary text-primary-foreground font-mono text-sm border border-primary hover:bg-primary/90 transition-colors"
              >
                Save
              </button>
              <button
                onClick={handleOperatorNameCancel}
                className="flex-1 px-4 py-2 bg-background text-foreground font-mono text-sm border border-foreground hover:bg-muted transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NDC Confirmation Dialog */}
      {showNdcConfirmation && pendingUserId !== null && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-gradient-to-br from-purple-900 to-slate-800 border border-purple-400/50 p-6 rounded-lg max-w-md w-full backdrop-blur-sm shadow-xl">
            <h3 className="font-mono text-lg font-bold mb-4 text-purple-200">
              🔍 Confirm NDC Number
            </h3>
            <p className="font-mono text-sm text-purple-300 mb-4">
              Kindly enter the exact NDC number in order to assign a country to the {pendingUserId} Officer.
            </p>

            {/* Officer Details display */}
            {(() => {
              const currentNdc = operators[pendingUserId - 1];
              const officer = officerDetails[currentNdc];
              return (
                <div className="bg-black/30 p-4 rounded-lg mb-4 border border-purple-500/20">
                  <div className="mb-3 pb-2 border-b border-purple-500/10">
                    <p className="font-mono text-[10px] uppercase tracking-widest text-purple-400 mb-1">Officer Identity</p>
                    <p className="font-mono text-sm font-bold text-purple-100">
                      {officer?.rank} {officer?.name}
                    </p>
                  </div>
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-widest text-purple-400 mb-1">Assigned NDC</p>
                    <p className="font-mono text-xl font-black text-green-400 tracking-wider">
                      {currentNdc}
                    </p>
                  </div>
                </div>
              );
            })()}

            <div className="relative">
              <span className="absolute left-3 top-1/2 transform -translate-y-1/2 font-mono text-sm text-purple-400 pointer-events-none">
                NDC-
              </span>
              <input
                type="text"
                value={ndcConfirmationInput}
                onChange={(e) => {
                  // Only allow numbers
                  const value = e.target.value.replace(/[^0-9]/g, '');
                  setNdcConfirmationInput(value);
                  // Clear error when user starts typing
                  if (value) setNdcConfirmationError('');
                }}
                placeholder="###"
                className="w-full p-3 pl-12 rounded-lg bg-black/50 border border-purple-400/30 text-purple-200 font-mono text-sm placeholder-purple-500 focus:border-purple-400 focus:outline-none focus:ring-2 focus:ring-purple-400/20"
                autoFocus
              />
            </div>

            {/* Error Message */}
            {ndcConfirmationError && (
              <div className="mt-3 p-3 bg-red-900/30 border border-red-400/50 rounded-lg backdrop-blur-sm">
                <p className="font-mono text-sm text-red-300">
                  {ndcConfirmationError}
                </p>
              </div>
            )}
            <div className="flex gap-3 mt-4">
              <button
                onClick={handleNdcConfirmation}
                disabled={isConfirmingNdc}
                className={`flex-1 px-4 py-2 font-mono text-sm border transition-all duration-200 ${isConfirmingNdc
                  ? 'bg-gray-600 text-gray-300 border-gray-500 cursor-not-allowed'
                  : 'bg-gradient-to-r from-green-500 to-emerald-500 text-white border-green-400 hover:from-green-600 hover:to-emerald-600 hover:shadow-lg transform hover:scale-105'
                  }`}
              >
                {isConfirmingNdc ? (
                  <span className="flex items-center justify-center gap-2">
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    Processing...
                  </span>
                ) : (
                  '✅ Confirm'
                )}
              </button>
              <button
                onClick={handleNdcConfirmationCancel}
                disabled={isConfirmingNdc}
                className={`flex-1 px-4 py-2 font-mono text-sm border transition-all duration-200 ${isConfirmingNdc
                  ? 'bg-gray-600 text-gray-300 border-gray-500 cursor-not-allowed'
                  : 'bg-gradient-to-r from-red-500 to-pink-500 text-white border-red-400 hover:from-red-600 hover:to-pink-600 hover:shadow-lg transform hover:scale-105'
                  }`}
              >
                {isConfirmingNdc ? '⏳ Processing...' : '❌ Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Confirmation Dialog */}
      {showResetConfirmation && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-gradient-to-br from-slate-800 to-slate-900 border border-red-400/50 p-6 rounded-lg max-w-md w-full shadow-xl">
            <h3 className="font-mono text-lg font-bold mb-4 text-red-300">
              🔥 Confirm Reset 🔥
            </h3>
            <p className="font-mono text-sm text-slate-300 mb-6">
              Are you sure you want to reset all assignments? A final PDF report will be generated before all data is cleared.
              <br />
              <strong className="text-red-400">This action cannot be undone.</strong>
            </p>
            <div className="flex gap-4">
              <button
                onClick={proceedWithReset}
                className="flex-1 px-4 py-2 font-mono text-sm border transition-all duration-200 bg-gradient-to-r from-red-500 to-orange-500 text-white border-red-400 hover:from-red-600 hover:to-orange-600 hover:shadow-lg transform hover:scale-105"
              >
                Confirm & Reset
              </button>
              <button
                onClick={() => setShowResetConfirmation(false)}
                className="flex-1 px-4 py-2 font-mono text-sm border transition-all duration-200 bg-slate-600/50 text-slate-200 border-slate-500 hover:bg-slate-500/50 hover:text-white"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

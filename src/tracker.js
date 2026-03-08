const fs = require('fs');
const path = require('path');
const os = require('os');

// Helper to get state file path
function getStateFilePath() {
    const VAULT_DATA_PATH = path.join(os.homedir(), 'Library/Mobile Documents/iCloud~md~obsidian/Documents/yehua的笔记/2-Areas领域范围/00_小哩中枢/data', 'active_tasks_v2.json');
    return process.env.TRACKER_STATE_FILE || VAULT_DATA_PATH;
}

/**
 * V2 State Structure:
 * {
 *   "threads": {
 *      "ProjectName": {
 *         "startTime": 123456789,
 *         "lastInteractionTime": 123456789,
 *         "deviceId": "MacStudio"
 *      }
 *   }
 * }
 */

function readState() {
    const file = getStateFilePath();
    if (!fs.existsSync(file)) {
        return { threads: {} };
    }
    try {
        const data = fs.readFileSync(file, 'utf8');
        return JSON.parse(data);
    } catch (e) {
        return { threads: {} };
    }
}

function writeState(state) {
    const file = getStateFilePath();
    const dir = path.dirname(file);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(file, JSON.stringify(state, null, 2), 'utf8');
}

/**
 * Starts or updates a specific thread.
 */
function startThread(projectName, deviceId = "Unknown") {
    const state = readState();
    const now = Date.now();

    // If it doesn't exist, create it.
    if (!state.threads[projectName]) {
        state.threads[projectName] = {
            startTime: now,
            lastInteractionTime: now,
            deviceId: deviceId
        };
    } else {
        // Just refresh interaction
        state.threads[projectName].lastInteractionTime = now;
        state.threads[projectName].deviceId = deviceId;
    }

    writeState(state);
    return state.threads[projectName];
}

/**
 * Updates the interaction heartbeat of a thread without restarting it.
 */
function updateThread(projectName) {
    const state = readState();
    const now = Date.now();
    if (state.threads[projectName]) {
        state.threads[projectName].lastInteractionTime = now;
        writeState(state);
        return true;
    }
    return false;
}

/**
 * Ends a specific thread and returns the log entry.
 */
function endThread(projectName) {
    const state = readState();
    const thread = state.threads[projectName];

    if (!thread) return null;

    const now = Date.now();
    const AUTO_PAUSE_THRESHOLD = 2 * 60 * 60 * 1000; // 2 hours

    let endTime = now;
    let isAutoPaused = false;

    // DECISION 3: Cutaway logic. If 2 hours passed since last interaction,
    // cutoff at lastInteractionTime + 5 mins buffer (maxed at current time).
    if (now - thread.lastInteractionTime > AUTO_PAUSE_THRESHOLD) {
        endTime = Math.min(thread.lastInteractionTime + (5 * 60 * 1000), now);
        isAutoPaused = true;
    }

    const elapsedMs = endTime - thread.startTime;
    const elapsedSeconds = Math.max(0, Math.floor(elapsedMs / 1000));

    const logEntry = {
        project: projectName,
        startTime: thread.startTime,
        endTime: endTime,
        elapsedSeconds: elapsedSeconds,
        isAutoPaused: isAutoPaused,
        deviceId: thread.deviceId
    };

    // Remove from active threads
    delete state.threads[projectName];
    writeState(state);

    // PERSISTENT HISTORY: Append to history.json in the same folder
    try {
        const historyFile = path.join(path.dirname(getStateFilePath()), 'history.json');
        let history = [];
        if (fs.existsSync(historyFile)) {
            const histData = fs.readFileSync(historyFile, 'utf8');
            history = JSON.parse(histData);
        }
        history.push(logEntry);
        // Keep only last 100 entries to prevent bloat
        if (history.length > 100) history.shift();
        fs.writeFileSync(historyFile, JSON.stringify(history, null, 2), 'utf8');
    } catch (e) {
        console.error("Failed to write history:", e);
    }

    return logEntry;
}

/**
 * Lists all active threads.
 */
function listThreads() {
    const state = readState();
    return Object.keys(state.threads).map(name => {
        const t = state.threads[name];
        return {
            project: name,
            startTime: t.startTime,
            lastInteractionTime: t.lastInteractionTime,
            deviceId: t.deviceId,
            elapsedSeconds: Math.floor((Date.now() - t.startTime) / 1000)
        };
    });
}

/**
 * Legacy support/Helper for getting specific status
 */
function getStatus() {
    return readState();
}

module.exports = {
    startThread,
    updateThread,
    endThread,
    listThreads,
    getStatus,
    getStateFilePath
};

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { startThread, updateThread, endThread, listThreads } = require('../src/tracker.js');

const TEST_STATE_DIR = path.join(__dirname, 'test_state_v2');
const TEST_STATE_FILE = path.join(TEST_STATE_DIR, 'active_tasks_v2.json');

function setup() {
    if (!fs.existsSync(TEST_STATE_DIR)) fs.mkdirSync(TEST_STATE_DIR, { recursive: true });
    if (fs.existsSync(TEST_STATE_FILE)) fs.unlinkSync(TEST_STATE_FILE);
    process.env.TRACKER_STATE_FILE = TEST_STATE_FILE;
}

function cleanup() {
    if (fs.existsSync(TEST_STATE_FILE)) fs.unlinkSync(TEST_STATE_FILE);
    if (fs.existsSync(TEST_STATE_DIR)) fs.rmdirSync(TEST_STATE_DIR);
}

async function runTests() {
    console.log("🚀 Starting Task Tracker V2 Tests (Multiplexing)...\n");
    setup();

    try {
        // Test 1: Parallel Start
        console.log("Test 1: Start Task A and Task B in parallel");
        startThread("Task A", "MacStudio");
        startThread("Task B", "MacBook");

        let threads = listThreads();
        assert.strictEqual(threads.length, 2, "Should have 2 active threads");
        assert.ok(threads.find(t => t.project === "Task A"), "Task A missing");
        assert.ok(threads.find(t => t.project === "Task B"), "Task B missing");

        // Test 2: Individual End
        console.log("Test 2: End Task A, B should remain");
        const logA = endThread("Task A");
        assert.strictEqual(logA.project, "Task A");
        assert.strictEqual(logA.deviceId, "MacStudio");

        threads = listThreads();
        assert.strictEqual(threads.length, 1, "Should have 1 thread left");
        assert.strictEqual(threads[0].project, "Task B");

        // Test 3: Auto-pause Cutoff Logic
        console.log("Test 3: Testing 2-hour cutoff (Auto-pause)");
        // MANUALLY MANIPULATE STATE to simulate a task from 3 hours ago with last interaction 3 hours ago
        const state = JSON.parse(fs.readFileSync(TEST_STATE_FILE, 'utf8'));
        const threeHoursAgo = Date.now() - (3 * 60 * 60 * 1000);
        state.threads["Old Task"] = {
            startTime: threeHoursAgo,
            lastInteractionTime: threeHoursAgo,
            deviceId: "Ghost"
        };
        fs.writeFileSync(TEST_STATE_FILE, JSON.stringify(state));

        const logOld = endThread("Old Task");
        assert.strictEqual(logOld.isAutoPaused, true, "Should be auto-paused");
        // Duration should be approx 5 minutes (300 seconds) because of the cutoff rule
        assert.ok(logOld.elapsedSeconds >= 300 && logOld.elapsedSeconds < 400, `Duration should be cut to ~300s, got ${logOld.elapsedSeconds}`);

        // Test 4: Heartbeat update
        console.log("Test 4: Testing updateThread (Heartbeat)");
        startThread("Heartbeat Task", "Monitor");
        const t1 = listThreads().find(t => t.project === "Heartbeat Task").lastInteractionTime;

        // Block for 20ms to ensure time changes
        const waitStart = Date.now();
        while (Date.now() - waitStart < 20) { }

        updateThread("Heartbeat Task");
        const t2 = listThreads().find(t => t.project === "Heartbeat Task").lastInteractionTime;

        assert.ok(t2 > t1, `lastInteractionTime should have increased: ${t2} <= ${t1}`);

        console.log("\n✅ ALL V2 TESTS PASSED!");
    } catch (err) {
        console.error("\n❌ V2 TEST FAILED:", err.message);
        console.error(err.stack);
        process.exit(1);
    } finally {
        cleanup();
    }
}

runTests();

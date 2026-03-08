const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { startTask, endTask, getStatus } = require('../src/tracker.js');

// 模拟测试用的状态文件目录
const TEST_STATE_DIR = path.join(__dirname, 'test_state');
const TEST_STATE_FILE = path.join(TEST_STATE_DIR, 'active_tasks.json');

// Helper to setup mock environment
function setup() {
    if (!fs.existsSync(TEST_STATE_DIR)) {
        fs.mkdirSync(TEST_STATE_DIR, { recursive: true });
    }
    if (fs.existsSync(TEST_STATE_FILE)) {
        fs.unlinkSync(TEST_STATE_FILE); // clear state
    }
    // Override the state file path in tracker
    process.env.TRACKER_STATE_FILE = TEST_STATE_FILE;
}

function cleanup() {
    if (fs.existsSync(TEST_STATE_FILE)) {
        fs.unlinkSync(TEST_STATE_FILE);
    }
    if (fs.existsSync(TEST_STATE_DIR)) {
        fs.rmdirSync(TEST_STATE_DIR);
    }
}

async function runTests() {
    console.log("🚀 Starting Task Tracker Tests...\n");
    setup();

    try {
        // Test 1: Initial Status
        console.log("Test 1: Check initial status (should be empty)");
        let status = getStatus();
        assert.strictEqual(status.activeProject, null, "Initial project should be null");

        // Test 2: Start a Task
        console.log("Test 2: Start new task 'Project Alpha'");
        startTask("Project Alpha");
        status = getStatus();
        assert.strictEqual(status.activeProject, "Project Alpha", "Active project should match");
        assert.ok(status.startTime > 0, "Start time should be set");

        // Let time pass
        await new Promise(resolve => setTimeout(resolve, 1100));

        // Test 3: Stop the Task
        console.log("Test 3: End the current task");
        const logEntry = endTask();
        assert.strictEqual(logEntry.project, "Project Alpha", "Ended project should match");
        assert.ok(logEntry.elapsedSeconds >= 1, `Elapsed time should be at least 1s, got ${logEntry.elapsedSeconds}`);

        // Verify state is cleared
        status = getStatus();
        assert.strictEqual(status.activeProject, null, "Project should be null after ending");

        // Test 4: Switch Tasks (Implicit End)
        console.log("Test 4: Switch tasks implicitly");
        startTask("Project Beta");
        const switchEntry = startTask("Project Gamma"); // This should end Beta and start Gamma

        assert.strictEqual(switchEntry.project, "Project Beta", "Should have ended the previous project Beta");
        assert.ok(switchEntry.elapsedSeconds !== undefined, "Should have calculated elapsed time for Beta");

        status = getStatus();
        assert.strictEqual(status.activeProject, "Project Gamma", "New active project should be Gamma");

        console.log("\n✅ ALL TESTS PASSED!");
    } catch (err) {
        console.error("\n❌ TEST FAILED:", err.message);
        console.error(err.stack);
        process.exit(1);
    } finally {
        cleanup();
    }
}

runTests();

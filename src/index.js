const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { z } = require("zod");
const fs = require('fs');
const path = require('path');
const os = require('os');
const { startThread, updateThread, endThread, listThreads } = require('./tracker.js');

// Helper to format date
function getTodayDateStr() {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function getTimeStr(ms) {
    const d = ms ? new Date(ms) : new Date();
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const seconds = String(d.getSeconds()).padStart(2, '0');
    return `${hours}:${minutes}:${seconds}`;
}

// Function to append to Daily Note
function appendToDailyNote(logEntry, summaryText) {
    if (!logEntry) return;

    const dailyNoteDir = path.join(os.homedir(), "Library", "Mobile Documents", "iCloud~md~obsidian", "Documents", "yehua的笔记", "0-DailyNote（日记）");
    const dailyNoteFile = path.join(dailyNoteDir, `${getTodayDateStr()}.md`);

    if (!fs.existsSync(dailyNoteDir)) fs.mkdirSync(dailyNoteDir, { recursive: true });

    if (!fs.existsSync(dailyNoteFile)) {
        fs.writeFileSync(dailyNoteFile, `# ${getTodayDateStr()} 运行日记\n\n## System Optimizer Interrupts\n`, 'utf8');
    } else {
        const content = fs.readFileSync(dailyNoteFile, 'utf8');
        if (!content.includes("## System Optimizer Interrupts")) {
            fs.appendFileSync(dailyNoteFile, "\n## System Optimizer Interrupts\n", 'utf8');
        }
    }

    const minutes = Math.floor(logEntry.elapsedSeconds / 60);
    const durationStr = minutes > 0 ? `${minutes} 分钟` : `${logEntry.elapsedSeconds} 秒`;

    let logText = `### [${getTimeStr(logEntry.endTime)}] Thread Ended: ${logEntry.project}\n`;
    logText += `- **来源**: \`${logEntry.deviceId}\`\n`;
    logText += `- **耗时**: ${durationStr}${logEntry.isAutoPaused ? " (⚠️ Auto-Paused/Timeout Cutoff)" : ""}\n`;
    if (summaryText) {
        logText += `- **摘要**: ${summaryText}\n`;
    }
    logText += `\n`;

    fs.appendFileSync(dailyNoteFile, logText, 'utf8');
}

async function runServer() {
    console.error("Starting Task Tracker V2 MCP Server...");

    const server = new McpServer({
        name: "task-tracker",
        version: "2.0.0"
    });

    // 1. Tool: start_thread
    server.tool(
        "start_thread",
        "开启或更新一个并行任务线程。这不会结束其他正在运行的任务，支持多任务并进。",
        {
            project_name: z.string().describe("项目或任务名称。"),
            device_id: z.string().optional().describe("发出指令的设备标识（如 MacStudio, MacBook, OpenClaw）。默认为 Unknown。")
        },
        async (args) => {
            const { project_name, device_id } = args;
            const thread = startThread(project_name, device_id || "Unknown");
            return {
                content: [{ type: "text", text: `Thread '${project_name}' is now active on ${thread.deviceId}.` }]
            };
        }
    );

    // 1.1 Tool: update_thread (Heartbeat)
    server.tool(
        "update_thread",
        "更新并行任务线程的心跳时间。这用于防止长时间运行的任务被误判为超时。",
        {
            project_name: z.string().describe("项目或任务名称。")
        },
        async (args) => {
            const { project_name } = args;
            const success = updateThread(project_name);
            if (success) {
                return {
                    content: [{ type: "text", text: `Heartbeat for thread '${project_name}' updated.` }]
                };
            } else {
                return {
                    content: [{ type: "text", text: `Error: No active thread found with name '${project_name}'.` }]
                };
            }
        }
    );

    // 2. Tool: end_thread
    server.tool(
        "end_thread",
        "手动结束指定的任务线程，结算时间并记录到 Daily Note。",
        {
            project_name: z.string().describe("要结束的项目名称。"),
            completion_summary: z.string().optional().describe("对该任务阶段性成果的简要总结。")
        },
        async (args) => {
            const { project_name, completion_summary } = args;
            const logEntry = endThread(project_name);

            if (!logEntry) {
                return {
                    content: [{ type: "text", text: `Error: No active thread found with name '${project_name}'.` }]
                };
            }

            appendToDailyNote(logEntry, completion_summary);
            const minutes = Math.floor(logEntry.elapsedSeconds / 60);
            return {
                content: [{ type: "text", text: `Thread '${project_name}' ended. Time spent: ${minutes} min. Logged to Daily Note.` }]
            };
        }
    );

    // 3. Tool: list_active_threads
    server.tool(
        "list_active_threads",
        "列出当前所有活跃的并行任务及其已持续时间。",
        {},
        async () => {
            const threads = listThreads();
            if (threads.length === 0) {
                return { content: [{ type: "text", text: "目前没有活跃的任务线程。" }] };
            }

            const listStr = threads.map(t => {
                const mins = Math.floor(t.elapsedSeconds / 60);
                return `- **${t.project}** (${t.deviceId}): 已持续 ${mins} 分钟`;
            }).join('\n');

            return {
                content: [{ type: "text", text: `当前活跃线程:\n${listStr}` }]
            };
        }
    );

    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("Task Tracker V2 (Multiplexed) is ready.");
}

runServer().catch((e) => {
    console.error("Server Error:", e);
    process.exit(1);
});

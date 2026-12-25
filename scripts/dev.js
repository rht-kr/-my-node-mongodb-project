const { spawn } = require("node:child_process");

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const spawnOptions = {
    stdio: "inherit",
    detached: process.platform !== "win32",
    shell: process.platform === "win32"
};

const services = [
    { name: "server", args: ["--prefix", "server", "run", "dev"] },
    { name: "client", args: ["--prefix", "client", "run", "dev"] }
];
const children = services.map((service) => ({
    ...service,
    child: spawn(npmCommand, service.args, spawnOptions)
}));

let stopping = false;

function stopAll(signal = "SIGTERM") {
    if (stopping) return;
    stopping = true;
    for (const { child } of children) {
        if (child.pid && child.exitCode === null) {
            try {
                if (process.platform === "win32") child.kill(signal);
                else process.kill(-child.pid, signal);
            } catch (error) {
                if (error.code !== "ESRCH") throw error;
            }
        }
    }
}

for (const { name, child } of children) {
    child.on("error", (error) => {
        console.error(`Unable to start ${name}: ${error.message}`);
        stopAll();
        process.exitCode = 1;
    });
    child.on("exit", (code, signal) => {
        if (!stopping && (code !== 0 || signal)) {
            console.error(`${name} stopped${signal ? ` (${signal})` : ` with exit code ${code}`}.`);
            stopAll();
            process.exitCode = code || 1;
        }
    });
}

process.on("SIGINT", () => stopAll("SIGINT"));
process.on("SIGTERM", () => stopAll("SIGTERM"));

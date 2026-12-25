const path = require('node:path');
const { spawn } = require('node:child_process');

const nodemonPath = path.join(__dirname, '..', 'node_modules', 'nodemon', 'bin', 'nodemon.js');
const child = spawn(process.execPath, [nodemonPath, 'index.js'], {
    stdio: 'inherit',
    env: { ...process.env, YUWA_LOCAL_DEV: 'true' }
});

child.on('error', (error) => {
    console.error(`Unable to start the development server: ${error.message}`);
    process.exitCode = 1;
});

child.on('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exitCode = code || 0;
});

for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => child.kill(signal));
}

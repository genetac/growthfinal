import { spawn } from 'node:child_process';
import process from 'node:process';
import os from 'node:os';

const python = process.env.PYTHON || (os.platform() === 'win32' ? 'python' : 'python3');
const child = spawn(python, ['scrapling-service/server.py'], { stdio: 'inherit', env: process.env });
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));

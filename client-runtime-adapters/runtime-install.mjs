// The repaired Bun lock is retained. Bun is used for dependency installation;
// the application itself starts with Node, including on Windows.
import {spawnSync} from 'node:child_process';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),command=process.platform==='win32'?'npx.cmd':'npx';
const result=spawnSync(command,['--yes','--package','bun@1.3.4','bun','install','--frozen-lockfile'],{cwd:root,stdio:'inherit',shell:process.platform==='win32'});
if(result.error)console.error('Dependency installation failed. Install Bun 1.3.4 and run bun install --frozen-lockfile.');
process.exitCode=result.status??1;

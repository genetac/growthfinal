// The platform shares the canonical battery. Do not maintain a second list
// that can silently omit a newly added engine or nested regression contract.
import {spawnSync} from 'node:child_process';
const result=spawnSync(process.execPath,['tests/run-all-tests.cjs',...process.argv.slice(2)],{stdio:'inherit',cwd:new URL('..',import.meta.url)});process.exit(result.status??1);

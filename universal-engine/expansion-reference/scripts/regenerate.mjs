import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cwd=fileURLToPath(new URL('..',import.meta.url));
execFileSync(process.env.GF_PYTHON??'python3',['scripts/generate-plan-data.py'],{cwd,stdio:'inherit'});
execFileSync(process.execPath,['scripts/export-blueprints.mjs'],{cwd,stdio:'inherit'});
execFileSync(process.execPath,['scripts/export-workflows.mjs'],{cwd,stdio:'inherit'});

execFileSync(process.execPath,['scripts/export-scope-matrix.mjs'],{cwd,stdio:'inherit'});

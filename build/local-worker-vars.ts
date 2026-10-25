import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Vite's Node process and the local workerd isolate have separate environments.
// Forward only declared application variables, never the whole host environment.
export function localWorkerVars(environment: Record<string, string | undefined>, projectRoot = process.cwd()): Record<string, string> {
  if (environment.GROWTH_OS_LOCAL !== 'true') return {};
  const declared = readFileSync(resolve(projectRoot, '.env.example'), 'utf8').split(/\r?\n/).flatMap(line => {
    const name = /^([A-Z][A-Z0-9_]*)=/.exec(line.trim())?.[1];
    return name && !name.startsWith('VITE_') ? [name] : [];
  });
  return Object.fromEntries([...new Set(['GROWTH_OS_LOCAL', ...declared])].flatMap(name => typeof environment[name] === 'string' ? [[name, environment[name]!]] : []));
}

import { lstatSync, readFileSync, existsSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { ErasureLedger } from './erasure-ledger.mjs';
import { ModuleWorkspace } from './module-workspace.mjs';
import { SecureRuntime } from './secure-runtime.mjs';
import { loadCodec } from './operator-config.mjs';
import { validateProtectedStorage } from './storage-maintenance.mjs';
import { identifier } from './validation.mjs';
export function createHostRuntime({ databasePath, keyfile, credentialsDirectory, tenant, installationId, erasureLedgerPath = null }) {
    identifier(tenant);
    identifier(installationId);
    for (const path of [
        databasePath,
        keyfile,
        credentialsDirectory
    ])if (!isAbsolute(path)) throw new Error('absolute server-private paths required');
    if (!existsSync(databasePath)) throw new Error('existing installation database required');
    const w = new ModuleWorkspace(databasePath, {
        codec: loadCodec(keyfile)
    });
    try {
        w.installation(tenant, installationId);
        validateProtectedStorage(w);
    } catch (e) {
        w.close();
        throw e;
    }
    let ledger = null, runtime;
    try {
        if (erasureLedgerPath) ledger = new ErasureLedger(w, erasureLedgerPath);
        runtime = new SecureRuntime({
            workspace: w,
            ledger
        });
    } catch (e) {
        ledger?.close();
        w.close();
        throw e;
    }
    return Object.freeze({
        runtime,
        credentialForActor: ({ actor, tenant: requestedTenant, installationId: requestedSite })=>{
            identifier(actor);
            if (requestedTenant !== tenant || requestedSite !== installationId) throw new Error('host credential scope mismatch');
            const path = join(credentialsDirectory, actor + '.json'), stat = lstatSync(path);
            if (!stat.isFile() || stat.isSymbolicLink() || process.platform !== 'win32' && stat.mode & 0o077) throw new Error('private actor credential file required');
            const c = JSON.parse(readFileSync(path, 'utf8'));
            const principal = runtime.access.authenticate(c.token);
            if (principal.actor !== actor || principal.tenant !== tenant || principal.installationId !== installationId) throw new Error('host credential scope mismatch');
            return c.token;
        },
        monitorTick: ()=>{
            runtime.reconcile();
            return runtime.targets.monitors.runDue({
                limit: 100
            });
        },
        close: ()=>{
            ledger?.close();
            w.close();
        }
    });
}

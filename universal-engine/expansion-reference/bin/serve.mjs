#!/usr/bin/env node
import {existsSync,chmodSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {ModuleWorkspace} from '../src/module-workspace.mjs';
import {loadCodec} from '../src/operator-config.mjs';
import {ErasureLedger} from '../src/erasure-ledger.mjs';
import {SecureRuntime} from '../src/secure-runtime.mjs';
import {createHttpService} from '../src/http-service.mjs';
import {validateProtectedStorage} from '../src/storage-maintenance.mjs';
const path=process.env.GF_DB_PATH,keyfile=process.env.GF_KEYFILE,ledgerPath=process.env.GF_ERASURE_LEDGER,host=process.env.GF_BIND_HOST??'127.0.0.1',port=Number(process.env.GF_PORT??4178);
if(!ledgerPath||!isAbsolute(ledgerPath)||!path||!keyfile||!isAbsolute(path)||!isAbsolute(keyfile)||!existsSync(path)||!Number.isSafeInteger(port)||port<1||port>65535)throw new Error('Existing absolute GF_DB_PATH, GF_KEYFILE, GF_ERASURE_LEDGER and valid GF_PORT are required');
if(!['127.0.0.1','::1'].includes(host)&&process.env.GF_PRIVATE_PROXY!=='configured')throw new Error('non-loopback binding requires explicit GF_PRIVATE_PROXY=configured and private-network review');
process.umask(0o077);const w=new ModuleWorkspace(path,{codec:loadCodec(keyfile)});chmodSync(path,0o600);validateProtectedStorage(w);const ledger=new ErasureLedger(w,ledgerPath),runtime=new SecureRuntime({workspace:w,ledger});let monitoringHealthy=true,closing=false;
const server=createHttpService({runtime,healthy:()=>monitoringHealthy,log:event=>process.stderr.write(JSON.stringify(event)+'\n')});
const tick=()=>{if(closing||!monitoringHealthy)return;try{runtime.reconcile();runtime.targets.monitors.runDue({limit:100});}catch{monitoringHealthy=false;process.stderr.write(JSON.stringify({event:'monitor.worker_failed',action:'stop traffic and inspect storage'})+'\n');}};
const timer=setInterval(tick,5000);timer.unref();tick();server.listen(port,host,()=>process.stdout.write(`Growthfinal candidate service listening on ${host}:${port}\n`));
function stop(){if(closing)return;closing=true;clearInterval(timer);server.close(()=>{ledger.close();w.close();process.exitCode=0;});server.closeIdleConnections();setTimeout(()=>{server.closeAllConnections();},11000).unref();}
process.on('SIGINT',stop);process.on('SIGTERM',stop);server.on('error',()=>{clearInterval(timer);ledger.close();w.close();process.stderr.write('Service failed to bind.\n');process.exitCode=1;});

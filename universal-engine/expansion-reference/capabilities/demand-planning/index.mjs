import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="demand-planning";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

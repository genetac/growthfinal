import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="spend-control";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

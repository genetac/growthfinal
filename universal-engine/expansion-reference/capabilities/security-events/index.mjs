import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="security-events";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

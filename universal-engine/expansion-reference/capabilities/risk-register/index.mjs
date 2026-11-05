import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="risk-register";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

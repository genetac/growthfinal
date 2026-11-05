import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="policy-register";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

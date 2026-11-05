import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="sustainability-records";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

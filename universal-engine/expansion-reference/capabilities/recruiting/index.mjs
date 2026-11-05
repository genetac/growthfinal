import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="recruiting";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

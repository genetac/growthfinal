import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="continuity";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

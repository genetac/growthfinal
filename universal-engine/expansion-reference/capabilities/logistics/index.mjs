import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="logistics";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

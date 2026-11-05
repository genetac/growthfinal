import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="dispute-casework";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

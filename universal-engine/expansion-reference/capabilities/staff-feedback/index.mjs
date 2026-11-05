import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="staff-feedback";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="goals-feedback";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

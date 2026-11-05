import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="process-insights";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

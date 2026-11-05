import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="cash-flow";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

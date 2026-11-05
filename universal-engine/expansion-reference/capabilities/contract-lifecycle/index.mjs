import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="contract-lifecycle";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

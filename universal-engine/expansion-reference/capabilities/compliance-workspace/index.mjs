import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="compliance-workspace";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="supplier-management";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

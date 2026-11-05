import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="order-operations";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

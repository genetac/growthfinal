import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="trade-watch";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

import {bindManualCapability} from '../../src/capability-port.mjs';
export const capabilityId="delivery-quality";
export const bind=(bridge)=>bindManualCapability(bridge,capabilityId);

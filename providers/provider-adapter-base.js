/* RC34 provider adapter base: optional, read-only, boundary-stamped. */
(() => {'use strict'; const stamp=(provider,data,boundary,requestCost=0)=>({provider,fetchedAt:Date.now(),requestCost,truthClass:'OBSERVED',boundary,data}); globalThis.ScoutProviderAdapterBaseV3400=Object.freeze({stamp});})();

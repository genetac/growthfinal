export const publicWebErrors:Record<string,string>={
  COLLECTOR_NOT_CONFIGURED:'Start the complete app with npm.cmd run local:start. It starts the website collector as well as the UI.',
  COLLECTOR_UNREACHABLE:'The website collector is not reachable. Restart npm.cmd run local:start and use its printed app address. For a hosted app, check the configured collector service.',
  COLLECTOR_AUTH:'The app and collector credentials do not match. Restart the local launcher so both receive the same temporary credential, or correct the hosted collector configuration.',
  COLLECTOR_VERSION:'The collector does not support website scans. Stop the old process and restart the collector from this checkout.',
  COLLECTOR_BUSY:'The collector is busy. Retry shortly.',
  PUBLIC_TARGET_REFUSED:'This address does not resolve exclusively to a permitted public website. Use a public domain or inspect a source ZIP.',
  PAGE_TOO_LARGE:'The website response exceeds the collection limit. Use a source ZIP for bounded inspection.',
  WEBSITE_TIMEOUT:'The website did not respond before the deadline. Retry or inspect a source ZIP.',
  WEBSITE_DNS:'The website hostname could not be resolved. Check the address and this computer’s DNS connection.',
  WEBSITE_TLS:'The website TLS certificate could not be verified. Check the site’s HTTPS configuration.',
  WEBSITE_UNAVAILABLE:'The website connection could not be completed. Check the address and network, or inspect a source ZIP.',
};
export class PublicWebError extends Error {
  code:string;
  constructor(code:string){super(publicWebErrors[code]||publicWebErrors.WEBSITE_UNAVAILABLE);this.name='PublicWebError';this.code=code in publicWebErrors?code:'WEBSITE_UNAVAILABLE';}
}

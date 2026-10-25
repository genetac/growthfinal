export type BusinessLinkKind = 'website-candidate' | 'ordering-platform' | 'reservation-platform' | 'social-profile' | 'directory-listing' | 'maps-listing';
export type BusinessLink = { url: string; kind: BusinessLinkKind; verification: 'observed-unverified' | 'suggested-unverified' };

const matchesDomain = (host: string, domain: string) => host === domain || host.endsWith('.' + domain);
const domains = (host: string, values: string[]) => values.some(domain => matchesDomain(host, domain));

/** Classifies the destination, never ownership. An observed URL is not a verified official site. */
export function classifyBusinessLink(value: unknown, suggested = false): BusinessLink | null {
  try {
    const url = new URL(typeof value === 'string' ? value.trim() : '');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    let kind: BusinessLinkKind = 'website-candidate';
    if (domains(host, ['wolt.com', 'food.bolt.eu', 'boltfood.com', 'ubereats.com', 'foodora.com', 'foodora.se', 'foodora.fi', 'just-eat.co.uk', 'justeat.com'])) kind = 'ordering-platform';
    else if (domains(host, ['booking.com', 'opentable.com', 'thefork.com', 'tablein.com', 'resdiary.com'])) kind = 'reservation-platform';
    else if (domains(host, ['facebook.com', 'fb.com', 'instagram.com', 'linkedin.com', 'tiktok.com', 'youtube.com', 'youtu.be', 'x.com', 'twitter.com'])) kind = 'social-profile';
    else if (domains(host, ['rekvizitai.lt', 'rekvizitai.vz.lt', 'tripadvisor.com', 'tripadvisor.lt', 'yelp.com'])) kind = 'directory-listing';
    else if (host === 'maps.app.goo.gl' || (host === 'goo.gl' && url.pathname.startsWith('/maps/')) || (/^(?:www\.|maps\.)?google\.(?:com|lt|co\.uk)$/.test(host) && (url.pathname.startsWith('/maps') || url.searchParams.has('cid')))) kind = 'maps-listing';
    return { url: url.href, kind, verification: suggested ? 'suggested-unverified' : 'observed-unverified' };
  } catch { return null; }
}

export function classifiedBusinessLinks(raw: Record<string, unknown>): BusinessLink[] {
  const links: BusinessLink[] = [];
  for (const field of ['website', 'mapsWebsite', 'suggestedWebsite']) {
    const link = classifyBusinessLink(raw[field], field === 'suggestedWebsite');
    if (link && !links.some(existing => existing.url === link.url)) links.push(link);
  }
  for(const value of Array.isArray(raw.socialProfiles)?raw.socialProfiles.slice(0,24):[]){const link=classifyBusinessLink(value);if(link?.kind==='social-profile'&&!links.some(row=>row.url===link.url))links.push(link);}
  return links;
}

/** Third-party ordering, directory and social domains must never become the client's SEO audit target. */
export function researchWebsite(value: unknown): string {
  const link = classifyBusinessLink(value);
  return link?.kind === 'website-candidate' ? link.url : '';
}

export const businessLinkLabels: Record<BusinessLinkKind, string> = {
  'website-candidate': 'Website candidate — ownership unverified',
  'ordering-platform': 'Ordering / delivery',
  'reservation-platform': 'Booking / reservations',
  'social-profile': 'Social profile',
  'directory-listing': 'Business directory / registry',
  'maps-listing': 'Maps listing',
};

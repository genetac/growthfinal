/**
 * Business types the lead finder can search for, as OpenStreetMap tag selectors.
 *
 * Each type names the industry starter (lib/solution-catalog.ts) whose modules fit it, so a found
 * business can be matched to a package. A selector with a null value means "any value of this key".
 * Tags follow the OpenStreetMap wiki (Map features); they are observed facts about a mapped place,
 * not confirmations by the business.
 */
export type LeadSelector = readonly [key: string, value: string | null];
export type LeadType = { id: string; label: string; group: string; industry: string; selectors: readonly LeadSelector[] };

export const leadTypeGroups = ['Food & drink', 'Hospitality', 'Health & beauty', 'Auto', 'Trades & workshops', 'Retail', 'Professional services', 'Fitness & education'] as const;

const t = (id: string, label: string, group: (typeof leadTypeGroups)[number], industry: string, ...selectors: LeadSelector[]): LeadType => ({ id, label, group, industry, selectors });

export const leadTypes: readonly LeadType[] = [
  t('restaurant', 'Restaurants', 'Food & drink', 'restaurant', ['amenity', 'restaurant']),
  t('cafe', 'Cafés', 'Food & drink', 'restaurant', ['amenity', 'cafe']),
  t('bar', 'Bars & pubs', 'Food & drink', 'restaurant', ['amenity', 'bar'], ['amenity', 'pub']),
  t('fast-food', 'Fast food & takeaway', 'Food & drink', 'restaurant', ['amenity', 'fast_food']),
  t('bakery', 'Bakeries & pastry shops', 'Food & drink', 'restaurant', ['shop', 'bakery'], ['shop', 'pastry']),
  t('ice-cream', 'Ice cream', 'Food & drink', 'restaurant', ['amenity', 'ice_cream']),
  t('caterer', 'Caterers', 'Food & drink', 'restaurant', ['craft', 'caterer']),
  t('hotel', 'Hotels, guest houses & hostels', 'Hospitality', 'accommodation', ['tourism', 'hotel'], ['tourism', 'guest_house'], ['tourism', 'hostel'], ['tourism', 'motel']),
  t('apartment', 'Holiday apartments', 'Hospitality', 'accommodation', ['tourism', 'apartment']),
  t('event-venue', 'Event venues', 'Hospitality', 'events', ['amenity', 'events_venue']),
  t('hairdresser', 'Hairdressers & barbers', 'Health & beauty', 'beauty', ['shop', 'hairdresser']),
  t('beauty', 'Beauty salons', 'Health & beauty', 'beauty', ['shop', 'beauty']),
  t('massage', 'Massage', 'Health & beauty', 'beauty', ['shop', 'massage']),
  t('dentist', 'Dentists', 'Health & beauty', 'health', ['amenity', 'dentist'], ['healthcare', 'dentist']),
  t('clinic', 'Clinics & doctors', 'Health & beauty', 'health', ['amenity', 'clinic'], ['amenity', 'doctors']),
  t('pharmacy', 'Pharmacies', 'Health & beauty', 'health', ['amenity', 'pharmacy']),
  t('veterinary', 'Veterinary clinics', 'Health & beauty', 'health', ['amenity', 'veterinary']),
  t('optician', 'Opticians', 'Health & beauty', 'health', ['shop', 'optician']),
  t('car-repair', 'Car repair', 'Auto', 'trades', ['shop', 'car_repair']),
  t('car-wash', 'Car wash', 'Auto', 'trades', ['amenity', 'car_wash']),
  t('tyres', 'Tyre shops', 'Auto', 'trades', ['shop', 'tyres']),
  t('car-dealer', 'Car dealers', 'Auto', 'retail', ['shop', 'car']),
  t('carpenter', 'Carpenters, joiners & cabinet makers', 'Trades & workshops', 'furniture', ['craft', 'carpenter'], ['craft', 'joiner'], ['craft', 'cabinet_maker']),
  t('furniture', 'Furniture & kitchen shops', 'Trades & workshops', 'furniture', ['shop', 'furniture'], ['shop', 'kitchen']),
  t('electrician', 'Electricians', 'Trades & workshops', 'trades', ['craft', 'electrician']),
  t('plumber', 'Plumbers', 'Trades & workshops', 'trades', ['craft', 'plumber']),
  t('builder', 'Builders', 'Trades & workshops', 'trades', ['craft', 'builder']),
  t('photographer', 'Photographers', 'Trades & workshops', 'services', ['craft', 'photographer']),
  t('florist', 'Florists', 'Retail', 'retail', ['shop', 'florist']),
  t('clothes', 'Clothes & shoe shops', 'Retail', 'retail', ['shop', 'clothes'], ['shop', 'shoes']),
  t('hardware', 'Hardware & DIY', 'Retail', 'retail', ['shop', 'hardware'], ['shop', 'doityourself']),
  t('jewelry', 'Jewellers', 'Retail', 'retail', ['shop', 'jewelry']),
  t('pet-shop', 'Pet shops', 'Retail', 'retail', ['shop', 'pet']),
  t('bicycle', 'Bicycle shops', 'Retail', 'retail', ['shop', 'bicycle']),
  t('any-shop', 'Any shop', 'Retail', 'retail', ['shop', null]),
  t('lawyer', 'Lawyers', 'Professional services', 'services', ['office', 'lawyer']),
  t('accountant', 'Accountants & tax advisers', 'Professional services', 'services', ['office', 'accountant'], ['office', 'tax_advisor']),
  t('estate-agent', 'Estate agents', 'Professional services', 'accommodation', ['office', 'estate_agent']),
  t('insurance', 'Insurance offices', 'Professional services', 'services', ['office', 'insurance']),
  t('it-company', 'IT companies', 'Professional services', 'services', ['office', 'it']),
  t('travel-agency', 'Travel agencies', 'Professional services', 'services', ['shop', 'travel_agency'], ['office', 'travel_agent']),
  t('gym', 'Gyms & sports centres', 'Fitness & education', 'fitness', ['leisure', 'fitness_centre'], ['leisure', 'sports_centre']),
  t('driving-school', 'Driving schools', 'Fitness & education', 'education', ['amenity', 'driving_school']),
  t('language-school', 'Language schools', 'Fitness & education', 'education', ['amenity', 'language_school']),
];

export function leadType(id: string): LeadType | undefined {
  return leadTypes.find(type => type.id === id);
}

const KEY = /^[a-z][a-z0-9_:]{0,39}$/;
const VALUE = /^[a-z0-9_][a-z0-9_:.-]{0,59}$/;

/** A custom selector typed by the operator, "key=value" or "key". Only plain tag characters pass, so no Overpass syntax can be injected. */
export function customLeadSelector(raw: unknown): LeadSelector {
  const text = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  const [key, value, extra] = text.split('=');
  if (extra !== undefined || !KEY.test(key || '') || (value !== undefined && !VALUE.test(value))) {
    throw new Error('A custom type must be an OpenStreetMap tag such as craft=upholsterer or shop.');
  }
  return [key, value ?? null];
}

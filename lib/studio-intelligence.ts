/**
 * The studio's built-in planner. It reads one message (English or Lithuanian) and the current selection,
 * and answers with inferred suggestions: modules that fit, a lead search to run, prices, or how a module
 * connects. It never calls a network service and never changes stored data: the page applies a
 * suggestion only when the user presses its button, and a lead search runs only from the search form.
 *
 * An optional AI interpretation (see studio-agent.ts) can add a hint; the planner still validates every
 * id against the catalog, so the AI can neither invent modules nor trigger actions.
 */
import { industryStarters, solutionGroups, solutions, suggestedIndustry } from './solution-catalog';
import { leadType, leadTypes } from './lead-finder-types';
import { welcomeCoveredSolutions, welcomeEstimate, welcomePrice, welcomeProposalOffers, type WelcomeOffer } from './welcome-catalog';
import { atlasSelection } from './atlas-workspace';
import { quoteMoney } from './price-display';
import { foldedWords } from './text-fold';

export const STUDIO_PLANNER = 'growthfinal-studio-planner/1';
export const STUDIO_MESSAGE_MAX = 2000;
export const STUDIO_SUGGESTION_MAX = 8;
/** The reason on a module only the optional AI hint named. */
export const STUDIO_AI_REASON = 'Your connected AI read this from the request';

export type StudioPanel = 'map' | 'solution' | 'leads' | 'calls' | 'work';
export type StudioIntent = 'plan' | 'find-leads' | 'try-calls' | 'explain' | 'price' | 'add' | 'remove' | 'help';

export type StudioContext = {
  /** Modules the user chose (the shared module-map selection). */
  selection: readonly string[];
  /** Industry understood earlier in the conversation, if any. */
  industry?: string | null;
};

/** What the planner (and an optional AI hint) understood. Every id is a catalog id. */
export type StudioUnderstanding = {
  intent: StudioIntent;
  modules: string[];
  industry: string | null;
  leadType: string | null;
  area: string | null;
  country: string | null;
};

export type StudioAiHint = {
  intent?: StudioIntent | null;
  modules?: readonly string[];
  industry?: string | null;
  leadType?: string | null;
  area?: string | null;
};

export type StudioModuleLine = {
  id: string;
  title: string;
  group: string;
  reason: string;
  price: string;
  selected: boolean;
};

export type StudioBundle = { key: string; name: string; price: string; covers: string[]; coverCount: number };

export type StudioCard =
  | { kind: 'modules'; title: string; inferred: true; modules: StudioModuleLine[]; automatic: StudioModuleLine[] }
  | { kind: 'lead-search'; typeId: string; typeLabel: string; area: string; country: string; note: string }
  | {
      kind: 'module'; id: string; title: string; group: string; outcome: string; acceptance: string; price: string; selected: boolean;
      requires: StudioModuleLine[]; recommends: StudioModuleLine[]; neededBy: StudioModuleLine[]; bestFor: string[];
    }
  | {
      kind: 'price'; lines: StudioModuleLine[]; automatic: StudioModuleLine[];
      totals: Array<{ currency: string; cadence: 'one-time' | 'monthly'; amount: number; label: string }>;
      /** No starting price: not in the totals, priced personally. */
      personalQuote: string[];
      /** In the totals with a starting price; the final price follows a consultation. */
      afterConsultation: string[];
      bundles: StudioBundle[]; note: string;
    };

export type StudioAction =
  | { type: 'select'; ids: string[] }
  | { type: 'deselect'; ids: string[] }
  | { type: 'focus'; id: string }
  | { type: 'panel'; panel: StudioPanel }
  | { type: 'lead-search'; typeId: string; area: string; country: string };

export type StudioPlan = {
  planner: typeof STUDIO_PLANNER;
  source: 'planner' | 'planner+ai';
  understood: StudioUnderstanding;
  reply: string;
  cards: StudioCard[];
  actions: StudioAction[];
};

/**
 * Keywords are folded (lower case, no accents) and split into words. A word ending in "*" matches any
 * word that starts with it; other words must match exactly. Where matches overlap, the longest wins.
 */
type Keywords = Record<string, readonly string[]>;

export const MODULE_KEYWORDS: Keywords = {
  'public-research': ['competitor*', 'market research', 'business research', 'konkurent*', 'rinkos tyrim*'],
  'local-seo': ['more customers', 'new customers', 'more clients', 'daugiau klient*', 'nauju klient*', 'seo', 'google maps', 'google business', 'local search', 'search ranking*', 'rank on google', 'found on google', 'paieskos sistem*'],
  'keyword-research': ['keyword*', 'search intent', 'raktazod*', 'raktiniai zodziai'],
  'content-program': ['blog*', 'article*', 'content plan*', 'content program*', 'straipsn*', 'tinklarast*'],
  reputation: ['review*', 'rating*', 'reputation', 'atsiliepim*', 'reiting*', 'reputacij*'],
  advertising: ['ads', 'advert*', 'ad campaign*', 'google ads', 'facebook ads', 'meta ads', 'ppc', 'reklam*'],
  citations: ['directories', 'directory listing*', 'citation*', 'business listing*'],
  website: ['website*', 'web site*', 'webpage*', 'homepage*', 'landing page*', 'svetain*', 'tinklalap*', 'internetin* puslap*'],
  'visual-editor': ['visual editor', 'edit the site', 'edit my site', 'edit our site', 'edit it myself', 'cms', 'owner admin', 'redaguot*', 'redaktori*'],
  multilingual: ['multilingual', 'languages', 'translation*', 'translate*', 'several languages', 'kelios kalbos', 'keliomis kalbomis', 'vertim*', 'daugiakalb*'],
  accessibility: ['accessibility', 'accessible', 'wcag', 'prieinamum*', 'neigaliesiems'],
  'online-intake': ['form', 'forms', 'intake', 'sign up form*', 'signup*', 'application form*', 'enquiry form*', 'inquiry form*', 'anket*', 'forma', 'formos', 'formas', 'uzklaus*'],
  'customer-portal': ['portal*', 'customer account*', 'client account*', 'customer login', 'client login', 'klientu paskyr*', 'portal'],
  crm: ['crm', 'sales pipeline', 'pipeline', 'customer database', 'client database', 'customer list', 'client list', 'klientu baz*', 'klientu valdym*', 'pardavimu proces*'],
  quotes: ['quote', 'quotes', 'quotation*', 'estimate*', 'proposal*', 'pasiulym*', 'samat*', 'kainu pasiulym*'],
  esign: ['e signature*', 'esign*', 'signature*', 'sign contract*', 'signed contract*', 'contract*', 'sutart*', 'el parasas', 'elektronin* parasas'],
  payments: ['payment*', 'checkout', 'pay online', 'card payment*', 'stripe', 'mokejim*', 'apmokejim*', 'atsiskaitym*'],
  invoicing: ['invoice*', 'invoicing', 'billing', 'payment reminder*', 'saskait*', 'saskaitos faktur*'],
  'transactional-email': ['transactional email*', 'order confirmation*', 'confirmation email*', 'notification email*', 'automatic email*', 'patvirtinimo laisk*'],
  'email-marketing': ['newsletter*', 'email campaign*', 'email marketing', 'mailing list*', 'mailchimp', 'naujienlaisk*', 'el pasto kampanij*', 'laisku kampanij*'],
  'sms-marketing': ['sms', 'text message*', 'sms reminder*', 'sms campaign*', 'trump* zinut*'],
  whatsapp: ['whatsapp', 'whats app'],
  'web-chat': ['chatbot*', 'chat bot*', 'live chat', 'website chat', 'web chat', 'chat assistant*', 'chat widget*', 'pokalbiu robot*', 'pokalbiu lang*'],
  'voice-receptionist': ['receptionist*', 'phone call*', 'calls', 'answer the phone', 'answering phone*', 'answer calls', 'voice assistant*', 'voice agent*', 'voice ai', 'missed call*', 'skambuc*', 'skambin*', 'atsiliept* i skambuc*', 'balso asistent*'],
  'back-office-ai': ['back office', 'paperwork', 'admin work', 'office assistant*', 'internal assistant*', 'administracin* darb*'],
  'campaign-ai': ['ai campaign*', 'campaign builder', 'generate campaign*', 'ad copy', 'marketing copy'],
  'human-handoff': ['support inbox', 'helpdesk', 'help desk', 'handoff', 'hand off', 'human support', 'shared inbox', 'pagalbos tarnyb*'],
  'ai-budgets': ['ai budget*', 'usage limit*', 'spending limit*', 'ai cost*', 'ai spend*'],
  'product-catalog': ['catalog*', 'catalogue*', 'product list*', 'price list*', 'katalog*', 'kainorast*', 'prekiu sarasa*'],
  ecommerce: ['online shop*', 'online store*', 'e shop*', 'eshop*', 'ecommerce', 'e commerce', 'webshop*', 'web shop*', 'sell online', 'el parduotuv*', 'elektronin* parduotuv*', 'internetin* parduotuv*', 'e parduotuv*', 'prekyb* internetu'],
  'point-of-sale': ['point of sale', 'pos', 'cash register*', 'till system*', 'kasos aparat*', 'kasos sistem*'],
  inventory: ['inventory', 'stock', 'stock level*', 'warehouse*', 'purchasing', 'atsarg*', 'sandel*'],
  'restaurant-menu': ['menu*', 'meniu', 'dietary', 'allergen*', 'alergen*', 'valgiarast*'],
  'pickup-delivery': ['delivery', 'deliveries', 'pickup', 'pick up', 'takeaway', 'take away', 'takeout', 'order online', 'online order*', 'food order*', 'pristatym*', 'issinesim*', 'uzsakym* internetu'],
  'table-reservations': ['table booking*', 'table reservation*', 'book a table', 'reserve a table', 'staliuk*'],
  appointments: ['appointment*', 'calendar booking*', 'online calendar', 'vizit*', 'konsultacij*', 'laiko rezervac*'],
  classes: ['class', 'classes', 'course', 'courses', 'personal training', 'group training', 'workout*', 'treniruot*', 'uzsiemim*', 'kursai', 'kursus', 'kursu'],
  'field-service': ['field service*', 'field job*', 'dispatch*', 'on site job*', 'technician*', 'service call*', 'isvazim*', 'meistr* iskvietim*'],
  'furniture-workshop': ['furniture', 'cabinet*', 'cabinetmaker*', 'carpent*', 'joiner*', 'joinery', 'wardrobe*', 'kitchen cabinet*', 'fitted kitchen*', 'cut list*', 'cutting list*', 'cutting plan*', 'sheet plan*', 'nesting', 'cnc', 'chipboard', 'mdf', 'baldai', 'bald*', 'spint*', 'virtuves bald*', 'pjovim*', 'pjaustym*', 'plokst*', 'stalius', 'staliai', 'stalyst*'],
  memberships: ['membership*', 'members', 'member management', 'subscription*', 'recurring billing', 'naryst*', 'nariai', 'nariu', 'abonement*'],
  'check-in': ['check in', 'checkin', 'front desk', 'reception desk', 'registratur*'],
  'door-access': ['door*', 'access control', 'turnstile*', 'gate access', 'durys', 'duru', 'iejimo kontrol*'],
  'member-mobile': ['mobile app*', 'ios app*', 'android app*', 'phone app*', 'mobili* programel*', 'programel*'],
  loyalty: ['loyalty', 'reward*', 'referral*', 'loyalty points', 'lojalum*', 'rekomendacij*'],
  'staff-planning': ['staff schedul*', 'shift*', 'rota*', 'timesheet*', 'time tracking', 'darbo grafik*', 'grafik*', 'pamain*'],
  'staff-onboarding': ['onboarding', 'hr', 'hiring', 'new staff', 'new employee*', 'personalo', 'idarbinim*'],
  payroll: ['payroll', 'salar*', 'wage*', 'atlyginim*', 'algos', 'algu'],
  accounting: ['accounting', 'bookkeeping', 'accountant*', 'xero', 'quickbooks', 'buhalter*', 'apskait*'],
  expenses: ['expense*', 'receipts', 'purchase approval*', 'islaid*', 'pirkimu tvirtinim*'],
  migration: ['migrat*', 'move from', 'switch from', 'import our data', 'perkelt*', 'perkelim*'],
  'workflow-automation': ['automat*', 'workflow*', 'zapier', 'make com', 'integromat', 'automatiz*'],
  analytics: ['analytics', 'report*', 'dashboard*', 'attribution', 'statistik*', 'ataskait*', 'analitik*'],
  'customer-retention': ['retention', 'win back', 'repeat customer*', 'returning customer*', 'segment*', 'churn', 'grizt* klient*', 'pastovi* klient*'],
  'data-sync': ['data sync*', 'sync*', 'business intelligence', 'bi', 'duomenu sinchroniz*'],
  hosting: ['hosting', 'domain*', 'deploy*', 'talpin*', 'domen*', 'serveri*'],
  backups: ['backup*', 'back up', 'restore', 'recovery', 'atsargin* kopij*'],
  'access-security': ['security', 'permission*', '2fa', 'two factor', 'passwords', 'saugum*', 'teisiu valdym*'],
  'payment-security': ['pci', 'fraud', 'reconciliation', 'payment security', 'chargeback*'],
  consent: ['gdpr', 'consent', 'cookie*', 'privacy', 'bdar', 'sutikim*', 'slapuk*', 'privatum*'],
  monitoring: ['monitoring', 'uptime', 'maintenance', 'site speed', 'performance', 'prieziur*', 'stebesen*'],
  training: ['staff training', 'train the staff', 'train our staff', 'rollout', 'darbuotoju mokym*', 'mokym*'],
  'engineering-support': ['developer*', 'engineering support', 'support contract', 'custom development', 'programuotoj*', 'kurej*'],
};

/** "Booking" means a table, a class, an enquiry or an appointment depending on the business. */
const BOOKING_WORDS = ['booking*', 'book online', 'online booking*', 'bookable', 'reservation*', 'reserve*', 'registracij*', 'uzsiregistr*', 'registruot*', 'rezervac*', 'rezervuot*'];
function bookingModule(industry: string | null) {
  if (industry === 'restaurant') return 'table-reservations';
  if (industry === 'fitness' || industry === 'education') return 'classes';
  if (industry === 'accommodation' || industry === 'events') return 'online-intake';
  return 'appointments';
}

export const LEAD_TYPE_KEYWORDS: Keywords = {
  restaurant: ['restaurant*', 'restoran*'],
  cafe: ['cafe', 'cafes', 'coffee shop*', 'coffeeshop*', 'kavin*'],
  bar: ['bar', 'bars', 'pub', 'pubs', 'baras', 'barai', 'baru', 'aludar*'],
  'fast-food': ['fast food', 'kebab*', 'pizzeri*', 'greito maist*', 'greitojo maist*'],
  bakery: ['bakery', 'bakeries', 'pastry shop*', 'kepykl*', 'konditer*'],
  'ice-cream': ['ice cream*', 'gelato', 'ledain*'],
  caterer: ['caterer*', 'catering', 'kejering*'],
  hotel: ['hotel*', 'guest house*', 'guesthouse*', 'hostel*', 'motel*', 'viesbut*', 'sveciu nam*'],
  apartment: ['holiday apartment*', 'vacation rental*', 'apartament*'],
  'event-venue': ['event venue*', 'wedding venue*', 'event hall*', 'renginiu viet*', 'renginiu sal*', 'pobuviu sal*'],
  hairdresser: ['hairdresser*', 'hair salon*', 'barber*', 'kirpykl*', 'kirpej*'],
  beauty: ['beauty salon*', 'beauty studio*', 'nail salon*', 'cosmetolog*', 'grozio salon*', 'grozio studij*', 'kosmetolog*', 'manikiur*'],
  massage: ['massage*', 'masaz*'],
  dentist: ['dentist*', 'dental clinic*', 'dental', 'odontolog*', 'stomatolog*', 'dantu klinik*'],
  clinic: ['clinic*', 'doctor*', 'medical centre*', 'medical center*', 'klinik*', 'gydytoj*', 'poliklinik*'],
  pharmacy: ['pharmac*', 'chemist*', 'vaistin*'],
  veterinary: ['vet', 'vets', 'veterinar*'],
  optician: ['optician*', 'optics', 'optik*'],
  'car-repair': ['car repair*', 'garage*', 'mechanic*', 'auto repair*', 'autoservis*', 'auto servis*', 'automobiliu remont*'],
  'car-wash': ['car wash*', 'plovykl*'],
  tyres: ['tyre*', 'tire shop*', 'padang*'],
  'car-dealer': ['car dealer*', 'dealership*', 'automobiliu pardav*', 'autosalon*'],
  carpenter: ['carpenter*', 'joiner*', 'joinery', 'cabinet maker*', 'cabinetmaker*', 'furniture maker*', 'furniture workshop*', 'woodwork*', 'stalius', 'staliai', 'stalyst*', 'baldu gamyb*', 'baldu gamintoj*', 'baldu dirbtuv*', 'dirbtuv*'],
  furniture: ['furniture shop*', 'furniture store*', 'kitchen shop*', 'kitchen showroom*', 'baldu parduotuv*', 'baldu salon*'],
  electrician: ['electrician*', 'elektrik*'],
  plumber: ['plumber*', 'santechnik*'],
  builder: ['builder*', 'construction compan*', 'construction firm*', 'statybos imon*', 'statybinink*', 'statybu imon*'],
  photographer: ['photographer*', 'photo studio*', 'fotograf*'],
  florist: ['florist*', 'flower shop*', 'geliu parduotuv*', 'gelin*', 'floristik*'],
  clothes: ['clothes shop*', 'clothing store*', 'clothing shop*', 'shoe shop*', 'boutique*', 'drabuziu parduotuv*', 'avalyn*'],
  hardware: ['hardware store*', 'hardware shop*', 'diy store*', 'statybiniu prekiu', 'ukio prek*'],
  jewelry: ['jeweller*', 'jeweler*', 'jewellery shop*', 'jewelry store*', 'juvelyr*'],
  'pet-shop': ['pet shop*', 'pet store*', 'gyvunu prek*', 'zoo parduotuv*'],
  bicycle: ['bicycle*', 'bike shop*', 'cycle shop*', 'dvirac*'],
  'any-shop': ['shops', 'stores', 'retailer*', 'parduotuv*'],
  lawyer: ['lawyer*', 'law firm*', 'solicitor*', 'attorney*', 'advokat*', 'teisinink*'],
  accountant: ['accountants', 'accounting firm*', 'tax adviser*', 'tax advisor*', 'buhalterines apskaitos imon*', 'buhalteriu'],
  'estate-agent': ['estate agent*', 'real estate agenc*', 'realtor*', 'nekilnojamo turto agentur*', 'nt agentur*'],
  insurance: ['insurance office*', 'insurance agent*', 'insurance compan*', 'draudimo agentur*', 'draudimo imon*'],
  'it-company': ['it compan*', 'software compan*', 'software house*', 'it imon*', 'programavimo imon*'],
  'travel-agency': ['travel agenc*', 'tour operator*', 'kelioniu agentur*', 'turizmo agentur*'],
  gym: ['gym', 'gyms', 'fitness club*', 'fitness centre*', 'fitness center*', 'sports club*', 'sporto klub*', 'sporto sal*', 'treniruokl*'],
  'driving-school': ['driving school*', 'vairavimo mokykl*'],
  'language-school': ['language school*', 'kalbu mokykl*', 'kalbu kurs*'],
};

const FIND_WORDS = ['find', 'search', 'look for', 'looking for', 'list all', 'list of', 'show me all', 'leads', 'prospects', 'potential clients', 'potential customers', 'surask*', 'rask', 'raskite', 'ieskok*', 'ieskoti', 'paieska', 'potencial* klient*'];
const OWNERSHIP_WORDS = ['i run', 'i have', 'i own', 'i make', 'i am', 'we run', 'we have', 'we own', 'we make', 'we are', 'my', 'our', 'mano', 'musu', 'turiu', 'turime', 'valdau', 'valdome', 'gaminu', 'gaminame', 'esu', 'esame'];
const PRICE_WORDS = ['price*', 'cost*', 'how much', 'budget*', 'pricing', 'kain*', 'kainuo*', 'biudzet*', 'kiek kainuoja'];
const EXPLAIN_WORDS = ['what is', 'what does', 'what are', 'how does', 'how do', 'explain', 'tell me about', 'connect* to', 'connect* with', 'work* with', 'depend*', 'needed for', 'kas yra', 'kaip veikia', 'paaiskink*', 'papasakok*', 'su kuo', 'kam reikia', 'kuo susij*'];
/** Asking for suggestions: only then does a business type remembered from earlier turn a message into a plan. */
const SUGGEST_WORDS = ['need', 'needs', 'suggest*', 'recommend*', 'what should', 'not sure', 'help me choose', 'what else', 'ideas', 'reikia', 'reiktu', 'pasiulyk*', 'patark*', 'rekomenduok*', 'ka siulai', 'ka siulytum*'];
/** Asking to try the voice side now opens the voice desk (the Calls panel), not a module suggestion. */
const TRY_WORDS = ['test', 'tests', 'testing', 'try', 'trying', 'try out', 'demo', 'isbandyt*', 'isbandyk*', 'isbandys*', 'pabandyt*', 'pabandyk*', 'testuot*', 'istestuot*', 'istestuok*'];
const ADD_WORDS = ['add', 'please include', 'pridek*', 'pridet*', 'itrauk*'];
const REMOVE_WORDS = ['remove', 'drop', 'delete', 'exclude', 'unselect', 'deselect', 'pasalink*', 'isimk*', 'istrink*', 'nebereikia'];

/** Lithuanian towns in the forms people write them (nominative, genitive, locative) → map name. */
const LT_TOWNS: Record<string, string> = Object.fromEntries(([
  ['Vilnius', 'vilnius vilniaus vilniuje'], ['Kaunas', 'kaunas kauno kaune'], ['Klaipėda', 'klaipeda klaipedos klaipedoje'],
  ['Šiauliai', 'siauliai siauliu siauliuose'], ['Panevėžys', 'panevezys panevezio panevezyje'], ['Alytus', 'alytus alytaus alytuje'],
  ['Marijampolė', 'marijampole marijampoles marijampoleje'], ['Mažeikiai', 'mazeikiai mazeikiu mazeikiuose'], ['Jonava', 'jonava jonavos jonavoje'],
  ['Utena', 'utena utenos utenoje'], ['Kėdainiai', 'kedainiai kedainiu kedainiuose'], ['Telšiai', 'telsiai telsiu telsiuose'],
  ['Tauragė', 'taurage taurages taurageje'], ['Ukmergė', 'ukmerge ukmerges ukmergeje'], ['Visaginas', 'visaginas visagino visagine'],
  ['Palanga', 'palanga palangos palangoje'], ['Druskininkai', 'druskininkai druskininku druskininkuose'], ['Trakai', 'trakai traku trakuose'],
  ['Neringa', 'neringa neringos neringoje'], ['Birštonas', 'birstonas birstono birstone'], ['Plungė', 'plunge plunges plungeje'],
  ['Kretinga', 'kretinga kretingos kretingoje'], ['Šilutė', 'silute silutes siluteje'], ['Radviliškis', 'radviliskis radviliskio radviliskyje'],
  ['Gargždai', 'gargzdai gargzdu gargzduose'], ['Elektrėnai', 'elektrenai elektrenu elektrenuose'], ['Anykščiai', 'anyksciai anyksciu anyksciuose'],
  ['Rokiškis', 'rokiskis rokiskio rokiskyje'], ['Biržai', 'birzai birzu birzuose'], ['Zarasai', 'zarasai zarasu zarasuose'],
] as const).flatMap(([name, forms]) => forms.split(' ').map(form => [form, name])));

const AREA_NAME = /^[\p{L}\p{M}\p{N} .'()/-]{2,100}$/u;
const ENGLISH_AREA = /\b(?:in|near|around|at)\s+((?:[A-ZĄČĘĖĮŠŲŪŽ][\p{L}'’-]+)(?:\s+[A-ZĄČĘĖĮŠŲŪŽ][\p{L}'’-]+)?)/u;
const NOT_PLACES = new Set(['english', 'lithuanian', 'google', 'facebook', 'instagram', 'english.', 'the', 'my', 'our', 'i', 'it', 'one', 'a']);

type Match = { key: string; start: number; length: number; phrase: string };

function matches(words: readonly string[], table: Keywords): Match[] {
  const found: Match[] = [];
  for (const [key, keywords] of Object.entries(table)) {
    for (const keyword of keywords) {
      const parts = keyword.split(' ');
      for (let start = 0; start + parts.length <= words.length; start += 1) {
        if (parts.every((part, offset) => part.endsWith('*') ? words[start + offset].startsWith(part.slice(0, -1)) : words[start + offset] === part)) {
          found.push({ key, start, length: parts.length, phrase: words.slice(start, start + parts.length).join(' ') });
        }
      }
    }
  }
  found.sort((a, b) => b.length - a.length || a.start - b.start);
  const taken = new Set<number>();
  const kept: Match[] = [];
  for (const match of found) {
    const positions = Array.from({ length: match.length }, (_, index) => match.start + index);
    if (positions.some(position => taken.has(position))) continue;
    positions.forEach(position => taken.add(position));
    kept.push(match);
  }
  return kept.sort((a, b) => a.start - b.start);
}

const has = (words: readonly string[], list: readonly string[]) => matches(words, { cue: list }).length > 0;
/** Position of the first cue word, or -1. */
const firstAt = (words: readonly string[], list: readonly string[]) => matches(words, { cue: list })[0]?.start ?? -1;
const unique = <T,>(values: readonly T[]) => [...new Set(values)];

const solutionById = new Map(solutions.map(solution => [solution.id, solution]));
const offerByKey = new Map(welcomeProposalOffers.map(offer => [offer.key, offer]));
const groupLabel = (group: string) => solutionGroups.find(row => row[0] === group)?.[1] ?? group;
export const knownModule = (id: unknown): id is string => typeof id === 'string' && solutionById.has(id);
const knownIndustry = (id: unknown): id is string => typeof id === 'string' && industryStarters.some(row => row.id === id);
const industryLabel = (id: string | null) => industryStarters.find(row => row.id === id)?.label ?? '';

export function modulePrice(id: string) {
  const offer = offerByKey.get(id);
  if (!offer) return 'Personal quote';
  if (offer.availability === 'consultation') return `${welcomePrice(offer)} · after a consultation`;
  return welcomePrice(offer);
}

function line(id: string, reason: string, selection: readonly string[]): StudioModuleLine {
  const solution = solutionById.get(id)!;
  return { id, title: solution.title, group: groupLabel(solution.group), reason, price: modulePrice(id), selected: selection.includes(id) };
}

/** The place after "in"/"near" in English, or a Lithuanian town in any common form. */
export function studioArea(message: string): { area: string; country: string } | null {
  for (const word of foldedWords(message)) {
    const town = LT_TOWNS[word];
    if (town) return { area: town, country: 'LT' };
  }
  const english = ENGLISH_AREA.exec(message);
  if (english) {
    const area = english[1].replace(/[’']s$/u, '').trim();
    const folded = foldedWords(area);
    if (folded.length && !NOT_PLACES.has(folded[0]) && AREA_NAME.test(area)) {
      const town = LT_TOWNS[folded.join(' ')];
      return town ? { area: town, country: 'LT' } : { area, country: '' };
    }
  }
  return null;
}

function industryFrom(message: string, words: readonly string[], leadTypeId: string | null, fallback: string | null) {
  const fromCatalog = suggestedIndustry(message);
  if (fromCatalog && fromCatalog !== 'general' && fromCatalog !== 'services') return fromCatalog;
  const fromType = leadTypeId ? leadType(leadTypeId)?.industry : null;
  if (fromType && knownIndustry(fromType) && fromType !== 'general') return fromType;
  if (has(words, ['furniture', 'bald*', 'stalius', 'staliai', 'stalyst*', 'cabinet*', 'carpent*', 'joiner*'])) return 'furniture';
  return knownIndustry(fallback) ? fallback : (fromCatalog === 'services' ? 'services' : null);
}

/** Bundles that cover at least two chosen areas, best coverage first. */
export function studioBundles(ids: readonly string[]): StudioBundle[] {
  const chosen = new Set(ids);
  return welcomeProposalOffers
    .filter(offer => offer.bundle && offer.enabled && offer.amount !== null)
    .map(offer => {
      const covers = welcomeCoveredSolutions(offer).filter(id => chosen.has(id));
      return { key: offer.key, name: offer.name, price: welcomePrice(offer), covers, coverCount: covers.length };
    })
    .filter(bundle => bundle.coverCount >= 2)
    .sort((a, b) => b.coverCount - a.coverCount || a.name.localeCompare(b.name))
    .slice(0, 3);
}

/** Prices for a selection: each area on its own, totals by cadence, and bundles that cover several areas. */
export function studioPriceCard(explicit: readonly string[], mentioned: readonly string[] = []): Extract<StudioCard, { kind: 'price' }> {
  const chosen = unique([...explicit, ...mentioned].filter(knownModule));
  const selection = atlasSelection(chosen);
  const lines = chosen.map(id => line(id, explicit.includes(id) ? 'In your solution' : 'You asked about it', explicit));
  const automatic = selection.auto.filter(knownModule).map(id => line(id, 'Added automatically: another choice needs it', explicit));
  const offers = [...chosen, ...selection.auto].map(id => offerByKey.get(id)).filter((offer): offer is WelcomeOffer => Boolean(offer));
  const personalQuote = offers.filter(offer => offer.amount === null).map(offer => offer.name);
  const afterConsultation = offers.filter(offer => offer.amount !== null && offer.availability === 'consultation').map(offer => offer.name);
  const totals = welcomeEstimate(offers.filter(offer => offer.amount !== null)).map(row => ({
    currency: row.currency, cadence: row.cadence as 'one-time' | 'monthly', amount: row.amount,
    label: `${quoteMoney(row.amount, row.currency)}${row.cadence === 'monthly' ? ' / month' : ' one-time'}`,
  }));
  return {
    kind: 'price', lines, automatic, totals, personalQuote, afterConsultation, bundles: studioBundles([...chosen, ...selection.auto]),
    note: 'Starting prices are proposals for a professional scope review, not a binding offer. Nothing is charged here.',
  };
}

function moduleCard(id: string, selection: readonly string[]): Extract<StudioCard, { kind: 'module' }> {
  const solution = solutionById.get(id)!;
  return {
    kind: 'module', id, title: solution.title, group: groupLabel(solution.group), outcome: solution.outcome, acceptance: solution.acceptance,
    price: modulePrice(id), selected: selection.includes(id),
    requires: solution.requires.filter(knownModule).map(other => line(other, 'Added automatically with it', selection)),
    recommends: solution.recommends.filter(knownModule).map(other => line(other, 'Often chosen with it', selection)),
    neededBy: solutions.filter(other => other.requires.includes(id)).map(other => line(other.id, 'Needs this module', selection)),
    bestFor: solution.bestFor.map(industry => industry === 'all' ? 'Any kind of business' : industryLabel(industry) || industry),
  };
}

function cleanHint(hint: StudioAiHint | undefined) {
  if (!hint) return null;
  const intents: StudioIntent[] = ['plan', 'find-leads', 'explain', 'price', 'add', 'remove', 'help'];
  const area = typeof hint.area === 'string' && AREA_NAME.test(hint.area.trim()) ? hint.area.trim() : null;
  return {
    intent: intents.includes(hint.intent as StudioIntent) ? hint.intent as StudioIntent : null,
    modules: unique((hint.modules ?? []).filter(knownModule)).slice(0, STUDIO_SUGGESTION_MAX),
    industry: knownIndustry(hint.industry) ? hint.industry : null,
    leadType: typeof hint.leadType === 'string' && leadType(hint.leadType) ? hint.leadType : null,
    area,
  };
}

const HELP = 'Tell me about a business ("We run a café in Kaunas and want online orders"), ask me to find businesses ("Find dentists in Vilnius"), ask what a module does ("What does the CRM connect to?"), or ask what your selection costs.';

/** Plan one message. Pure: the same message and context always give the same plan. */
export function planStudioMessage(message: string, context: StudioContext, aiHint?: StudioAiHint): StudioPlan {
  const text = String(message ?? '').slice(0, STUDIO_MESSAGE_MAX);
  const selection = unique(context.selection.filter(knownModule));
  const words = foldedWords(text);
  const hint = cleanHint(aiHint);

  const typeMatches = matches(words, LEAD_TYPE_KEYWORDS);
  const leadTypeId = typeMatches[0]?.key ?? hint?.leadType ?? null;
  // The business type this message names (or the AI read from it), else the one remembered from earlier.
  const messageIndustry = industryFrom(text, words, leadTypeId, hint?.industry ?? null);
  const industry = messageIndustry ?? (knownIndustry(context.industry) ? context.industry : null);

  const moduleMatches = matches(words, { ...MODULE_KEYWORDS, '__booking': BOOKING_WORDS });
  const mentioned = unique(moduleMatches.map(match => match.key === '__booking' ? bookingModule(industry) : match.key));
  const reasons = new Map(moduleMatches.map(match => [match.key === '__booking' ? bookingModule(industry) : match.key, `You mentioned “${match.phrase}”`]));
  for (const id of hint?.modules ?? []) if (!mentioned.includes(id)) { mentioned.push(id); reasons.set(id, STUDIO_AI_REASON); }

  const area = studioArea(text) ?? (hint?.area ? { area: hint.area, country: '' } : null);
  const owner = has(words, OWNERSHIP_WORDS);
  const findAt = firstAt(words, FIND_WORDS);
  const priceCue = has(words, PRICE_WORDS), explainCue = has(words, EXPLAIN_WORDS);
  // A search names the business type after the find verb ("find restaurants"); "I run a restaurant and want to find customers" is a plan.
  const typeAfterFind = findAt >= 0 && typeMatches.some(match => match.start > findAt);
  const bareSearch = findAt < 0 && Boolean(leadTypeId && area) && !owner && !mentioned.length;

  let intent: StudioIntent;
  if (has(words, REMOVE_WORDS) && mentioned.length) intent = 'remove';
  else if (has(words, ADD_WORDS) && mentioned.length && findAt < 0 && !priceCue && !explainCue) intent = 'add';
  else if (leadTypeId && (typeAfterFind || bareSearch)) intent = 'find-leads';
  else if (mentioned.includes('voice-receptionist') && has(words, TRY_WORDS) && !priceCue) intent = 'try-calls';
  else if (priceCue) intent = 'price';
  else if (explainCue && mentioned.length === 1) intent = 'explain';
  else if (mentioned.length || messageIndustry || (industry && has(words, SUGGEST_WORDS))) intent = 'plan';
  else intent = 'help';
  // The AI hint decides only what the words alone could not, and only when its prerequisites hold.
  if (intent === 'help' && hint?.intent) {
    const wanted = hint.intent;
    if (wanted === 'find-leads' && leadTypeId) intent = 'find-leads';
    else if (wanted === 'explain' && mentioned.length === 1) intent = 'explain';
    else if ((wanted === 'add' || wanted === 'remove') && mentioned.length) intent = wanted;
    else if (wanted === 'price') intent = 'price';
  }

  const understood: StudioUnderstanding = { intent, modules: mentioned, industry: industry ?? null, leadType: leadTypeId, area: area?.area ?? null, country: area?.country || null };
  const base: Pick<StudioPlan, 'planner' | 'source' | 'understood'> = { planner: STUDIO_PLANNER, source: hint ? 'planner+ai' : 'planner', understood };

  if (intent === 'find-leads' && leadTypeId) {
    const type = leadType(leadTypeId)!;
    const where = area?.area ?? '';
    return {
      ...base,
      reply: where
        ? `I can search OpenStreetMap for ${type.label.toLowerCase()} in ${where}. That sends one request to the public map service and counts towards the workspace's daily map searches, so it runs only when you press Search in the Leads panel.`
        : `Which town or district should I search for ${type.label.toLowerCase()}? I have opened the Leads panel with the type chosen; add the place and press Search.`,
      cards: [{ kind: 'lead-search', typeId: type.id, typeLabel: type.label, area: where, country: area?.country ?? '', note: 'Map data © OpenStreetMap contributors (ODbL). Website checks run separately, robots.txt first.' }],
      actions: [{ type: 'panel', panel: 'leads' }, { type: 'lead-search', typeId: type.id, area: where, country: area?.country ?? '' }],
    };
  }

  if (intent === 'try-calls') {
    return {
      ...base,
      reply: 'The voice desk is open in the Calls panel. It runs in shadow mode: record, upload or type a call, and it reads the request, name, phone, date, time, party size and order, each with the words it came from. Nothing is said to the caller, sent or booked. Staff mark each field right or wrong; answering callers automatically waits for 95% accuracy over 50 reviewed calls, standing approvals and a legal review. Recordings need a speech-to-text route in AI Router; typed calls work without one.',
      cards: [],
      actions: [{ type: 'panel', panel: 'calls' }],
    };
  }

  if (intent === 'add') {
    const adding = mentioned.filter(id => !selection.includes(id));
    const before = new Set(atlasSelection(selection).all);
    const automatic = atlasSelection([...selection, ...adding]).auto.filter(id => !before.has(id) && !adding.includes(id));
    const names = (ids: readonly string[]) => ids.map(id => solutionById.get(id)!.title).join(', ');
    return {
      ...base,
      reply: adding.length
        ? `Added ${names(adding)} to your solution.${automatic.length ? ` Added automatically because they are needed: ${names(automatic)}.` : ''}`
        : `${names(mentioned)} ${mentioned.length === 1 ? 'is' : 'are'} already in your solution.`,
      cards: [studioPriceCard([...selection, ...adding])],
      actions: [...(adding.length ? [{ type: 'select' as const, ids: adding }] : []), { type: 'focus', id: (adding[0] ?? mentioned[0]) }, { type: 'panel', panel: 'solution' }],
    };
  }

  if (intent === 'remove') {
    const removing = mentioned.filter(id => selection.includes(id));
    const remaining = selection.filter(id => !removing.includes(id));
    const stillNeeded = new Set(atlasSelection(remaining).auto);
    const title = (id: string) => solutionById.get(id)!.title;
    const names = (ids: readonly string[]) => ids.map(title).join(', ');
    // Who still needs a module, directly or through another requirement.
    const needers = (id: string) => remaining.filter(other => other !== id && atlasSelection([other]).all.includes(id)).map(title).join(', ') || 'another choice';
    const gone = removing.filter(id => !stillNeeded.has(id));
    const parts = [
      gone.length ? `Removed ${names(gone)}.` : '',
      ...removing.filter(id => stillNeeded.has(id)).map(id => `${title(id)} is no longer chosen on its own, but stays in the solution because ${needers(id)} needs it.`),
      ...mentioned.filter(id => !removing.includes(id) && stillNeeded.has(id)).map(id => `${title(id)} was added automatically and stays because ${needers(id)} needs it. Remove that first if you do not want it.`),
      ...mentioned.filter(id => !removing.includes(id) && !stillNeeded.has(id)).map(id => `${title(id)} is not in your solution.`),
    ].filter(Boolean);
    return {
      ...base,
      reply: parts.join(' '),
      cards: [studioPriceCard(remaining)],
      actions: [...(removing.length ? [{ type: 'deselect' as const, ids: removing }] : []), { type: 'panel', panel: 'solution' }],
    };
  }

  if (intent === 'price') {
    const card = studioPriceCard(selection, mentioned.filter(id => !selection.includes(id)));
    const nothing = !card.lines.length;
    return {
      ...base,
      reply: nothing
        ? 'Nothing is chosen yet, so there is no price to show. Tell me about the business, or choose areas on the map.'
        : `Here are the starting prices${mentioned.some(id => !selection.includes(id)) ? ', including what you asked about' : ' for your solution'}. Each area can be bought on its own, or together in a package where one covers several of them.`,
      cards: nothing ? [] : [card],
      actions: [{ type: 'panel', panel: nothing ? 'map' : 'solution' }],
    };
  }

  if (intent === 'explain') {
    const id = mentioned[0];
    const card = moduleCard(id, selection);
    const links = [card.requires.length ? `adds ${card.requires.map(row => row.title).join(', ')} automatically` : '', card.neededBy.length ? `is needed by ${card.neededBy.map(row => row.title).join(', ')}` : '', card.recommends.length ? `is often chosen with ${card.recommends.map(row => row.title).join(', ')}` : ''].filter(Boolean);
    return {
      ...base,
      reply: `${card.title}: ${card.outcome}${links.length ? ` It ${links.join('; it ')}.` : ''} I have highlighted it on the map.`,
      cards: [card],
      actions: [{ type: 'focus', id }, { type: 'panel', panel: 'map' }],
    };
  }

  if (intent === 'plan') {
    const starter = industryStarters.find(row => row.id === industry);
    const proposed = unique([...mentioned, ...(starter?.ids ?? [])]).filter(knownModule);
    const fresh = proposed.filter(id => !selection.includes(id)).slice(0, STUDIO_SUGGESTION_MAX);
    const lines = fresh.map(id => line(id, reasons.get(id) ?? `Usual for ${starter?.label.toLowerCase() ?? 'this kind of business'}`, selection));
    const before = new Set(atlasSelection(selection).all);
    const automatic = atlasSelection([...selection, ...fresh]).auto.filter(id => !before.has(id) && !fresh.includes(id)).map(id => line(id, 'Added automatically if you choose these', selection));
    const already = proposed.filter(id => selection.includes(id));
    const title = starter && starter.id !== 'general' ? `Suggested for ${starter.label.toLowerCase()}` : 'Suggested from what you wrote';
    // Only facts from the catalog: which suggestions are priced after a consultation.
    const consultation = fresh.filter(id => offerByKey.get(id)?.availability === 'consultation').map(id => solutionById.get(id)!.title);
    const special = consultation.length ? `${consultation.join(', ')} ${consultation.length === 1 ? 'is' : 'are'} priced after a consultation.` : '';
    return {
      ...base,
      reply: fresh.length
        ? `${title}. These are suggestions, inferred from your message${fresh.some(id => !mentioned.includes(id)) ? ' and the usual set for this kind of business' : ''}; nothing is added until you choose.${already.length ? ` Already in your solution: ${already.map(id => solutionById.get(id)!.title).join(', ')}.` : ''}${special ? ' ' + special : ''}`
        : `Everything I would suggest is already in your solution (${already.map(id => solutionById.get(id)!.title).join(', ')}). Ask me what it costs, or what a module connects to.`,
      cards: fresh.length ? [{ kind: 'modules', title, inferred: true, modules: lines, automatic }] : [],
      actions: [...(fresh[0] ? [{ type: 'focus' as const, id: fresh[0] }] : []), { type: 'panel', panel: 'map' }],
    };
  }

  return { ...base, understood: { ...understood, intent: 'help' }, reply: HELP, cards: [], actions: [] };
}

/** Apply the selection changes of a plan the user accepted. Unknown ids are ignored. */
export function applyStudioSelection(selection: readonly string[], action: StudioAction): string[] {
  const current = unique(selection.filter(knownModule));
  if (action.type === 'select') return unique([...current, ...action.ids.filter(knownModule)]);
  if (action.type === 'deselect') return current.filter(id => !action.ids.includes(id));
  return current;
}

/** Suggested first prompts, shown before the first message. */
export const STUDIO_STARTERS = [
  'We run a restaurant in Vilnius and want online table bookings',
  'Find furniture workshops in Kaunas',
  'What does the CRM connect to?',
  'I make kitchen cabinets and need cut lists and quotes',
  'How much would my selection cost?',
  'We are a dental clinic and miss phone calls',
] as const;

export const studioLeadTypeIds = () => leadTypes.map(type => type.id);

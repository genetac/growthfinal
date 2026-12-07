// The registry of connections a generated client site may need. A connection is something the client's host or
// provider account must supply (a secret, an address, a scheduled task, a provider account). Kit modules and module
// packs name the connections they need; compileClientBackbone lists them for the plan, and the Code Atlas
// (scripts/build-module-atlas.mjs) checks every setting a pack reads on Node or PHP against this registry.
// Settings are environment variable names on the client's host. They never hold values here.

export type KitConnection={
  id:string;
  title:string;
  /** Plain words for the client ("Built with"). Never names internal paths, hosts or secrets. */
  clientLabel:string;
  purpose:string;
  /** Environment variables read on each runtime. A name listed for both runtimes must be read by both. */
  settings:{node:readonly string[];php:readonly string[]};
  /** The provider calls the client site (webhook); its signature or token must be verified. */
  inbound?:boolean;
  /** The site works without it; the connection only adds a capability. */
  optional?:boolean;
  /** Where the connection is configured when it is not an environment variable. */
  configuredIn?:string;
};

const both=(...names:string[])=>({node:names,php:names});
const none={node:[],php:[]};

export const kitConnections=[
  {id:'application.encryption',title:'Application encryption key',clientLabel:'An encryption key kept on your host',purpose:'Encrypts provider secrets and private settings stored by the site.',settings:none,configuredIn:'The reference kit’s environment template'},
  {id:'storage.database',title:'Private database',clientLabel:'A private database on your host',purpose:'Stores the site and module records outside the public web root.',settings:{node:['DATABASE_URL','CLIENT_DATA_DIR','ENGAGEMENT_DB'],php:['ENGAGEMENT_DB']},configuredIn:'Node: DATABASE_URL or CLIENT_DATA_DIR. PHP: the db_path setting in the private configuration.'},
  {id:'storage.uploads',title:'Upload storage',clientLabel:'Storage for uploaded files',purpose:'Keeps uploaded images and documents on persistent storage.',settings:none,configuredIn:'The reference kit’s environment template'},
  {id:'storage.backups',title:'Backup folder',clientLabel:'A backup folder on your host',purpose:'Where the operations module writes database backups. Defaults to a folder beside the module database.',settings:both('GROWTH_BACKUP_DIR'),optional:true},
  {id:'access.ownerBootstrap',title:'Owner account setup',clientLabel:'An owner account set up once',purpose:'Creates the first owner account; the setup link works once.',settings:none,configuredIn:'The reference kit’s first-run setup'},
  {id:'email.smtp',title:'Email provider',clientLabel:'Email sent through your mail provider',purpose:'Sends account, order and status email through the client’s own provider.',settings:none,configuredIn:'The reference kit’s environment template'},
  {id:'push.vapid',title:'Browser notification keys',clientLabel:'Browser notification keys',purpose:'Signs web push notifications to staff or customers who opt in.',settings:none,configuredIn:'The reference kit’s environment template'},
  {id:'automation.scheduler',title:'Scheduled tasks',clientLabel:'Checks that run on a schedule on your host',purpose:'One cron entry runs every scheduled module command (care checks, due payment requests).',settings:none,configuredIn:'The host’s cron, from the generated growth-schedule script'},
  {id:'engine.bridge',title:'Universal Engine link',clientLabel:'Optional monitoring by Growthfinal',purpose:'In CONNECTED mode, care findings and health reports are sent to the Universal Engine as alerts. LOCAL mode works without it.',settings:both('GROWTH_UE_MODE','GROWTH_UE_URL','GROWTH_UE_TOKEN','GROWTH_UE_BUSINESS','GROWTH_UE_INSTALLATION'),optional:true},
  {id:'payments.selectedProvider',title:'Payment provider account',clientLabel:'Card payments through Stripe or PayPal',purpose:'Creates checkout sessions with the provider the owner chose.',settings:both('STRIPE_SECRET_KEY','PAYPAL_CLIENT_ID','PAYPAL_CLIENT_SECRET')},
  {id:'payments.webhookVerification',title:'Payment confirmation signatures',clientLabel:'Signed payment confirmations',purpose:'Verifies that payment callbacks really come from the provider.',settings:both('STRIPE_WEBHOOK_SECRET','PAYPAL_WEBHOOK_ID'),inbound:true},
  {id:'payments.checkoutReturn',title:'Checkout return pages',clientLabel:'Return pages after checkout',purpose:'Where customers land after paying or cancelling a scheduled payment request.',settings:both('GROWTH_CHECKOUT_SUCCESS_URL','GROWTH_CHECKOUT_CANCEL_URL')},
  {id:'provider.twilio',title:'Twilio account',clientLabel:'Text messages and calls through Twilio',purpose:'Sends messages and verifies Twilio’s signed callbacks for messages and calls.',settings:both('TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN'),inbound:true},
  {id:'messaging.whatsapp',title:'WhatsApp Business account',clientLabel:'WhatsApp messages through your business account',purpose:'Sends WhatsApp messages and verifies Meta’s signed callbacks.',settings:both('WHATSAPP_TOKEN','WHATSAPP_APP_SECRET','WHATSAPP_VERIFY_TOKEN'),inbound:true,optional:true},
  {id:'messaging.callbackUrl',title:'Messaging callback address',clientLabel:'Delivery updates for sent messages',purpose:'The public address providers call with message status; it must match exactly for signatures to verify.',settings:both('MESSAGING_PUBLIC_URL','TWILIO_STATUS_CALLBACK')},
  {id:'voice.callbackUrl',title:'Call callback address',clientLabel:'Call routing for your phone number',purpose:'The public address Twilio calls for each call step; it must match exactly for signatures to verify.',settings:both('CALLS_PUBLIC_URL')},
  {id:'automation.webhooks',title:'Automation webhooks',clientLabel:'Signed webhooks to and from tools you approve',purpose:'Inbound rule triggers are signed with a per-rule secret; outbound webhooks go only to owner-approved https hosts.',settings:none,inbound:true,configuredIn:'The automations module (secrets are shown once; hosts are approved by the owner)'},
  {id:'social.selectedProvider',title:'Social sign-in provider',clientLabel:'Sign-in with a social account',purpose:'Lets customers sign in with a supported social provider.',settings:none,configuredIn:'The reference kit’s environment template'},
  {id:'social.sessionSigning',title:'Sign-in session signing',clientLabel:'Signed sign-in sessions',purpose:'Signs social sign-in sessions.',settings:none,configuredIn:'The reference kit’s environment template'},
  {id:'ratings.optionalPlaces',title:'Rating import',clientLabel:'Optional rating import from Google',purpose:'Imports public ratings when the owner provides a Places key.',settings:none,optional:true,configuredIn:'The reference kit’s environment template'},
  {id:'client.ai',title:'AI model provider',clientLabel:'AI drafting through a model provider you choose',purpose:'Prepares content proposals; a person still reviews and publishes.',settings:none,configuredIn:'The site AI settings (key stored encrypted)'},
] as const satisfies readonly KitConnection[];

export type KitConnectionId=typeof kitConnections[number]['id'];
export const kitConnectionIds=kitConnections.map(row=>row.id) as KitConnectionId[];
export function kitConnection(id:string):KitConnection|undefined{return (kitConnections as readonly KitConnection[]).find(row=>row.id===id);}

/** Upper-case literals in pack or kernel source that are not host settings (provider API constants, server variables,
 * mode names). The Code Atlas treats every other UPPER_SNAKE name a pack reads as a setting that must be registered. */
export const nonSettingLiterals=['NO_SHIPPING','PAY_NOW','UE_MANAGED','CONTENT_LENGTH','CONTENT_TYPE','HTTP_HOST','QUERY_STRING','REQUEST_URI'] as const;

/**
 * Hand-maintained wording for the Atlas graph. Everything structural (nodes,
 * relationships, prices, support) is generated from the catalog and pack
 * sources by scripts/build-atlas.mjs; only labels and the reviewed AI-skill
 * mapping live here. `npm run verify:atlas` refuses a key without a label.
 */

/** Plain-language label for every runtime connection key used by kit modules. */
export const atlasConnectionLabels: Record<string, string> = {
  'access.ownerBootstrap': 'An owner account set up once on the client host',
  'application.encryption': 'An encryption key kept on the client host',
  'automation.scheduler': 'Scheduled tasks on the client host',
  'client.ai': 'An AI provider connection chosen by the client',
  'email.smtp': 'Email sent through the client’s mail provider',
  'payments.selectedProvider': 'The client’s chosen payment provider account',
  'payments.webhookVerification': 'Signed payment confirmations from that provider',
  'push.vapid': 'Browser notification keys',
  'ratings.optionalPlaces': 'Optional Google ratings lookup (billable when enabled)',
  'social.selectedProvider': 'The chosen social sign-in provider',
  'social.sessionSigning': 'A signing key for social sign-in sessions',
  'storage.database': 'A private database on the client host',
  'storage.uploads': 'Private storage for uploaded files',
};

/**
 * Which catalog capability each internal AI job recipe serves. Reviewed by
 * hand: a recipe is a drafting aid that still needs human approval before any
 * external use, never an automated delivery of the capability.
 */
export const atlasSkillCapabilities: Record<string, readonly string[]> = {
  competitor_analysis: ['public-research'],
  keyword_intent_cluster: ['keyword-research'],
  content_gap: ['content-program', 'keyword-research'],
  page_blueprint: ['website'],
  article_brief: ['content-program'],
  content_creation: ['content-program'],
  backlink_qualification: ['citations'],
  gbp_content: ['local-seo'],
  technical_qa: ['website', 'accessibility'],
  outcome_review: ['analytics'],
};

export const atlasStatusLabels = {
  kit: 'In the Broader kit',
  pack: 'Module pack built',
  partial: 'Partly built',
  service: 'Service we deliver',
  none: 'Not built yet',
} as const;

export const atlasDeliveryLabels = {
  admin: {
    'client-kit': 'Part of the client site',
    'integration-project': 'Integration project',
    'managed-service': 'Managed service',
    engine: 'Growthfinal service',
  },
  client: {
    'client-kit': 'Installed in your website',
    'integration-project': 'Set up as a separate project with your provider',
    'managed-service': 'Looked after for you every month',
    engine: 'Done for you as a service',
  },
} as const;

export const atlasEdgeLabels = {
  requires: 'Added automatically',
  'needs-unless-existing': 'Needed unless already in place',
  included: 'Included in its scope',
  recommends: 'Suggested',
  conditional: 'Suggested when it applies',
  'built-from': 'Built from',
  'depends-on': 'Depends on',
  'needs-connection': 'Needs a connection',
  'uses-provider': 'Works with provider',
  binding: 'Reads data from',
  'journey-step': 'Step of the journey',
  'skill-for': 'Drafting aid for',
} as const;

/** Plain-language family for each module pack (`story.group` in the pack metadata). */
export const atlasPackGroupLabels: Record<string, string> = {
  experience: 'Customer experience',
  visibility: 'Visibility',
  retention: 'Customer retention',
  operations: 'Operations',
  foundation: 'Foundation',
};

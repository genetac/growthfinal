import { runtimeValue } from "./runtime";

export type ResearchProviderId = "dataforseo" | "serpapi" | "valueserp";
export type ResearchCredentialSource = "server-environment" | "workspace-vault" | "unavailable";

export type ResearchProviderCredentials = {
  dataforseo: {
    login: string;
    password: string;
    source: ResearchCredentialSource;
  };
  serpapi: {
    apiKey: string;
    source: ResearchCredentialSource;
  };
  valueserp: {
    apiKey: string;
    source: ResearchCredentialSource;
  };
};

/** Runtime environment is the deployment fallback. Authenticated workspace
 * services may pass explicitly scoped, decrypted vault overrides. No client or
 * extension-supplied workspace identifier is used to resolve these values. */
export function resolveResearchProviderCredentials(overrides: Record<string,string> = {}): ResearchProviderCredentials {
  const value = (key:string) => overrides[key] ?? runtimeValue(key);
  const dataforseoLogin = value("DATAFORSEO_LOGIN");
  const dataforseoPassword = value("DATAFORSEO_PASSWORD");
  const serpApiKey = value("SERPAPI_API_KEY");
  const valueSerpApiKey = value("VALUESERP_API_KEY");
  return {
    dataforseo: {
      login: dataforseoLogin,
      password: dataforseoPassword,
      source:
        dataforseoLogin && dataforseoPassword
          ? (("DATAFORSEO_LOGIN" in overrides || "DATAFORSEO_PASSWORD" in overrides) ? "workspace-vault" : "server-environment")
          : "unavailable",
    },
    serpapi: {
      apiKey: serpApiKey,
      source: serpApiKey ? ("SERPAPI_API_KEY" in overrides ? "workspace-vault" : "server-environment") : "unavailable",
    },
    valueserp: {
      apiKey: valueSerpApiKey,
      source: valueSerpApiKey ? ("VALUESERP_API_KEY" in overrides ? "workspace-vault" : "server-environment") : "unavailable",
    },
  };
}

export function researchProviderConfigured(
  providerId: ResearchProviderId,
  credentials = resolveResearchProviderCredentials(),
) {
  if (providerId === "dataforseo") {
    return Boolean(credentials.dataforseo.login && credentials.dataforseo.password);
  }
  if (providerId === "serpapi") return Boolean(credentials.serpapi.apiKey);
  return Boolean(credentials.valueserp.apiKey);
}

export function researchCredentialSource(
  providerId: ResearchProviderId,
  credentials = resolveResearchProviderCredentials(),
): ResearchCredentialSource {
  if (providerId === "dataforseo") return credentials.dataforseo.source;
  if (providerId === "serpapi") return credentials.serpapi.source;
  return credentials.valueserp.source;
}

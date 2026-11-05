export class UEClient {
  constructor({ baseUrl, token, fetcher = fetch, timeoutMs = 15000 }) {
    const u = new URL(baseUrl);
    if (
      u.protocol !== "https:" &&
      !(
        u.protocol === "http:" &&
        ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname)
      )
    )
      throw Error("HTTPS or loopback required");
    this.base = u.origin;
    this.token = token;
    this.fetcher = fetcher;
    this.timeout = timeoutMs;
  }
  async request(path, { method = "GET", body } = {}) {
    const response = await this.fetcher(this.base + path, {
      method,
      headers: {
        authorization: "Bearer " + this.token,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(this.timeout),
      redirect: "error",
    });
    const value = await response.json();
    if (!response.ok) {
      const error = new Error(value.error?.message ?? "Request failed");
      error.code = value.error?.code;
      error.status = response.status;
      throw error;
    }
    return value;
  }
  command(business, operation, key, input) {
    return this.request("/v1/command", {
      method: "POST",
      body: { business, operation, key, input },
    });
  }
  list(business, type, { limit = 50, after = "" } = {}) {
    const query = new URLSearchParams({
      business,
      type,
      limit: String(limit),
      after,
    });
    return this.request("/v1/entities?" + query);
  }
  get(business, type, id) {
    return this.request(
      "/v1/entity?" + new URLSearchParams({ business, type, id }),
    );
  }
}

export class UEClient {
  constructor(options: {
    baseUrl: string;
    token: string;
    fetcher?: typeof fetch;
    timeoutMs?: number;
  });
  request(
    path: string,
    options?: { method?: string; body?: unknown },
  ): Promise<unknown>;
  command(
    business: string,
    operation: string,
    key: string,
    input: unknown,
  ): Promise<unknown>;
  list(
    business: string,
    type: string,
    options?: { limit?: number; after?: string },
  ): Promise<unknown>;
  get(business: string, type: string, id: string): Promise<unknown>;
}

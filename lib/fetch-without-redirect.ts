// Credential-bearing server requests must never forward their headers to a
// redirect target. Workerd accepts manual/follow, but rejects redirect:error.
export async function fetchWithoutRedirect(url: string | URL, options: RequestInit, source: string) {
  const response = await fetch(url, { ...options, redirect: 'manual' });
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel();
    throw Error(`${source} returned a redirect (HTTP ${response.status}). Use its direct endpoint; the redirect was not followed.`);
  }
  return response;
}

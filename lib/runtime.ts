import { env } from "cloudflare:workers";
import type { WorkspacePermission } from "./access";
import { assertWorkspaceMutation, localRequestAllowed } from './request-boundary.ts';

export function runtimeValue(name: string): string {
  const value = (env as unknown as Record<string, unknown>)[name];
  if (typeof value === "string" && value.trim()) return value.trim();
  const localValue =
    typeof process !== "undefined"
      ? process.env?.[name]
      : undefined;
  return typeof localValue === "string" ? localValue.trim() : "";
}

/** Identity headers are internal transport from configured Sites dispatch or
 * a verified Cloudflare Access JWT. Local owner fallback requires an explicit
 * local installation and a loopback URL; an unconfigured host always denies. */
function behindVerifiedIdentityBoundary(): boolean {
  return (
    typeof navigator !== "undefined" &&
    navigator.userAgent === "Cloudflare-Workers"
  );
}

function trustedIdentityProviderConfigured(): boolean {
  return Boolean(
    runtimeValue("GROWTH_OS_CLOUDFLARE_ACCESS_TEAM_DOMAIN") &&
      runtimeValue("GROWTH_OS_CLOUDFLARE_ACCESS_AUD"),
  );
}

function singleValidEmail(value: string): string {
  const email = value.toLowerCase().trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}

/**
 * Verified-identity projection shared by request handlers and server
 * components. `get` is a header getter (Request.headers or next/headers).
 * Returns the boundary-established email, or "" when the request did not
 * come through the verified identity boundary.
 */
export function verifiedIdentityEmailFromHeaders(
  get: (name: string) => string | null,
): string {
  if (!behindVerifiedIdentityBoundary()) return "";
  if (runtimeValue('GROWTH_OS_DEPLOYMENT_MODE') === 'sites') {
    // Sites dispatch owns and replaces these headers. Merely setting a header
    // on a different host never enables this trust mode.
    const subject = get('oai-authenticated-user-id') || '';
    if (!/^[^\s,\u0000-\u001f\u007f]{1,200}$/.test(subject)) return '';
  } else if (!trustedIdentityProviderConfigured()) return "";
  const email = singleValidEmail(get("oai-authenticated-user-email") || "");
  // Optional, explicit cutover for the existing owner-private Site. Preserve
  // its legacy workspace only for that verified owner, never the first visitor.
  // Multi-user Sites must leave this bridge unset and use normal membership.
  if (runtimeValue('GROWTH_OS_DEPLOYMENT_MODE') === 'sites' && email && email === singleValidEmail(runtimeValue('GROWTH_OS_SITES_OWNER_EMAIL'))) {
    return singleValidEmail(runtimeValue('GROWTH_OS_SITES_OWNER_WORKSPACE_EMAIL')) || email;
  }
  return email;
}

/**
 * Returns the verified identity email for this request, or "" when the caller
 * is not verified by the trusted identity provider. Never derives identity
 * from an unverified client header.
 */
export function authenticatedEmailFromRequest(request: Request) {
  return verifiedIdentityEmailFromHeaders(
    (name) => request.headers.get(name),
  );
}

export function principalEmailFromRequest(request: Request) {
  assertWorkspaceMutation(request);
  const verified = authenticatedEmailFromRequest(request);
  if (verified) return verified;
  if (runtimeValue("GROWTH_OS_REQUIRE_AUTH").toLowerCase() === "true" || !localRequestAllowed(request, runtimeValue)) {
    throw new Error("Authentication is required for this Growth OS workspace.");
  }
  const localOwner = runtimeValue("GROWTH_OS_LOCAL_OWNER_EMAIL");
  return (localOwner || "local-owner@growth-os.local").toLowerCase();
}

export async function ownerFromRequest(
  request: Request,
  permission?: WorkspacePermission,
) {
  const { ownerForRequest } = await import("./access");
  return ownerForRequest(request, permission);
}

export function actorFromRequest(request: Request) {
  // Display attribution follows the verified identity: the Worker only lets a
  // full-name header survive on a request whose email identity it verified.
  const value = authenticatedEmailFromRequest(request)
    ? request.headers.get("oai-authenticated-user-full-name")
    : null;
  if (!value) return principalEmailFromRequest(request);
  try {
    return decodeURIComponent(value);
  } catch {
    return principalEmailFromRequest(request);
  }
}

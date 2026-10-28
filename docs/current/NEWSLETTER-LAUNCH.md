# Newsletter launch checklist (both client kits)

Status: implemented in both kits (plan Phase 9, decision D4). **Not yet done for any real client:** no newsletter has been sent through a real provider from this repository, and no domain authentication (SPF, DKIM, DMARC) has been checked. Each client launch does that as part of the steps below.

## What the kits enforce

- Newsletters are off until the owner switches them on. Switching on needs a sender name, a postal address, a newsletter mail service, the signing key and site address (for the unsubscribe link), and **a real test message that went through the newsletter service with its current settings**.
- The real test is tied to the server, port, login and sender address. Changing any of them makes the kit "not ready" again and stops campaign batches until a new test passes. A test transport used by automated tests never counts.
- Order and account e-mails use the main mail service and never depend on the newsletter switch.
- Each person is checked again just before their message goes out: their latest marketing consent must be a "yes" and their address must not be blocked. Every message carries a signed one-click unsubscribe link and `List-Unsubscribe` headers.
- A permanent refusal while sending (5xx for the recipient) blocks the address automatically.
- Passwords and API keys are stored encrypted, are never returned to the browser, and do not appear in test failures. Saving with an empty password keeps the stored one; saving a new one replaces it (rotation).
- Only the owner can change mail services, newsletter settings or send a test.

The owner sees the same list on `/engagement-review.html` under "Newsletter e-mails → Before the first newsletter", with a tick or cross for each item.

## Provider steps for each client launch

1. In the client's mail provider, authenticate the sending domain (SPF, DKIM, and a DMARC record). Use the provider's own checker and keep a screenshot with the date.
2. In the kit, save the newsletter service (or "use the main service"), then send a test to an address the owner reads. Confirm it arrived in the inbox, not spam.
3. Open the received test and a first real newsletter to a staff address. Click the unsubscribe link once and confirm the address now shows as blocked, and that "Noriu gauti naujienas" on the member page is off for that person.
4. Send one campaign to a small group first (lower "Per run"), then raise the limits.
5. Record in the handover: provider, sending domain, date of the test, who checked the inbox.

## Bounces and spam complaints that arrive later

The kits do not read the sender mailbox or provider webhooks. Until a provider-specific integration is built (provider work, priced per client):

- Someone checks the sender mailbox and the provider's bounce/complaint report weekly (daily during the first campaigns).
- For each hard bounce or complaint, enter the address under "Do not e-mail this address" (`suppress-address`, reason `bounce` or `complaint`). The address is stored only as a hash and is never mailed again.
- The checklist shows how many addresses are blocked; the addresses themselves are not listed.
- Blocked addresses are kept for as long as the client sends newsletters, because the block is what stops the address being mailed again. When the client stops sending newsletters for good, the block list can be deleted with the rest of the marketing data.

## Not covered here

Automatic bounce and complaint intake, provider webhooks, and inbox placement monitoring are provider work. Mail delivery from the kit has been tested only against recorders and a closed local port, never against a real provider.

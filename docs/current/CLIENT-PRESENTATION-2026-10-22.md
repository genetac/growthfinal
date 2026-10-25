# Growth OS client integration presentation

Open a business dossier, select **90-day plan & priorities**, then **Present to client**. A full-window walkthrough replaces the working interface for the call. It has four chapters and uses the same selected runtime/modules as the dossier delivery plan.

## Call walkthrough

1. **The big picture:** explain the customer journey and choose a starting package. Restaurant presets cover the website foundation, orders/reservations and returning customers. General businesses receive compatible foundation/account presets.
2. **Explore modules:** choose an area and module. Each module explains its purpose, intended benefit, a question to discuss with the client and a three-step illustrated example. Use **Include in proposal** or **Remove from proposal** to change the actual scope. Required dependencies stay included. **Play example** advances the illustration; it creates no order, payment or message.
3. **Your chosen system:** select a node to see its modules. Counts and lines come from the same compiler’s selected module dependencies. Changing Node/PHP recalculates support requirements. The map describes the proposal; service setup and testing remain separate.
4. **Next steps:** review the chosen modules, unresolved inputs and extra implementation requirements. Download the implementation brief or return to the dossier.

Use **Save choices** before ending the call. Saved selections reopen after refreshing or leaving the dossier. The regular module picker, runtime choice, presentation, copied/downloaded brief and unified dossier export all use the same selection. Closing the presentation preserves the current in-page edits; refreshing without saving discards those unsaved edits. Arrow keys move between chapters; Escape and the close button return to the dossier. Native dialog behavior keeps keyboard focus within the presentation while open.

## What is connected

| Display or action | Canonical source |
| --- | --- |
| Module explanation and illustration | `integrationStories`, keyed exactly to all 19 backend module IDs |
| Included modules and dependencies | `compileClientBackbone`, unchanged authority for module/runtime support |
| Starter packages | Explicit module selections passed to that same compiler |
| Node map and counts | Compiled modules grouped into five client-facing areas; edges derived from actual dependencies |
| Node/PHP availability | Existing source-audited runtime catalog; missing implementations stay visible |
| Save and reopen | Business/workspace-scoped versioned `plans` artifacts through `/api/client-presentation` |
| Unified dossier and default delivery plan | Latest saved selection read into `clientIntegrationSelection` |
| Working interface and presentation edits | One controlled selection in `DeliveryWorkspace` |
| Brief download and Copy for AI | Same current handoff object; `selectionRevision` is null for unsaved edits |

No new database or migration was introduced. The existing versioned artifact store receives an optional expected-version guard. Stale or simultaneous saves return 409 rather than silently replacing a newer selection. Existing artifact-store callers retain their behavior unless they opt into that guard.

The selection API resolves the workspace from the authenticated request and enforces read/operate permission and business scope. Client-supplied workspace IDs or actors are not accepted. Read-only members can view the selection but cannot save it. Profiles contain runtime/module choices, without customer records or provider credentials.

## Boundaries

This is a client presentation and scope-planning experience. Benefits are explanations of intended use, not measured revenue or ranking promises. Illustrations are labelled examples. Saved scope is not client approval, a contract, a connected provider, a deployed website or an executed GrowthAction. Source extraction, runtime adapters, durable delivery and deployment verification remain governed by the existing backbone implementation plan.

The presentation covers the inspected integration modules. It is not a library of generated website designs or a certification that every proposed backend feature is already running. The application remains owner-private; the presentation is intended for the owner to screen-share during a call, with no automatic public link or invitation.

## Verification

- All 112 focused standalone checks pass, including eight presentation checks for compiler parity, graph dependency provenance, vertical/runtime limitations, saved selection/dossier/brief alignment, concurrent saves, workspace isolation, read-only/scoped membership and safe rendering.
- TypeScript and the production Worker build pass. The final packaging workflow repeats the presentation checks/typecheck/build after the final copy refinements.
- Supported desktop browser QA observed all four chapters, package selection, module inclusion, example playback, a changing graph, PHP payment requirements, saving, full-page reload/reopen and a matching downloaded brief. The synthetic test selected 12 modules on PHP, saved revision 1 and retained one payment adapter blocker.
- Screenshots show the labelled **UI TEST — Harbor Table** fixture. They are not Alma Chaab research results.
- The broad historical suite was not rerun for this change. The preceding recorded broad result remains 577 passed / 51 failed. Client runtime deployment, provider accounts, mobile browser behavior and Windows installation were not certified here.

![Module explanation](images/growth-os-client-presentation-feature-2026-10-22.jpg)

![Dependency map](images/growth-os-client-presentation-map-2026-10-22.jpg)

## Local use

Install from the source ZIP’s root folder containing `package.json` and `package-lock.json`. Preserve local credentials and collector profile when upgrading. In PowerShell, run each line separately:

```powershell
Set-Location -LiteralPath 'C:\Users\multi billionaire\Desktop\GrowthOS'
npm.cmd ci
node .\node_modules\@playwright\test\cli.js install chromium
npm.cmd run doctor
npm.cmd run local:start
```

Use the URL printed by the launcher. Scout is optional. Find/confirm a business, open its dossier, then use the presentation path above. `npm.cmd run test:presentation` runs the presentation-specific regression checks; `npm.cmd run verify:standalone` runs the full focused set.

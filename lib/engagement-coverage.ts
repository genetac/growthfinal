/**
 * Coverage of the customer value features for a business type, per client kit (Growth OS view).
 *
 * The map itself lives in the engine (engagement/packages/engagement-core/src/coverage.ts) so Growth OS, the Node kit and
 * the PHP kit read the same rules. What each kit build can do comes from client-runtime-adapters/kit-capabilities.json,
 * which the kit builder also copies into the kits. Unknown types, features or capabilities are provider work.
 */
import kitCapabilities from '../client-runtime-adapters/kit-capabilities.json' with { type: 'json' };
import { COVERAGE_VERSION, coverageFor, type CoverageInput, type ProgramConfig, type ProviderTask, type RegulatedConfirmation } from '../engagement/packages/engagement-core/src/index.ts';

export type KitRuntime = 'node' | 'php';
export const KIT_RUNTIMES: KitRuntime[] = ['node', 'php'];
export const kitCapabilitiesOf = (runtime: KitRuntime): string[] => [...(kitCapabilities.runtimes as Record<string, string[]>)[runtime] ?? []];

/** Coverage for each kit runtime, plus the kit-independent view. */
export function coverageByKit(input: Omit<CoverageInput, 'capabilities' | 'newsletterVerified'>) {
  return {
    version: COVERAGE_VERSION,
    any: coverageFor(input),
    kits: Object.fromEntries(KIT_RUNTIMES.map((r) => [r, coverageFor({ ...input, capabilities: kitCapabilitiesOf(r) })])) as Record<KitRuntime, ReturnType<typeof coverageFor>>,
  };
}

/**
 * What a program file carries: the map version and the provider tasks that hold in every kit (the kit adds its own when
 * it imports the file). A task that only one kit needs is not written into the file.
 */
export function fileCoverage(input: { businessType: string; programs: ProgramConfig[]; regulatedConfirmation: RegulatedConfirmation | null; extraTasks?: ProviderTask[] }): { version: number; providerTasks: ProviderTask[] } {
  const per = KIT_RUNTIMES.map((r) => coverageFor({ businessType: input.businessType, programs: input.programs, regulatedConfirmation: input.regulatedConfirmation, capabilities: kitCapabilitiesOf(r) }).providerTasks);
  const common = per[0].filter((t) => per.every((list) => list.some((x) => x.feature === t.feature && x.task === t.task)));
  for (const t of input.extraTasks ?? []) if (!common.some((x) => x.feature === t.feature && x.task === t.task)) common.push(t);
  return { version: COVERAGE_VERSION, providerTasks: common.slice(0, 100) };
}

/**
 * robots.txt for the lead finder's website check, following RFC 9309: the groups naming the crawler's
 * product token apply, otherwise the "*" groups; the longest matching rule wins and Allow wins a tie;
 * "*" matches any characters and a trailing "$" anchors the end. Crawl-delay is read as a hint.
 *
 * Fetching is the caller's job. The caller treats a robots.txt it could not read (network error,
 * timeout, 5xx, or 4xx other than 404/410) as "disallow everything" (ticket W0-02).
 */
export type RobotsRule = { allow: boolean; pattern: string };
export type RobotsGroup = { agents: string[]; rules: RobotsRule[]; crawlDelay: number | null };
export type RobotsVerdict = { allowed: boolean; rule: string; crawlDelay: number | null };

export function parseRobots(text: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let collectingAgents = false;
  for (const raw of text.slice(0, 500_000).split(/\r\n|\r|\n/).slice(0, 10_000)) {
    const line = raw.replace(/#.*$/, '').trim();
    const match = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1].toLowerCase();
    const value = match[2].trim();
    if (key === 'user-agent') {
      if (!current || !collectingAgents) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      collectingAgents = true;
      continue;
    }
    collectingAgents = false;
    if (!current) continue;
    if ((key === 'allow' || key === 'disallow') && value) current.rules.push({ allow: key === 'allow', pattern: value });
    else if (key === 'crawl-delay') {
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds >= 0) current.crawlDelay = Math.max(current.crawlDelay ?? 0, seconds);
    }
  }
  return groups;
}

const escapeRegex = (value: string) => value.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

function ruleMatches(pattern: string, path: string) {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  return new RegExp('^' + body.split('*').map(escapeRegex).join('.*') + (anchored ? '$' : '')).test(path);
}

export function robotsVerdict(text: string, productToken: string, url: string): RobotsVerdict {
  const target = new URL(url);
  const path = (target.pathname || '/') + target.search;
  if (target.pathname === '/robots.txt') return { allowed: true, rule: 'robots.txt itself', crawlDelay: null };
  const groups = parseRobots(text);
  const token = productToken.toLowerCase();
  let applicable = groups.filter(group => group.agents.includes(token));
  if (!applicable.length) applicable = groups.filter(group => group.agents.includes('*'));
  let best: RobotsRule | null = null;
  for (const rule of applicable.flatMap(group => group.rules)) {
    if (!ruleMatches(rule.pattern, path)) continue;
    if (!best || rule.pattern.length > best.pattern.length || (rule.pattern.length === best.pattern.length && rule.allow && !best.allow)) best = rule;
  }
  const delays = applicable.map(group => group.crawlDelay).filter((value): value is number => value !== null);
  return {
    allowed: !best || best.allow,
    rule: best ? `${best.allow ? 'Allow' : 'Disallow'}: ${best.pattern}` : 'no matching rule',
    crawlDelay: delays.length ? Math.max(...delays) : null,
  };
}

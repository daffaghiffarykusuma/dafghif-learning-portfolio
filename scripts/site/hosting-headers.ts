import { ALLOWED_PUBLICATION_IMAGE_HOSTS } from '../../src/site/publication-source-facts.ts';

export type CspDirectives = Readonly<Record<string, readonly string[]>>;
export type HostingConfigFormat = 'headers' | 'vercel';
export type VercelHeaderRule = { source: string; headers: { key: string; value: string }[] };
type NormalizedRule = { route: string; headers: { key: string; value: string }[] };
type Route = Readonly<{ source: string; samplePath: string; csp?: CspDirectives; headers: Readonly<Record<string, string>> }>;

const imgOrigins = ALLOWED_PUBLICATION_IMAGE_HOSTS.map((h) => `https://${h}`);
const routes: readonly Route[] = Object.freeze<Route[]>([
  {
    source: '/*', samplePath: '/index.html',
    csp: {
      'default-src': ["'self'"], 'script-src': ["'self'"], 'connect-src': ["'self'"], 'style-src': ["'self'"],
      'font-src': ["'self'"], 'img-src': ["'self'", 'data:', ...imgOrigins], 'frame-src': ["'self'"],
      'object-src': ["'none'"], 'base-uri': ["'self'"], 'form-action': ["'self'"],
      'frame-ancestors': ["'self'"], 'upgrade-insecure-requests': []
    },
    headers: {
      'referrer-policy': 'strict-origin-when-cross-origin', 'x-content-type-options': 'nosniff',
      'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
      'strict-transport-security': 'max-age=31536000; includeSubDomains'
    }
  },
  { source: '/assets/immutable/*', samplePath: '/assets/immutable/sample.js', headers: { 'cache-control': 'public, max-age=31536000, immutable' } },
  {
    source: '/assets/portfolio-viewers/*', samplePath: '/assets/portfolio-viewers/sample.html',
    csp: {
      'default-src': ["'self'"], 'script-src': ["'none'"], 'connect-src': ["'none'"],
      'style-src': ["'self'", "'unsafe-inline'"], 'img-src': ["'self'", 'data:'], 'font-src': ["'none'"],
      'frame-src': ["'none'"], 'object-src': ["'none'"], 'base-uri': ["'none'"], 'form-action': ["'none'"],
      'frame-ancestors': ["'self'"], 'upgrade-insecure-requests': []
    },
    headers: { 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' }
  },
  {
    source: '/assets/pdf/portfolio/*', samplePath: '/assets/pdf/portfolio/sample.pdf',
    csp: {
      'default-src': ["'none'"], 'script-src': ["'none'"], 'object-src': ["'none'"],
      'base-uri': ["'none'"], 'form-action': ["'none'"], 'frame-ancestors': ["'self'"]
    },
    headers: { 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' }
  }
]);

const cspContracts: Readonly<Record<string, CspDirectives>> = Object.freeze(
  Object.fromEntries(routes.flatMap((r) => r.csp ? [[r.source, r.csp]] : []))
);
// Supports only exact paths (/a/b) or slash-preceded trailing wildcards (/*, /a/*).
const isSupportedRoute = (r: string) => /^\/(?:[\w.-]+\/)*(?:[\w.-]+|\*)?$/.test(r);
const routeCovers = (src: string, pathname: string) => src.endsWith('/*') ? pathname.startsWith(src.slice(0, -1)) : pathname === src;
const vercelSourceToRoute = (src: string) => {
  const route = src.replace(/\/\(\.\*\)$/, '/*');
  return isSupportedRoute(route) ? route : null;
};

export const expectedHostingHeaders = (pathname: string) => {
  const expected: { csp?: CspDirectives; headers: Map<string, string> } = { headers: new Map() };
  for (const r of routes) {
    if (!routeCovers(r.source, pathname)) continue;
    if (r.csp) expected.csp = r.csp;
    for (const [k, v] of Object.entries(r.headers)) expected.headers.set(k, v);
  }
  return expected;
};

const cspFailures = (label: string, value: string, contract: CspDirectives): string[] => {
  const failures: string[] = [], directives = new Map<string, string[]>();
  for (const seg of value.split(';').map((s) => s.trim()).filter(Boolean)) {
    const [rawName, ...sources] = seg.split(/\s+/);
    const name = rawName.toLowerCase();
    if (directives.has(name)) failures.push(`${label}: duplicate CSP directive ${name}`);
    directives.set(name, sources);
    if (!Object.hasOwn(contract, name)) failures.push(`${label}: unreviewed CSP directive ${name}`);
  }
  for (const [name, exp] of Object.entries(contract)) {
    const actual = directives.get(name);
    if (!actual || [...new Set(actual)].sort().join(' ') !== [...exp].sort().join(' '))
      failures.push(`${label}: ${name} must be ${exp.join(' ') || 'present without values'}`);
  }
  return failures;
};

export const effectiveHeaderFailures = (label: string, pathname: string, read: (name: string) => string | null | undefined): string[] => {
  const expected = expectedHostingHeaders(pathname), failures: string[] = [];
  if (expected.csp) {
    const csp = read('content-security-policy');
    if (csp == null) failures.push(`${label}: missing Content-Security-Policy`);
    else failures.push(...cspFailures(label, csp, expected.csp));
  }
  for (const [name, val] of expected.headers) {
    const actual = read(name);
    if (actual == null) failures.push(`${label}: missing ${name}`);
    else if (actual.trim() !== val) failures.push(`${label}: ${name} must be "${val}", found "${actual.trim()}"`);
  }
  return failures;
};

const resolveRouteHeaders = (rules: readonly NormalizedRule[], pathname: string) => {
  const map = new Map<string, string>();
  for (const r of rules) if (routeCovers(r.route, pathname)) for (const { key, value } of r.headers) map.set(key.toLowerCase(), value);
  return map;
};

export const resolveVercelHeaders = (rules: readonly VercelHeaderRule[], pathname: string) =>
  resolveRouteHeaders(rules.flatMap((r) => { const route = vercelSourceToRoute(r.source); return route ? [{ route, headers: r.headers }] : []; }), pathname);

const parseHeadersFile = (file: string, source: string) => {
  const failures: string[] = [], rules: NormalizedRule[] = [];
  let current: NormalizedRule | null = null;
  for (const line of source.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      if (!isSupportedRoute(t)) failures.push(`${file} ${t}: unsupported route pattern; use an exact path or a trailing /*`);
      rules.push(current = { route: t, headers: [] });
      continue;
    }
    if (!current) { failures.push(`${file}: header line appears before any route pattern`); continue; }
    const sep = t.indexOf(':');
    if (sep <= 0) failures.push(`${file} ${current.route}: malformed header line "${t}"`);
    else current.headers.push({ key: t.slice(0, sep).trim(), value: t.slice(sep + 1).trim() });
  }
  return { failures, rules };
};

const parseVercelConfig = (file: string, source: string) => {
  let cfg: unknown;
  try { cfg = JSON.parse(source); } catch { return { failures: [`${file}: cannot read or parse security header configuration`], rules: [] as NormalizedRule[] }; }
  if (!cfg || typeof cfg !== 'object' || !('headers' in cfg) || !Array.isArray(cfg.headers))
    return { failures: [`${file}: headers must be an array`], rules: [] as NormalizedRule[] };
  const failures: string[] = [], rules: NormalizedRule[] = [];
  for (const rule of cfg.headers) {
    if (!rule || typeof rule.source !== 'string' || !Array.isArray(rule.headers)) {
      failures.push(`${file}: each header rule must have a source and headers array`); continue;
    }
    const route = vercelSourceToRoute(rule.source);
    if (!route) failures.push(`${file} ${rule.source}: unsupported route pattern; use an exact path or a trailing (.*)`);
    const valid: { key: string; value: string }[] = [];
    for (const h of rule.headers) {
      if (typeof h?.key !== 'string' || typeof h.value !== 'string') failures.push(`${file} ${rule.source}: header key and value must be strings`);
      else valid.push({ key: h.key, value: h.value });
    }
    if (route) rules.push({ route, headers: valid });
  }
  return { failures, rules };
};

export const validateHostingHeaderConfig = (format: HostingConfigFormat, source: string, file = format === 'headers' ? '_headers' : 'vercel.json'): string[] => {
  const { failures, rules } = format === 'headers' ? parseHeadersFile(file, source) : parseVercelConfig(file, source);
  if (!rules.length && failures.length) return failures;
  const cspRules = rules.flatMap((r) => r.headers.filter((h) => h.key.toLowerCase() === 'content-security-policy').map((h) => ({ source: r.route, value: h.value })));
  const ruleFailures: string[] = [];
  for (const src of Object.keys(cspContracts)) {
    const count = cspRules.filter((r) => r.source === src).length;
    if (count !== 1) ruleFailures.push(`${file} ${src}: expected exactly one Content-Security-Policy; found ${count}`);
  }
  for (const { source: src, value } of cspRules) {
    const contract = Object.hasOwn(cspContracts, src) ? cspContracts[src] : undefined;
    if (!contract) ruleFailures.push(`${file} ${src}: CSP route has no reviewed publication contract`);
    else ruleFailures.push(...cspFailures(`${file} ${src}`, value, contract));
  }
  if (ruleFailures.length) return [...failures, ...ruleFailures];
  const effective = routes.flatMap(({ samplePath }) => {
    const headers = resolveRouteHeaders(rules, samplePath);
    return effectiveHeaderFailures(`${file} effective headers for ${samplePath}`, samplePath, (n) => headers.get(n));
  });
  return [...failures, ...effective];
};

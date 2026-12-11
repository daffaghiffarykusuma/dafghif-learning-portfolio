import { ALLOWED_PUBLICATION_IMAGE_HOSTS } from '../../src/site/publication-source-facts.ts';

// Hosting Header Contract: the response headers each kind of published path must
// receive. Both hosting configurations (_headers and vercel.json) are checked
// against it before deploy, and the deployed site is checked against it after.

export type CspDirectives = Readonly<Record<string, readonly string[]>>;
export type HostingConfigFormat = 'headers' | 'vercel';

type HostingHeaderRoute = Readonly<{
  // Route pattern in _headers form: an exact path, or a prefix ending in "/*".
  source: string;
  // A concrete path inside the route, used to check effective headers.
  samplePath: string;
  csp?: CspDirectives;
  // Other required headers, by lower-case name.
  headers: Readonly<Record<string, string>>;
}>;

const publicationImageOrigins = ALLOWED_PUBLICATION_IMAGE_HOSTS.map((host) => `https://${host}`);

// Ordered general to specific. A path receives every matching route's headers,
// and a later route replaces an earlier route's value for the same header.
const hostingHeaderRoutes: readonly HostingHeaderRoute[] = Object.freeze<HostingHeaderRoute[]>([
  {
    source: '/*',
    samplePath: '/index.html',
    csp: {
      'default-src': ["'self'"],
      'script-src': ["'self'"],
      'connect-src': ["'self'"],
      'style-src': ["'self'"],
      'font-src': ["'self'"],
      'img-src': ["'self'", 'data:', ...publicationImageOrigins],
      'frame-src': ["'self'"],
      'object-src': ["'none'"],
      'base-uri': ["'self'"],
      'form-action': ["'self'"],
      'frame-ancestors': ["'self'"],
      'upgrade-insecure-requests': []
    },
    headers: {
      'referrer-policy': 'strict-origin-when-cross-origin',
      'x-content-type-options': 'nosniff',
      'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
      'strict-transport-security': 'max-age=31536000; includeSubDomains'
    }
  },
  {
    source: '/assets/immutable/*',
    samplePath: '/assets/immutable/sample.js',
    headers: {
      'cache-control': 'public, max-age=31536000, immutable'
    }
  },
  {
    source: '/assets/portfolio-viewers/*',
    samplePath: '/assets/portfolio-viewers/sample.html',
    // Viewers are self-contained documents: inline styles, no scripts.
    csp: {
      'default-src': ["'self'"],
      'script-src': ["'none'"],
      'connect-src': ["'none'"],
      'style-src': ["'self'", "'unsafe-inline'"],
      'img-src': ["'self'", 'data:'],
      'font-src': ["'none'"],
      'frame-src': ["'none'"],
      'object-src': ["'none'"],
      'base-uri': ["'none'"],
      'form-action': ["'none'"],
      'frame-ancestors': ["'self'"],
      'upgrade-insecure-requests': []
    },
    headers: {
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff'
    }
  },
  {
    source: '/assets/pdf/portfolio/*',
    samplePath: '/assets/pdf/portfolio/sample.pdf',
    csp: {
      'default-src': ["'none'"],
      'script-src': ["'none'"],
      'object-src': ["'none'"],
      'base-uri': ["'none'"],
      'form-action': ["'none'"],
      'frame-ancestors': ["'self'"]
    },
    headers: {
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff'
    }
  }
]);

// Exact source lists also prevent a new directive from overriding a restriction.
const cspContracts: Readonly<Record<string, CspDirectives>> = Object.freeze(Object.fromEntries(
  hostingHeaderRoutes.flatMap((route) => route.csp ? [[route.source, route.csp]] : [])
));

const isSupportedRoute = (route: string) =>
  /^\/[\w./-]*\*?$/.test(route) && !route.slice(0, -1).includes('*');

const routeCovers = (source: string, pathname: string) =>
  source.endsWith('/*') ? pathname.startsWith(source.slice(0, -1)) : pathname === source;

type ExpectedHeaders = { csp?: CspDirectives; headers: Map<string, string> };

export const expectedHostingHeaders = (pathname: string): ExpectedHeaders => {
  const expected: ExpectedHeaders = { headers: new Map() };
  for (const route of hostingHeaderRoutes) {
    if (!routeCovers(route.source, pathname)) continue;
    if (route.csp) expected.csp = route.csp;
    for (const [name, value] of Object.entries(route.headers)) expected.headers.set(name, value);
  }
  return expected;
};

const cspFailures = (label: string, value: string, contract: CspDirectives): string[] => {
  const failures: string[] = [];
  const directives = new Map<string, string[]>();
  for (const segment of value.split(';').map((part) => part.trim()).filter(Boolean)) {
    const [rawName, ...sources] = segment.split(/\s+/);
    const name = rawName.toLowerCase();
    if (directives.has(name)) failures.push(`${label}: duplicate CSP directive ${name}`);
    directives.set(name, sources);
    if (!Object.hasOwn(contract, name)) failures.push(`${label}: unreviewed CSP directive ${name}`);
  }
  for (const [name, expected] of Object.entries(contract)) {
    const actual = directives.get(name);
    if (!actual || [...new Set(actual)].sort().join(' ') !== [...expected].sort().join(' ')) {
      failures.push(`${label}: ${name} must be ${expected.join(' ') || 'present without values'}`);
    }
  }
  return failures;
};

// Compares the headers a path actually receives with the contract. Extra headers
// the host adds on its own are not failures; missing or different ones are.
export const effectiveHeaderFailures = (
  label: string,
  pathname: string,
  readHeader: (name: string) => string | null | undefined
): string[] => {
  const expected = expectedHostingHeaders(pathname);
  const failures: string[] = [];
  if (expected.csp) {
    const csp = readHeader('content-security-policy');
    if (csp == null) failures.push(`${label}: missing Content-Security-Policy`);
    else failures.push(...cspFailures(label, csp, expected.csp));
  }
  for (const [name, value] of expected.headers) {
    const actual = readHeader(name);
    if (actual == null) failures.push(`${label}: missing ${name}`);
    else if (actual.trim() !== value) failures.push(`${label}: ${name} must be "${value}", found "${actual.trim()}"`);
  }
  return failures;
};

export type VercelHeaderRule = { source: string; headers: { key: string; value: string }[] };
type NormalizedHeaderRule = { route: string; headers: { key: string; value: string }[] };
type CspRule = { source: string; value: string };

// Vercel route sources use path-to-regexp. This config only needs exact paths and
// a trailing "(.*)" wildcard, so anything else is reported rather than guessed at.
const vercelSourceToRoute = (source: string): string | null => {
  const route = source.replace(/\(\.\*\)$/, '*');
  return isSupportedRoute(route) ? route : null;
};

const resolveRouteHeaders = (rules: readonly NormalizedHeaderRule[], pathname: string) => {
  const headers = new Map<string, string>();
  for (const rule of rules) {
    if (!routeCovers(rule.route, pathname)) continue;
    for (const { key, value } of rule.headers) headers.set(key.toLowerCase(), value);
  }
  return headers;
};

// Vercel applies every matching rule in order; a later rule's header replaces an
// earlier rule's header with the same name.
export const resolveVercelHeaders = (rules: readonly VercelHeaderRule[], pathname: string) => {
  const normalized: NormalizedHeaderRule[] = [];
  for (const rule of rules) {
    const route = vercelSourceToRoute(rule.source);
    if (route) normalized.push({ route, headers: rule.headers });
  }
  return resolveRouteHeaders(normalized, pathname);
};

// Publication contracts apply independently to both hosting configurations.
const validateNormalizedRules = (file: string, rules: readonly NormalizedHeaderRule[]): string[] => {
  const cspRules: CspRule[] = [];
  for (const rule of rules) {
    for (const header of rule.headers) {
      if (header.key.toLowerCase() === 'content-security-policy') {
        cspRules.push({ source: rule.route, value: header.value });
      }
    }
  }

  const ruleFailures: string[] = [];
  for (const source of Object.keys(cspContracts)) {
    const count = cspRules.filter((rule) => rule.source === source).length;
    if (count !== 1) ruleFailures.push(`${file} ${source}: expected exactly one Content-Security-Policy; found ${count}`);
  }
  for (const { source, value } of cspRules) {
    const label = `${file} ${source}`;
    const contract = Object.hasOwn(cspContracts, source) ? cspContracts[source] : undefined;
    if (!contract) {
      ruleFailures.push(`${label}: CSP route has no reviewed publication contract`);
      continue;
    }
    ruleFailures.push(...cspFailures(label, value, contract));
  }

  // Each rule can be right on its own while rule order still gives a path the
  // wrong headers, so also check what the host applies to one path per route.
  if (ruleFailures.length) return ruleFailures;

  const effectiveFailures: string[] = [];
  for (const { samplePath } of hostingHeaderRoutes) {
    const headers = resolveRouteHeaders(rules, samplePath);
    effectiveFailures.push(...effectiveHeaderFailures(
      `${file} effective headers for ${samplePath}`,
      samplePath,
      (name) => headers.get(name)
    ));
  }
  return effectiveFailures;
};

const parseHeadersFile = (file: string, source: string) => {
  const failures: string[] = [];
  const rules: NormalizedHeaderRule[] = [];
  let current: NormalizedHeaderRule | null = null;

  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      if (!isSupportedRoute(trimmed)) {
        failures.push(`${file} ${trimmed}: unsupported route pattern; use an exact path or a trailing /*`);
      }
      current = { route: trimmed, headers: [] };
      rules.push(current);
      continue;
    }
    if (!current) {
      failures.push(`${file}: header line appears before any route pattern`);
      continue;
    }
    const separator = trimmed.indexOf(':');
    if (separator <= 0) {
      failures.push(`${file} ${current.route}: malformed header line "${trimmed}"`);
      continue;
    }
    current.headers.push({
      key: trimmed.slice(0, separator).trim(),
      value: trimmed.slice(separator + 1).trim()
    });
  }

  return { failures, rules };
};

const parseVercelConfig = (file: string, source: string) => {
  let config: unknown;
  try {
    config = JSON.parse(source);
  } catch {
    return {
      failures: [`${file}: cannot read or parse security header configuration`],
      rules: [] as NormalizedHeaderRule[]
    };
  }
  if (!config || typeof config !== 'object' || !('headers' in config) || !Array.isArray(config.headers)) {
    return {
      failures: [`${file}: headers must be an array`],
      rules: [] as NormalizedHeaderRule[]
    };
  }

  const failures: string[] = [];
  const rules: NormalizedHeaderRule[] = [];
  for (const rule of config.headers) {
    if (!rule || typeof rule.source !== 'string' || !Array.isArray(rule.headers)) {
      failures.push(`${file}: each header rule must have a source and headers array`);
      continue;
    }
    const route = vercelSourceToRoute(rule.source);
    if (!route) {
      failures.push(`${file} ${rule.source}: unsupported route pattern; use an exact path or a trailing (.*)`);
    }
    const validHeaders: { key: string; value: string }[] = [];
    for (const header of rule.headers) {
      if (typeof header?.key !== 'string' || typeof header.value !== 'string') {
        failures.push(`${file} ${rule.source}: header key and value must be strings`);
      } else {
        validHeaders.push({ key: header.key, value: header.value });
      }
    }
    if (route) rules.push({ route, headers: validHeaders });
  }

  return { failures, rules };
};

export const validateHostingHeaderConfig = (
  format: HostingConfigFormat,
  source: string,
  file = format === 'headers' ? '_headers' : 'vercel.json'
): string[] => {
  const parsed = format === 'headers'
    ? parseHeadersFile(file, source)
    : parseVercelConfig(file, source);
  if (parsed.rules.length === 0 && parsed.failures.length > 0) return parsed.failures;
  return [...parsed.failures, ...validateNormalizedRules(file, parsed.rules)];
};

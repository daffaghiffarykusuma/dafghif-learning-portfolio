// Hosting Header Contract: the response headers each kind of published path must
// receive. Both hosting configurations (_headers and vercel.json) are checked
// against it before deploy, and the deployed site is checked against it after.

export type CspDirectives = Readonly<Record<string, readonly string[]>>;

type HostingHeaderRoute = Readonly<{
  // Route pattern in _headers form: an exact path, or a prefix ending in "/*".
  source: string;
  // A concrete path inside the route, used to check effective headers.
  samplePath: string;
  csp?: CspDirectives;
  // Other required headers, by lower-case name.
  headers: Readonly<Record<string, string>>;
}>;

// Ordered general to specific. A path receives every matching route's headers,
// and a later route replaces an earlier route's value for the same header.
export const hostingHeaderRoutes: readonly HostingHeaderRoute[] = Object.freeze<HostingHeaderRoute[]>([
  {
    source: '/*',
    samplePath: '/index.html',
    csp: {
      'default-src': ["'self'"],
      'script-src': ["'self'"],
      'connect-src': ["'self'"],
      'style-src': ["'self'"],
      'font-src': ["'self'"],
      'img-src': ["'self'", 'data:', 'https://cdn-images-1.medium.com', 'https://miro.medium.com'],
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
export const cspContracts: Readonly<Record<string, CspDirectives>> = Object.freeze(Object.fromEntries(
  hostingHeaderRoutes.flatMap((route) => route.csp ? [[route.source, route.csp]] : [])
));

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

export const cspFailures = (label: string, value: string, contract: CspDirectives): string[] => {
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

// Vercel route sources use path-to-regexp. This config only needs exact paths and
// a trailing "(.*)" wildcard, so anything else is reported rather than guessed at.
export const vercelSourceToRoute = (source: string): string | null => {
  const route = source.replace(/\(\.\*\)$/, '*');
  return /^\/[\w./-]*\*?$/.test(route) && !route.slice(0, -1).includes('*') ? route : null;
};

// Vercel applies every matching rule in order; a later rule's header replaces an
// earlier rule's header with the same name.
export const resolveVercelHeaders = (rules: readonly VercelHeaderRule[], pathname: string) => {
  const headers = new Map<string, string>();
  for (const rule of rules) {
    const route = vercelSourceToRoute(rule.source);
    if (!route || !routeCovers(route, pathname)) continue;
    for (const { key, value } of rule.headers) headers.set(key.toLowerCase(), value);
  }
  return headers;
};

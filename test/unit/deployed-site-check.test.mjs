import { describe, expect, test } from 'bun:test';
import { checkDeployedSite } from '../../scripts/site/deployed-site-check.ts';
import { expectedHostingHeaders } from '../../scripts/site/hosting-headers.ts';
import { projectRoot } from '../helpers/dom.mjs';

const MISSING_PATH = '/__deployed-site-check-missing__';

// Headers a correctly configured host sends for a path, from the contract itself.
const contractHeaders = (pathname) => {
  const { csp, headers } = expectedHostingHeaders(pathname);
  const result = new Headers([...headers]);
  if (csp) {
    result.set('content-security-policy', Object.entries(csp).map(([name, sources]) => [name, ...sources].join(' ')).join('; '));
  }
  return result;
};

const fakeHost = (override = () => undefined) => {
  const requests = [];
  const fetch = async (url, init) => {
    const pathname = new URL(url).pathname;
    requests.push({ pathname, init });
    const custom = await override(pathname);
    if (custom) return custom;
    const headers = contractHeaders(pathname);
    if (pathname === MISSING_PATH) {
      headers.set('content-type', 'text/html');
      return new Response('<title>Page not found</title>', { status: 404, headers });
    }
    if (pathname === '/' || pathname.endsWith('.html')) {
      headers.set('content-type', 'text/html; charset=utf-8');
      return new Response('<link href="./assets/immutable/site-abc.css"><script src="/assets/immutable/site-abc.js"></script>', { headers });
    }
    return new Response('ok', { headers });
  };
  return { fetch, requests };
};

describe('Deployed site check', () => {
  test('passes a host that serves every path with the Hosting Header Contract', async () => {
    const host = fakeHost();
    const result = await checkDeployedSite({ baseUrl: 'https://example.test', rootDir: projectRoot, fetch: host.fetch });

    expect(result.failures).toEqual([]);
    expect(result.checkedPaths).toEqual(expect.arrayContaining([
      '/', '/index.html', '/assets/immutable/site-abc.css', '/assets/immutable/site-abc.js', MISSING_PATH
    ]));
  });

  test('sends the protection bypass header and keeps a base path', async () => {
    const host = fakeHost();
    await checkDeployedSite({ baseUrl: 'https://example.test/preview', rootDir: projectRoot, protectionBypass: 'secret', fetch: host.fetch });

    expect(host.requests[0].pathname).toBe('/preview/');
    expect(host.requests.every(({ init }) => init.headers['x-vercel-protection-bypass'] === 'secret')).toBe(true);
    expect(host.requests.every(({ init }) => init.redirect === 'manual')).toBe(true);
  });

  test('reports redirects, wrong statuses, failed requests, and wrong pages', async () => {
    const host = fakeHost((pathname) => {
      if (pathname === '/contact.html') return new Response(null, { status: 302, headers: { location: 'https://vercel.com/login' } });
      if (pathname === '/blog.html') return new Response('gone', { status: 500 });
      if (pathname === '/cv/Profile.pdf') throw new Error('connection reset');
      if (pathname === '/portfolio.html') return new Response('<p>no assets</p>', { headers: contractHeaders(pathname) });
      if (pathname === MISSING_PATH) return new Response('<title>Home</title>', { status: 404, headers: contractHeaders(pathname) });
      return undefined;
    });
    const result = await checkDeployedSite({ baseUrl: 'https://example.test', rootDir: projectRoot, fetch: host.fetch });

    expect(result.failures).toEqual(expect.arrayContaining([
      '/contact.html: redirected to https://vercel.com/login; is deployment protection on?',
      '/blog.html: expected HTTP 200, received 500',
      '/cv/Profile.pdf: request failed (connection reset)',
      '/portfolio.html: expected an HTML content type',
      `${MISSING_PATH}: expected the site's not-found page`
    ]));
  });

  test('reports missing and changed headers, and pages without immutable assets', async () => {
    const host = fakeHost((pathname) => {
      if (pathname.startsWith('/assets/pdf/portfolio/')) {
        const headers = contractHeaders('/index.html');
        headers.delete('x-content-type-options');
        return new Response('pdf', { headers });
      }
      if (pathname === '/' || pathname.endsWith('.html') && !pathname.startsWith('/assets/')) {
        return new Response('<p>plain</p>', { headers: { ...Object.fromEntries(contractHeaders(pathname)), 'content-type': 'text/html' } });
      }
      return undefined;
    });
    const result = await checkDeployedSite({ baseUrl: 'https://example.test', rootDir: projectRoot, fetch: host.fetch });

    expect(result.failures).toEqual(expect.arrayContaining([
      '/: pages reference no assets/immutable/ files',
      "/assets/pdf/portfolio/adaptive_communication_1.pdf: default-src must be 'none'",
      '/assets/pdf/portfolio/adaptive_communication_1.pdf: missing x-content-type-options',
      '/assets/pdf/portfolio/adaptive_communication_1.pdf: referrer-policy must be "no-referrer", found "strict-origin-when-cross-origin"'
    ]));

    const noCsp = fakeHost((pathname) => pathname === '/index.html'
      ? new Response('', { headers: { 'content-type': 'text/html' } })
      : undefined);
    const bare = await checkDeployedSite({ baseUrl: 'https://example.test', rootDir: projectRoot, fetch: noCsp.fetch });
    expect(bare.failures).toEqual(expect.arrayContaining([
      '/index.html: missing Content-Security-Policy',
      '/index.html: missing strict-transport-security'
    ]));
  });
});

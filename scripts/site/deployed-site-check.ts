import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { effectiveHeaderFailures } from './hosting-headers.ts';
import { createShippedArtifactPolicy } from './shipped-artifact-policy.ts';

export type DeployedSiteCheckOptions = {
  baseUrl: string;
  rootDir?: string;
  // Sent as x-vercel-protection-bypass so protected preview deployments can be checked.
  protectionBypass?: string;
  fetch?: typeof fetch;
};

export type DeployedSiteCheckResult = { failures: string[]; checkedPaths: string[] };

const MISSING_PATH = '/__deployed-site-check-missing__';

// Checks a deployed copy of the site: every page and production probe is served,
// and each kind of path receives the Hosting Header Contract headers. Local
// previews cannot prove this because they do not apply the host's header rules.
export const checkDeployedSite = async ({
  baseUrl,
  rootDir = process.cwd(),
  protectionBypass,
  fetch: fetchImpl = fetch
}: DeployedSiteCheckOptions): Promise<DeployedSiteCheckResult> => {
  const failures: string[] = [];
  const checkedPaths: string[] = [];
  const base = new URL(baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
  const requestHeaders: Record<string, string> = protectionBypass
    ? { 'x-vercel-protection-bypass': protectionBypass }
    : {};

  const get = async (pathname: string, { expectStatus = 200, readBody = false } = {}) => {
    checkedPaths.push(pathname);
    let response: Response;
    try {
      response = await fetchImpl(new URL(pathname.slice(1), base), { headers: requestHeaders, redirect: 'manual' });
    } catch (error) {
      failures.push(`${pathname}: request failed (${(error as Error).message})`);
      return null;
    }
    const body = readBody ? await response.text() : (await response.body?.cancel(), '');
    if (response.status >= 300 && response.status < 400) {
      failures.push(`${pathname}: redirected to ${response.headers.get('location') ?? 'an unknown location'}; is deployment protection on?`);
      return null;
    }
    if (response.status !== expectStatus) {
      failures.push(`${pathname}: expected HTTP ${expectStatus}, received ${response.status}`);
      return null;
    }
    return { response, body };
  };

  const checkHeaders = (pathname: string, response: Response) => {
    failures.push(...effectiveHeaderFailures(pathname, pathname, (name) => response.headers.get(name)));
  };

  const rootPages = (await readdir(rootDir))
    .filter((file) => file.endsWith('.html') && file !== '404.html')
    .sort();
  const immutableAssets = new Set<string>();
  for (const page of ['/', ...rootPages.map((file) => `/${file}`)]) {
    const result = await get(page, { readBody: true });
    if (!result) continue;
    checkHeaders(page, result.response);
    if (!result.response.headers.get('content-type')?.includes('text/html')) {
      failures.push(`${page}: expected an HTML content type`);
    }
    for (const match of result.body.matchAll(/["'](?:\.?\/)?(assets\/immutable\/[^"'?#]+)/g)) {
      immutableAssets.add(`/${match[1]}`);
    }
  }

  // One immutable asset per type is enough to prove the cache rule applies.
  const immutableSamples = ['.css', '.js'].flatMap((ext) => {
    const sample = [...immutableAssets].sort().find((asset) => asset.endsWith(ext));
    return sample ? [sample] : [];
  });
  if (!immutableSamples.length) failures.push('/: pages reference no assets/immutable/ files');

  const viewers = (await readdir(path.join(rootDir, 'assets/portfolio-viewers')))
    .filter((file) => file.endsWith('.html'))
    .sort();
  const probes = createShippedArtifactPolicy({ rootDir })
    .productionProbeFacts()
    .map((probe) => probe.requestPath)
    .filter((requestPath) => !rootPages.includes(requestPath.slice(1)));

  for (const pathname of [
    ...immutableSamples,
    ...(viewers[0] ? [`/assets/portfolio-viewers/${viewers[0]}`] : []),
    ...probes
  ]) {
    const result = await get(pathname);
    if (result) checkHeaders(pathname, result.response);
  }

  const missing = await get(MISSING_PATH, { expectStatus: 404, readBody: true });
  if (missing) {
    checkHeaders(MISSING_PATH, missing.response);
    if (!/<title>[^<]*not found/i.test(missing.body)) failures.push(`${MISSING_PATH}: expected the site's not-found page`);
  }

  return { failures, checkedPaths };
};

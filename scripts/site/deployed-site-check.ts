import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { effectiveHeaderFailures } from './hosting-headers.ts';
import { createShippedArtifactPolicy } from './shipped-artifact-policy.ts';

export type DeployedSiteCheckOptions = { baseUrl: string; rootDir?: string; protectionBypass?: string; fetch?: typeof fetch };
export type DeployedSiteCheckResult = { failures: string[]; checkedPaths: string[] };

const MISSING_PATH = '/__deployed-site-check-missing__';

export const checkDeployedSite = async ({
  baseUrl, rootDir = process.cwd(), protectionBypass, fetch: fetchImpl = fetch
}: DeployedSiteCheckOptions): Promise<DeployedSiteCheckResult> => {
  const failures: string[] = [], checkedPaths: string[] = [];
  const base = new URL(baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
  const reqHeaders: Record<string, string> = protectionBypass ? { 'x-vercel-protection-bypass': protectionBypass } : {};

  const get = async (pathname: string, { expectStatus = 200, readBody = false } = {}) => {
    checkedPaths.push(pathname);
    let response: Response;
    try { response = await fetchImpl(new URL(pathname.slice(1), base), { headers: reqHeaders, redirect: 'manual' }); }
    catch (e) { failures.push(`${pathname}: request failed (${(e as Error).message})`); return null; }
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
  const checkHeaders = (p: string, r: Response) => failures.push(...effectiveHeaderFailures(p, p, (n) => r.headers.get(n)));

  const [rootEntries, viewerEntries] = await Promise.all([
    readdir(rootDir),
    readdir(path.join(rootDir, 'assets/portfolio-viewers'))
  ]);
  const rootPages = rootEntries.filter((f) => f.endsWith('.html') && f !== '404.html').sort();
  const pagePaths = ['/', ...rootPages.map((f) => `/${f}`)];
  const pageResults = await Promise.all(pagePaths.map((p) => get(p, { readBody: true })));
  const immutableAssets = new Set<string>();
  pagePaths.forEach((p, i) => {
    const res = pageResults[i];
    if (!res) return;
    checkHeaders(p, res.response);
    if (!res.response.headers.get('content-type')?.includes('text/html')) failures.push(`${p}: expected an HTML content type`);
    for (const m of res.body.matchAll(/["'](?:\.?\/)?(assets\/immutable\/[^"'?#]+)/g)) immutableAssets.add(`/${m[1]}`);
  });

  const sortedImmutable = [...immutableAssets].sort();
  const immutableSamples = ['.css', '.js'].flatMap((ext) => {
    const sample = sortedImmutable.find((a) => a.endsWith(ext));
    return sample ? [sample] : [];
  });
  if (!immutableSamples.length) failures.push('/: pages reference no assets/immutable/ files');

  const viewers = viewerEntries.filter((f) => f.endsWith('.html')).sort();
  const rootSet = new Set(rootPages);
  const probes = createShippedArtifactPolicy({ rootDir }).productionProbeFacts()
    .map((p) => p.requestPath).filter((p) => !rootSet.has(p.slice(1)));
  const assetPaths = [...immutableSamples, ...(viewers[0] ? [`/assets/portfolio-viewers/${viewers[0]}`] : []), ...probes];
  const [assetResults, missing] = await Promise.all([
    Promise.all(assetPaths.map((p) => get(p))),
    get(MISSING_PATH, { expectStatus: 404, readBody: true })
  ]);
  assetPaths.forEach((p, i) => { if (assetResults[i]) checkHeaders(p, assetResults[i]!.response); });
  if (missing) {
    checkHeaders(MISSING_PATH, missing.response);
    if (!/<title>[^<]*not found/i.test(missing.body)) failures.push(`${MISSING_PATH}: expected the site's not-found page`);
  }
  return { failures, checkedPaths };
};

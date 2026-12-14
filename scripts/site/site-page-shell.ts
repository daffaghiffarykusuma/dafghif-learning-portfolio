import { renderArtifactPreviewModal } from '../../src/site/artifact-preview-policy.ts';
import { ENGAGEMENT_INQUIRY_PAGE } from '../../src/site/engagement-inquiry-journey.ts';
import { createSitePageIdentity, isSitePageKind, type PageIdentity } from '../../src/site/site-page-identity.ts';

export type MetadataLink = { href: string; rel: string; title: string; type: string };
export type SkipLink = { href: string; label: string };
export type PreloadImage = { href: string; media?: string };
export type ClosingInvitation = { heading: string; body: string; label: string; href?: string };
export type SitePageSource = { pagePath: string; source: string };
export type SitePage = {
  identity: PageIdentity; title: string; description: string; content: string;
  keywords?: string; bodyClass?: string; preloadImages?: readonly PreloadImage[];
  preconnectOrigins?: readonly string[]; metadataLinks?: readonly MetadataLink[];
  skipLinks?: readonly SkipLink[]; artifactPreview?: boolean;
  closingInvitation?: ClosingInvitation; rootRelative?: boolean; noindex?: boolean;
};

export const SITE_NAVIGATION = Object.freeze([
  Object.freeze({ href: 'index.html', label: 'Home' }),
  Object.freeze({ href: 'portfolio.html', label: 'Portfolio' }),
  Object.freeze({ href: 'case-studies.html', label: 'Case Studies' }),
  Object.freeze({ href: 'blog.html', label: 'Blog' }),
  Object.freeze({ href: ENGAGEMENT_INQUIRY_PAGE, label: 'Contact' })
]);
const FOOTER_LINKS = [
  ['portfolio.html', 'Portfolio', false], ['case-studies.html', 'Case studies', false],
  ['cv/Profile.pdf', 'CV (PDF)', false], ['https://www.linkedin.com/in/daffa-ghiffary-kusuma', 'LinkedIn', true]
] as const;
export const SITE_FONT_PRELOADS = Object.freeze(['src/fonts/lexend-core.woff2', 'src/fonts/lexend-exa-core.woff2']);
export const PORTFOLIO_AI_CONTEXT_METADATA_LINK: Readonly<MetadataLink> = Object.freeze({
  href: 'assets/data/portfolio-ai-context.json', rel: 'alternate', title: 'Portfolio AI Context', type: 'application/json'
});

const HTML_ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const ESCAPE_RE = /[&<>"']/;
export const escapeHtml = (value: unknown = '') => {
  const s = typeof value === 'string' ? value : (typeof value === 'number' || typeof value === 'boolean' ? String(value) : '');
  return ESCAPE_RE.test(s) ? s.replace(/[&<>"']/g, (ch) => HTML_ENTITIES[ch]) : s;
};

const attrs = (entries: readonly (readonly [string, string | undefined])[]) =>
  entries.filter(([, v]) => v).map(([k, v]) => `${k}="${escapeHtml(v)}"`).join(' ');

export const renderSitePage = (page: SitePage) => {
  const { identity: id } = page;
  const head = [
    '<meta charset="UTF-8">',
    ...(page.rootRelative ? ['<base href="/">'] : []),
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    ...(page.noindex ? ['<meta name="robots" content="noindex">'] : []),
    `<title>${escapeHtml(page.title)}</title>`,
    `<meta name="description" content="${escapeHtml(page.description)}">`,
    ...(page.keywords ? [`<meta name="keywords" content="${escapeHtml(page.keywords)}">`] : []),
    '<link rel="icon" href="favicon.ico" sizes="any">',
    '<link rel="icon" type="image/png" sizes="32x32" href="favicon-32.png">',
    '<link rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon.png">',
    ...SITE_FONT_PRELOADS.map((href) => `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin>`),
    '<link rel="stylesheet" href="src/styles/site.css">',
    ...(page.preconnectOrigins || []).map((o) => `<link rel="preconnect" href="${escapeHtml(o)}">`),
    ...(page.preloadImages || []).map(({ href, media }) =>
      `<link ${attrs([['rel', 'preload'], ['as', 'image'], ['href', href], ['fetchpriority', 'high'], ['media', media]])}>`),
    ...(page.metadataLinks || []).map(({ href, rel, title, type }) =>
      `<link ${attrs([['href', href], ['rel', rel], ['title', title], ['type', type]])}>`)
  ].join('\n  ');
  const skipLinks = [{ href: '#main-content', label: 'Skip to main content' }, ...(page.skipLinks || [])];
  const inv = page.closingInvitation;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  ${head}
</head>
<body ${attrs([['class', page.bodyClass], ['data-page-kind', id.kind], ['data-page-path', id.pagePath], ['data-navigation-page', id.navigationPage]])}>
  ${skipLinks.map(({ href, label }) => `<a href="${escapeHtml(href)}" class="skip-nav">${escapeHtml(label)}</a>`).join('\n  ')}
  <header>
    <div class="container">
      <div class="header-main">
        <div class="logo">
          <a href="index.html"><span class="site-title">Daffa Ghiffary Kusuma</span></a>
        </div>
        <button type="button" class="menu-toggle" aria-label="Toggle navigation menu" aria-expanded="false">
          <span class="menu-icon"></span>
        </button>
      </div>
      <nav>
        <ul>
          ${SITE_NAVIGATION.map(({ href, label }) => `<li${href === id.navigationPage ? ' class="current"' : ''}><a href="${href}">${label}</a></li>`).join('\n          ')}
        </ul>
        <a href="${ENGAGEMENT_INQUIRY_PAGE}" class="header-cta">Get in touch</a>
      </nav>
    </div>
  </header>
  ${page.content.trim()}
  ${page.artifactPreview ? `${renderArtifactPreviewModal()}\n  ` : ''}<footer>
    <div class="container">${inv ? `
      <div class="footer-cta">
        <div class="footer-cta-copy">
          <h2>${escapeHtml(inv.heading)}</h2>
          <p>${escapeHtml(inv.body)}</p>
        </div>
        <a href="${escapeHtml(inv.href || ENGAGEMENT_INQUIRY_PAGE)}" class="cta-button">${escapeHtml(inv.label)}</a>
      </div>` : ''}
      <div class="footer-meta">
        <p>&copy; <span id="current-year"></span> Daffa Ghiffary Kusuma. All Rights Reserved.</p>
        <ul class="footer-links" aria-label="More from Daffa">
          ${FOOTER_LINKS.map(([href, label, ext]) => `<li><a href="${href}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>${label}</a></li>`).join('\n          ')}
        </ul>
      </div>
    </div>
  </footer>
  <script type="module" src="src/script.ts"></script>
</body>
</html>
`;
};

const FRONT_MATTER = /^\s*<!--site-page\s*([\s\S]*?)-->\s*/;
const ALLOWED_KEYS = new Set([
  'kind', 'navigationPage', 'title', 'description', 'keywords', 'bodyClass',
  'preloadImages', 'preconnectOrigins', 'metadataLinks', 'skipLinks',
  'artifactPreview', 'closingInvitation', 'rootRelative', 'noindex'
]);
const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

export const parseSitePageSource = ({ pagePath, source }: SitePageSource): SitePage => {
  const fail = (msg: string): never => { throw new Error(`${pagePath}: ${msg}`); };
  const text = source.replace(/\r\n/g, '\n');
  const match = text.match(FRONT_MATTER);
  if (!match) fail('Site Page Source must start with a <!--site-page {…} --> front matter comment');
  let fm: unknown;
  try { fm = JSON.parse(match![1]); } catch (e) { fail(`Site Page Source front matter is not valid JSON (${(e as Error).message})`); }
  if (!isObj(fm)) fail('Site Page Source front matter must be an object');
  const unknown = Object.keys(fm as Record<string, unknown>).filter((k) => !ALLOWED_KEYS.has(k));
  if (unknown.length) fail(`unknown Site Page Source field(s): ${unknown.join(', ')}`);
  const meta = fm as Record<string, unknown>;
  if (!isSitePageKind(meta.kind)) fail(`Site Page Source kind "${String(meta.kind)}" is not a Site Page Identity kind`);
  if (!isStr(meta.title) || !meta.title.trim()) fail('Site Page Source is missing title');
  if (!isStr(meta.description) || !meta.description.trim()) fail('Site Page Source is missing description');
  for (const k of ['keywords', 'bodyClass', 'navigationPage'] as const)
    if (meta[k] !== undefined && !isStr(meta[k])) fail(`Site Page Source ${k} must be a string`);
  for (const k of ['artifactPreview', 'rootRelative', 'noindex'] as const)
    if (meta[k] !== undefined && typeof meta[k] !== 'boolean') fail(`Site Page Source ${k} must be a boolean`);
  for (const k of ['preloadImages', 'preconnectOrigins', 'metadataLinks', 'skipLinks'] as const)
    if (meta[k] !== undefined && !Array.isArray(meta[k])) fail(`Site Page Source ${k} must be an array`);
  if (meta.closingInvitation !== undefined && !isObj(meta.closingInvitation)) fail('Site Page Source closingInvitation must be an object');
  return {
    ...(meta as Omit<SitePage, 'identity' | 'content'>),
    identity: createSitePageIdentity({ kind: meta.kind as Parameters<typeof createSitePageIdentity>[0]['kind'], pagePath, navigationPage: meta.navigationPage as string | undefined }),
    title: meta.title as string, description: meta.description as string, content: text.slice(match![0].length)
  };
};

export const renderSitePageSource = (pageSource: SitePageSource) => renderSitePage(parseSitePageSource(pageSource));

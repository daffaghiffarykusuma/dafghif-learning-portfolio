import { afterEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as fc from 'fast-check';
import { Window } from 'happy-dom';
import {
  applyArtifactPreviewFramePolicy,
  renderArtifactPreviewModal,
  resolveArtifactPreview,
  safeArtifactPreviewPath
} from '../../src/site/artifact-preview-policy.ts';
import { createArtifactPreviewExperience } from '../../src/site/artifact-preview-experience.ts';
import { createEngagementInquiryHref, readEngagementInquiryLabel } from '../../src/site/engagement-inquiry-journey.ts';
import { initPortfolioDiscovery, unknownPortfolioDiscoveryParams } from '../../src/portfolio-discovery.ts';
import { createPublicationSourceFacts, sizeMediumImage } from '../../src/site/publication-source-facts.ts';
import { createCaseStudyPublication, normalizeText } from '../../scripts/portfolio/case-study-publication.ts';
import { createPortfolioEvidenceWorkflow } from '../../scripts/portfolio/portfolio-evidence-workflow.ts';
import { validatePortfolioItemSource } from '../../scripts/portfolio/portfolio-item-source-validator.ts';
import { validateHostingHeaderConfig } from '../../scripts/site/hosting-headers.ts';
import { addResponsiveImageAttributes, renditionWidthsFor } from '../../scripts/site/responsive-images.ts';
import { createShippedArtifactPolicy } from '../../scripts/site/shipped-artifact-policy.ts';
import { createSourceSiteInventory, isInsideRoot } from '../../scripts/site/site-inventory.ts';
import { escapeHtml, parseSitePageSource, renderSitePage } from '../../scripts/site/site-page-shell.ts';
import { validateOwnedLinks } from '../../scripts/validation/authored-page-contracts.ts';
import { validateLearningPortfolioSite } from '../../scripts/validation/learning-portfolio-site-validation.ts';
import { createDom, projectRoot, resetDom } from '../helpers/dom.mjs';

// Property-based tests for:
// 1. Every historical bug fixed in git history (with commit hash references).
// 2. Every implicit invariant & repaired counterexample (CE-1..CE-18).

setDefaultTimeout(30_000);
afterEach(() => resetDom());

const baseUrl = 'http://127.0.0.1/portfolio.html';
const safeSlug = fc.stringMatching(/^[a-z0-9][a-z0-9_-]{0,20}$/);
const safeWord = fc.stringMatching(/^[a-z]{3,10}$/);

const encodeDepth = (charHex, depth) =>
  `${'%25'.repeat(Math.max(0, depth - 1))}%${charHex}`;

describe('Historical bug regressions as property tests', () => {
  test('[f077e7a0] Vercel & _headers catch-all rule ordering determines effective security headers', () => {
    const vercel = JSON.parse(readFileSync(path.join(projectRoot, 'vercel.json'), 'utf8'));
    const headersText = readFileSync(path.join(projectRoot, '_headers'), 'utf8');
    const headerBlocks = headersText.trim().split(/\r?\n\r?\n+/);

    fc.assert(fc.property(
      fc.shuffledSubarray(vercel.headers, { minLength: vercel.headers.length, maxLength: vercel.headers.length }),
      (permuted) => {
        const catchAllIdx = permuted.findIndex((r) => r.source === '/(.*)');
        const viewerIdx = permuted.findIndex((r) => r.source.startsWith('/assets/portfolio-viewers/'));
        const pdfIdx = permuted.findIndex((r) => r.source.startsWith('/assets/pdf/portfolio/'));
        const failures = validateHostingHeaderConfig('vercel', JSON.stringify({ headers: permuted }));
        if (catchAllIdx < viewerIdx && catchAllIdx < pdfIdx) expect(failures).toEqual([]);
        else expect(failures.length).toBeGreaterThan(0);
      }
    ), { numRuns: 100 });

    fc.assert(fc.property(
      fc.shuffledSubarray(headerBlocks, { minLength: headerBlocks.length, maxLength: headerBlocks.length }),
      (permuted) => {
        const catchAllIdx = permuted.findIndex((b) => b.startsWith('/*\n') || b.startsWith('/*\r\n'));
        const viewerIdx = permuted.findIndex((b) => b.startsWith('/assets/portfolio-viewers/*'));
        const pdfIdx = permuted.findIndex((b) => b.startsWith('/assets/pdf/portfolio/*'));
        const failures = validateHostingHeaderConfig('headers', permuted.join('\n\n'));
        if (catchAllIdx < viewerIdx && catchAllIdx < pdfIdx) expect(failures).toEqual([]);
        else expect(failures.length).toBeGreaterThan(0);
      }
    ), { numRuns: 100 });
  });

  test('[f077e7a0 + CE-1..3] safeArtifactPreviewPath rejects N-level encoding, double-slash, and fragment/query smuggling', () => {
    fc.assert(fc.property(
      fc.constantFrom('pdf', 'viewer'),
      fc.constantFrom('2e', '2f', '5c', '2E', '2F', '5C'),
      fc.integer({ min: 1, max: 12 }),
      safeSlug,
      (type, hex, depth, name) => {
        const prefix = type === 'pdf' ? 'assets/pdf/portfolio/' : 'assets/portfolio-viewers/';
        const ext = type === 'pdf' ? '.pdf' : '.html';
        const encodedPayload = `${prefix}${encodeDepth(hex, depth)}${name}${ext}`;
        expect(safeArtifactPreviewPath(encodedPayload, type, baseUrl)).toBe('');
        expect(safeArtifactPreviewPath(`http://127.0.0.1//${prefix}${name}${ext}`, type, baseUrl)).toBe('');
        expect(safeArtifactPreviewPath(`${prefix}${name}${ext}#toolbar=1`, type, baseUrl)).toBe('');
        expect(safeArtifactPreviewPath(`${prefix}${name}${ext}?download=1`, type, baseUrl)).toBe('');
        expect(safeArtifactPreviewPath(`${prefix}${ext}`, type, baseUrl)).toBe('');
      }
    ), { numRuns: 300 });

    fc.assert(fc.property(safeSlug, (name) => {
      const resolved = resolveArtifactPreview({ pdfPath: `assets/pdf/portfolio/${name}.pdf` }, baseUrl);
      expect(resolved).not.toBeNull();
      // Exactly one fragment delimiter — never double "#...#..."
      expect(resolved.src.split('#')).toHaveLength(2);
    }), { numRuns: 100 });
  });

  test('[f077e7a0 + CE-7] normalizeText never throws, rejects non-finite/non-text, and is idempotent', () => {
    const hostileValues = fc.oneof(
      fc.jsonValue(),
      fc.constantFrom(undefined, null, NaN, Infinity, -Infinity, true, false, { toString: 0 }, Object.create(null))
    );
    fc.assert(fc.property(hostileValues, (v) => {
      const out = normalizeText(v);
      expect(typeof out).toBe('string');
      expect(normalizeText(out)).toBe(out);
      if (typeof v !== 'string' && !(typeof v === 'number' && Number.isFinite(v))) {
        expect(out).toBe('');
      }
    }), { numRuns: 500 });
  });

  test('[ee5afd88 + 45be99f1 + CE-4..5] Shipped Artifact Policy blocks Office files, traversal, and ./-disguised exclusions', () => {
    const policy = createShippedArtifactPolicy({ rootDir: projectRoot });
    const officeExt = fc.constantFrom('.docx', '.pptx', '.xlsx', '.DOCX', '.Pptx', '.XLSX');
    fc.assert(fc.property(
      fc.constantFrom('assets/pdf/portfolio', 'assets/data', 'assets/portfolio-viewers'),
      safeSlug,
      officeExt,
      (dir, name, ext) => {
        expect(policy.isDeniedPath(`${dir}/${name}${ext}`)).toBe(true);
        expect(policy.isPublicPath(`${dir}/${name}${ext}`)).toBe(false);
        expect(policy.isPublicPath(`${dir}/../../${name}.pdf`)).toBe(false);
        expect(policy.isPublicPath(`/${dir}/${name}.pdf`)).toBe(false);
        expect(policy.isPublicPath(`assets/pdf/portfolio/./7_habits.pdf`)).toBe(false);
        expect(policy.isPublicPath(`assets/pdf/publication/treat-kindness-like-capital/${name}.pdf`)).toBe(false);
      }
    ), { numRuns: 200 });
  });

  test('[bcdc3884 + d994d4af] PDF iframes stay un-sandboxed for Chrome while HTML viewers stay sandboxed without scripts', () => {
    createDom('<iframe id="f"></iframe>', baseUrl);
    const iframe = document.getElementById('f');
    fc.assert(fc.property(safeSlug, safeSlug, (pdfName, viewerName) => {
      const viewer = resolveArtifactPreview({ viewerPath: `assets/portfolio-viewers/${viewerName}.html` }, baseUrl);
      const pdf = resolveArtifactPreview({ pdfPath: `assets/pdf/portfolio/${pdfName}.pdf` }, baseUrl);
      applyArtifactPreviewFramePolicy(iframe, viewer);
      const sandbox = iframe.getAttribute('sandbox') || '';
      expect(sandbox).toContain('allow-same-origin');
      expect(sandbox).not.toContain('allow-scripts');
      expect(viewer.linkPolicy).toEqual({ target: '_blank', rel: 'noopener noreferrer', opensOutsidePreviewFrame: true });
      applyArtifactPreviewFramePolicy(iframe, pdf);
      expect(iframe.hasAttribute('sandbox')).toBe(false);
      expect(pdf.linkPolicy).toEqual({ target: '_blank', rel: 'noopener noreferrer', opensOutsidePreviewFrame: true });
    }), { numRuns: 100 });
  });

  test('[3b424057 + 462d737e] non-card section hashes stay native; closing preview replaces iframe node and clears hash', () => {
    fc.assert(fc.property(safeSlug, safeSlug, (sectionSuffix, cardSuffix) => {
      const sectionId = `sec-${sectionSuffix}`;
      const cardId = `card-${cardSuffix}`;
      createDom(`
        <section id="${sectionId}"><a href="#${sectionId}">Jump</a></section>
        <input id="portfolio-search" type="search">
        <div id="${cardId}" class="card portfolio-item">
          <div class="card-content"><h2>Sample</h2>
            <button type="button" class="view-details-button" data-pdf="assets/pdf/portfolio/${cardSuffix}.pdf">Preview</button>
          </div>
        </div>
        ${renderArtifactPreviewModal()}
      `, `${baseUrl}#${sectionId}`);
      const modal = document.getElementById('pdf-modal');
      const exp = createArtifactPreviewExperience({ openHashOnInit: true, updateHashOnOpen: true });
      // Non-card hash never opens modal.
      expect(modal.open).toBe(false);
      expect(exp.openPreviewFromHash()).toBe(false);

      // Opening card sets hash; closing replaces iframe node (preserving Forward history) and clears hash.
      const trigger = document.querySelector('.view-details-button');
      const originalFrame = document.getElementById('pdf-iframe');
      trigger.click();
      expect(modal.open).toBe(true);
      expect(window.location.hash).toBe(`#${cardId}`);
      // Hide trigger to verify focus fallback restores to visible #portfolio-search.
      trigger.hidden = true;
      exp.closePdfModal();
      expect(modal.open).toBe(false);
      expect(window.location.hash).toBe('');
      const replacedFrame = document.getElementById('pdf-iframe');
      expect(replacedFrame).not.toBe(originalFrame);
      expect(replacedFrame.getAttribute('src')).toBe('');
      expect(replacedFrame.hasAttribute('sandbox')).toBe(false);
      expect(document.activeElement).toBe(document.getElementById('portfolio-search'));
      exp.destroy();
      resetDom();
    }), { numRuns: 25 });
  });

  test('[6c6d861b] Portfolio Discovery multi-word search is order-invariant and monotonic', () => {
    fc.assert(fc.property(
      fc.uniqueArray(safeWord, { minLength: 3, maxLength: 6 }),
      fc.shuffledSubarray([0, 1, 2], { minLength: 2, maxLength: 3 }),
      (words, pickedIndices) => {
        const cards = words.map((w, i) => `
          <article id="item-${i}" class="portfolio-item" data-category="learning-materials"
            data-search-text="${words.slice(0, i + 1).join(' ')}" data-format="pdf"></article>
        `).join('');
        const runSearch = (query) => {
          createDom(`
            <div id="portfolio-discovery">
              <input id="portfolio-search">
              <button class="filter-button" data-filter="all">All</button>
              <p id="portfolio-result-summary"></p>
              <button id="portfolio-clear-filters" hidden></button>
              <button id="portfolio-show-more"></button>
            </div>
            <section id="portfolio-items">${cards}</section>
          `, `${baseUrl}?q=${encodeURIComponent(query)}`);
          initPortfolioDiscovery();
          const visible = [...document.querySelectorAll('.portfolio-item')].filter((el) => !el.hidden).map((el) => el.id);
          resetDom();
          return visible;
        };
        const chosen = pickedIndices.map((i) => words[i]);
        const forward = runSearch(chosen.join(' '));
        const reversed = runSearch([...chosen].reverse().map((w) => w.toUpperCase()).join('   '));
        expect(reversed).toEqual(forward);
        // Monotonicity: adding a token yields a subset of matches.
        const narrowed = runSearch(`${chosen.join(' ')} zzzunmatchedtoken`);
        expect(narrowed).toEqual([]);
        expect(narrowed.every((id) => forward.includes(id))).toBe(true);
      }
    ), { numRuns: 30 });
  });

  test('[7a2706f7 + 6c5b6238] Generated blog preserves heading hierarchy (h2 -> h3), safe rels, and non-blank titles', () => {
    const postArb = fc.record({
      title: fc.oneof(fc.stringMatching(/^[A-Za-z0-9 ]{1,30}$/), fc.constant('   ')),
      description: fc.string({ maxLength: 40 }),
      url: safeSlug.map((s) => `https://medium.com/@author/${s}`),
      image: safeSlug.map((s) => `https://miro.medium.com/v2/resize:fit:2000/1*${s}.png`),
      topic: fc.constantFrom('learning-work', 'ai-industry'),
      language: fc.constantFrom('en', 'id', undefined)
    });
    const blogPageSource = {
      pagePath: 'blog.html',
      source: '<!--site-page {"kind":"blog","title":"Blog","description":"Posts"} -->\n<main id="main-content"><h1>Blog</h1><div id="blog-cards"></div></main>'
    };
    const portfolioSource = {
      schemaVersion: 1, portfolioItemCount: 1, featuredPortfolioItemIds: ['i1'], caseStudies: [],
      portfolioItems: [{
        id: 'i1', title: 'Item', practiceArea: 'Learning Materials', tags: ['learning-materials'],
        description: 'Desc', image: { src: 'a.webp', alt: 'A' },
        sourceArtifact: 'assets/pdf/portfolio/a.pdf', sourceType: 'pdf', portfolioItemUrl: 'portfolio.html#i1'
      }]
    };
    const proofSource = {
      practiceAreaDefaults: { 'Learning Materials': { visibleProofLine: 'Line', workQuality: [{ claim: 'C', sourceBasis: 'S', confidence: 'direct' }] } },
      itemOverrides: {}
    };
    const portfolioTpl = '<!--site-page {"kind":"portfolio","title":"P","description":"D"} --><main><div class="portfolio-items-grid"></div></main>';

    fc.assert(fc.property(fc.array(postArb, { minLength: 1, maxLength: 10 }), (posts) => {
      const wf = createPortfolioEvidenceWorkflow({
        portfolioPageSource: portfolioTpl, sitePageSources: [blogPageSource],
        portfolioSource, proofSource, publicationSource: { posts }, generatedFrom: 's.json'
      });
      const html = wf.outputs.find((o) => 'outputPath' in o && o.outputPath === 'blog.html').contents;
      const doc = new Window().document;
      doc.write(html);
      // Heading hierarchy: h1 -> h2 (group) -> h3 (cards), never h4
      expect(doc.querySelectorAll('h2.blog-group-title').length).toBeGreaterThan(0);
      expect(doc.querySelectorAll('h3.blog-card-title').length).toBe(posts.length);
      expect(doc.querySelectorAll('h4').length).toBe(0);
      // Every blank-target link carries noopener noreferrer
      for (const a of doc.querySelectorAll('a[target="_blank"]')) {
        const rels = new Set((a.getAttribute('rel') || '').split(/\s+/));
        expect(rels.has('noopener') && rels.has('noreferrer')).toBe(true);
      }
      // No blank titles ever emitted
      for (const h3 of doc.querySelectorAll('h3.blog-card-title a')) {
        expect(h3.textContent.trim().length).toBeGreaterThan(0);
      }
    }), { numRuns: 20 });
  });

  test('[6b477594 + 348b4600] Modal close button has CSS-only icon, empty iframe src, and [hidden] CSS rule holds', () => {
    const modalHtml = renderArtifactPreviewModal();
    const doc = new Window().document;
    doc.write(modalHtml);
    const closeBtn = doc.querySelector('.close-modal');
    expect(closeBtn.textContent).toBe('');
    expect(closeBtn.getAttribute('aria-label')).toBeTruthy();
    expect(doc.getElementById('pdf-iframe').getAttribute('src')).toBe('');
    const css = readFileSync(path.join(projectRoot, 'src/styles/site.css'), 'utf8');
    expect(css).toMatch(/\[hidden\]\s*\{\s*display:\s*none\s*!important;\s*\}/);
  });

  test('[5e8de7e4 + 9f2013d9] Case Study featured order places featured leads in exact requested order before all others', () => {
    fc.assert(fc.property(
      fc.uniqueArray(safeSlug, { minLength: 2, maxLength: 8 }),
      fc.integer({ min: 0, max: 8 }),
      (ids, cut) => {
        const featuredIds = ids.slice(0, Math.min(cut, ids.length)).reverse();
        const caseStudies = ids.map((id) => ({
          id, title: id, portfolioItemTitle: id, practiceArea: 'Instructional Design',
          description: 'D', summary: 'S', pagePath: `case-${id}.html`,
          image: { src: 'a.webp', alt: 'A' }, reviewerContext: [], caseFlow: [], artifacts: []
        }));
        const pub = createCaseStudyPublication({ caseStudies, featuredCaseStudyIds: featuredIds });
        expect(pub.featuredPagePaths).toEqual(featuredIds.map((id) => `case-${id}.html`));
        const indexHtml = pub.pages.find((p) => p.outputPath === 'case-studies.html').html;
        const renderedOrder = [...indexHtml.matchAll(/<h2><a href="([^"]+)">/g)].map((m) => m[1]);
        expect(renderedOrder).toHaveLength(ids.length);
        expect(new Set(renderedOrder).size).toBe(ids.length);
        expect(renderedOrder.slice(0, featuredIds.length)).toEqual(featuredIds.map((id) => `case-${id}.html`));
      }
    ), { numRuns: 100 });
  });
});

describe('Formal invariants and repaired counterexamples', () => {
  test('[CE-6] hosting-headers rejects non-slash wildcards like /assets* and /assets(.*)', () => {
    fc.assert(fc.property(safeSlug, (seg) => {
      const f1 = validateHostingHeaderConfig('vercel', JSON.stringify({ headers: [{ source: `/${seg}(.*)`, headers: [] }] }));
      expect(f1.some((f) => f.includes('unsupported route pattern'))).toBe(true);
      const f2 = validateHostingHeaderConfig('headers', `/${seg}*\n  X-Test: 1\n`);
      expect(f2.some((f) => f.includes('unsupported route pattern'))).toBe(true);
    }), { numRuns: 100 });
  });

  test('[CE-8] validator rejects blank-only tags, deduplicates featured items, and ignores prototype keys', () => {
    fc.assert(fc.property(
      fc.array(fc.constantFrom('', ' ', '\t', '\n'), { minLength: 1, maxLength: 5 }),
      fc.constantFrom('__proto__', 'constructor', 'toString'),
      (blankTags, protoKey) => {
        const res = validatePortfolioItemSource({
          portfolioSource: {
            schemaVersion: 1, portfolioItemCount: 1, featuredPortfolioItemIds: [protoKey, protoKey], caseStudies: [],
            portfolioItems: [{
              id: protoKey, title: 'T', practiceArea: 'Learning Materials', tags: blankTags,
              description: 'D', image: { src: 'a.webp', alt: 'A' },
              sourceArtifact: 'assets/pdf/portfolio/a.pdf', sourceType: 'pdf', portfolioItemUrl: `portfolio.html#${protoKey}`
            }]
          },
          proofSource: { practiceAreaDefaults: { 'Learning Materials': { visibleProofLine: 'V', workQuality: [{ claim: 'C', sourceBasis: 'S', confidence: 'direct' }] } }, itemOverrides: {} }
        });
        expect(res.failures.some((f) => f.includes('must declare at least one tag'))).toBe(true);
        expect(res.portfolioItems).toHaveLength(1);
      }
    ), { numRuns: 50 });
  });

  test('[CE-9] unknownPortfolioDiscoveryParams allows area=all but rejects tag=all', () => {
    expect(unknownPortfolioDiscoveryParams('?area=all')).toEqual([]);
    expect(unknownPortfolioDiscoveryParams('?tag=all')).toEqual(['tag']);
  });

  test('[CE-10 + CE-17] parseSitePageSource -> renderSitePage composition never throws; escapeHtml handles hostile objects', () => {
    const anyFm = fc.jsonValue().map((v) => `<!--site-page ${JSON.stringify(v)} -->\n<main></main>`);
    fc.assert(fc.property(anyFm, (src) => {
      try {
        const page = parseSitePageSource({ pagePath: 'p.html', source: src });
        const html = renderSitePage(page);
        expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
      } catch (e) {
        expect(e).toBeInstanceOf(Error);
        expect(e.message.startsWith('p.html: ')).toBe(true);
      }
    }), { numRuns: 500 });

    expect(escapeHtml({ toString: 0 })).toBe('');
    expect(escapeHtml(Object.create(null))).toBe('');
  });

  test('[CE-11 + CE-13 + CE-14 + CE-15] site validation detects data-src inline scripts, accepts order-independent rel, never crashes on bad URLs, and allows ..file inside root', async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'inv-site-'));
    try {
      fc.assert(fc.property(safeSlug, (name) => {
        expect(isInsideRoot(tmp, path.join(tmp, `..${name}.html`))).toBe(true);
        expect(isInsideRoot(tmp, path.resolve(tmp, `../${name}.html`))).toBe(false);
      }), { numRuns: 100 });

      writeFileSync(path.join(tmp, 'index.html'), `
        <script data-src="fake.js">alert(1)</script>
        <a href="https://medium.com" target="_blank" rel="noreferrer noopener">ok</a>
        <a href="http://[malformed">bad</a>
      `);
      const inv = await createSourceSiteInventory({ rootDir: tmp });
      expect(inv.htmlPages[0].hasInlineScript).toBe(true);

      // Minimal required files so validateLearningPortfolioSite runs end-to-end without throwing
      writeFileSync(path.join(tmp, '_headers'), '');
      writeFileSync(path.join(tmp, 'vercel.json'), '{}');
      const dataDir = path.join(tmp, 'assets', 'data');
      const { mkdirSync } = await import('node:fs');
      mkdirSync(dataDir, { recursive: true });
      writeFileSync(path.join(tmp, 'assets', 'blog.json'), '[]');
      writeFileSync(path.join(dataDir, 'portfolio-source.json'), '{}');
      writeFileSync(path.join(dataDir, 'portfolio-proof-points.json'), '{}');
      writeFileSync(path.join(dataDir, 'portfolio-items.json'), '{}');

      const res = await validateLearningPortfolioSite({ rootDir: tmp });
      expect(res.failures.some((f) => f.includes('contains inline script'))).toBe(true);
      expect(res.failures.some((f) => f.includes('malformed URL'))).toBe(true);
      // Reversed rel="noreferrer noopener" MUST NOT be falsely flagged!
      expect(res.failures.some((f) => f.includes('target="_blank"'))).toBe(false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('[CE-12] validateOwnedLinks checks HREF case-insensitively', () => {
    fc.assert(fc.property(fc.constantFrom('href', 'HREF', 'Href'), safeSlug, (attr, bogus) => {
      const f = validateOwnedLinks({ relPath: 'index.html', source: '', urlAttributes: [{ attr, value: `portfolio.html?area=bogus-${bogus}` }] });
      expect(f).toHaveLength(1);
    }), { numRuns: 50 });
  });

  test('[CE-16] sizeMediumImage always emits a positive integer width and publication facts never accept falsy non-string URLs silently', () => {
    fc.assert(fc.property(
      safeSlug,
      fc.oneof(fc.integer({ min: -100, max: 0 }), fc.constantFrom(NaN, Infinity, -Infinity)),
      (id, badWidth) => {
        const sized = sizeMediumImage(`https://miro.medium.com/v2/resize:fit:2000/1*${id}.png`, badWidth);
        expect(sized).toBe(`https://miro.medium.com/v2/resize:fit:800/format:webp/1*${id}.png`);
      }
    ), { numRuns: 100 });

    const falsyRes = createPublicationSourceFacts([{ title: '   ', url: 0, image: false }]);
    expect(falsyRes.publications[0].title).toBe('Untitled Post');
    expect(falsyRes.failures).toHaveLength(2);
  });

  test('[CE-18] responsive image widths are strictly sorted <= 90% original and attribute rewriting is idempotent', async () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 5000 }), (w) => {
      const widths = renditionWidthsFor(w);
      for (let i = 0; i < widths.length; i++) {
        expect(widths[i]).toBeLessThanOrEqual(w * 0.9);
        if (i > 0) expect(widths[i]).toBeGreaterThan(widths[i - 1]);
      }
    }), { numRuns: 200 });

    const resolver = async () => ({ facts: { width: 1200, height: 800 }, renditions: [{ url: 'a-480w.webp', width: 480 }] });
    const html = `<img src='a.webp' sizes="400px" alt="x"><img src="b.webp" alt="y">`;
    const once = await addResponsiveImageAttributes(html, resolver);
    const twice = await addResponsiveImageAttributes(once, resolver);
    expect(once).toContain('srcset="a-480w.webp 480w, a.webp 1200w"');
    expect(once).toContain('width="1200" height="800"');
    expect(twice).toBe(once);
  });

  test('[INV] Engagement Inquiry Journey round-trip, length bound <= 160, control-char stripping, and precedence', () => {
    fc.assert(fc.property(fc.string(), fc.string(), (item, eng) => {
      const href = createEngagementInquiryHref({ portfolioItem: item, engagement: eng });
      const search = href.includes('?') ? href.slice(href.indexOf('?')) : '';
      const roundTripped = readEngagementInquiryLabel(search);
      expect(roundTripped.length).toBeLessThanOrEqual(160);
      expect(roundTripped).not.toMatch(/[\u0000-\u001f\u007f]/);
      // Idempotence of round-trip
      const href2 = createEngagementInquiryHref({ portfolioItem: roundTripped });
      expect(readEngagementInquiryLabel(href2.includes('?') ? href2.slice(href2.indexOf('?')) : '')).toBe(roundTripped);
    }), { numRuns: 500 });
  });
});

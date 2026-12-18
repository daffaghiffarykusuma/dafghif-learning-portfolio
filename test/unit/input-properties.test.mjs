import { describe, expect, setDefaultTimeout, test } from 'bun:test';
import * as fc from 'fast-check';
import { safeArtifactPreviewPath } from '../../src/site/artifact-preview-policy.ts';
import { createPublicationSourceFacts } from '../../src/site/publication-source-facts.ts';
import { validatePortfolioItemSource } from '../../scripts/portfolio/portfolio-item-source-validator.ts';
import { effectiveHeaderFailures, expectedHostingHeaders } from '../../scripts/site/hosting-headers.ts';
import { escapeHtml, parseSitePageSource } from '../../scripts/site/site-page-shell.ts';

// Property-based checks for code that turns untrusted or hand-edited input into
// URLs, markup, or validation results. Each property must hold for every input,
// so fast-check generates many inputs and shrinks any failure to a minimal case.

// Hundreds of generated inputs per property take longer than an example test.
setDefaultTimeout(30_000);

const baseUrl = 'http://127.0.0.1/portfolio.html';
const previewTypes = [
  { type: 'pdf', prefix: '/assets/pdf/portfolio/', extension: '.pdf' },
  { type: 'viewer', prefix: '/assets/portfolio-viewers/', extension: '.html' }
];

// Paths assembled from pieces that tend to break path checks.
const hostilePath = fc.array(fc.constantFrom(
  'assets', 'pdf', 'portfolio', 'portfolio-viewers', 'x.pdf', 'x.html', '..', '.', '',
  '%2e%2e', '%252e%252e', '%2f', '%252f', '%5c', '%255c', '\\', '..\\', '%00', '\u0000', ' ',
  'http://evil.example', '//evil.example', 'javascript:alert(1)', '?q=1', '#frag', '%', '%E0%A4%A'
), { maxLength: 8 }).map((segments) => segments.join('/'));
// Starting inside a preview folder and ending in its extension keeps candidates
// close to the accept boundary, where a bypass would show up.
const nearPreviewPath = fc.tuple(
  fc.constantFrom('', '/', 'assets/pdf/portfolio/', 'assets/portfolio-viewers/', './assets/pdf/portfolio/'),
  hostilePath,
  fc.constantFrom('', '.pdf', '.html', '.pdf?x=.html', '.html#.pdf')
).map((parts) => parts.join(''));
const candidatePath = fc.oneof(nearPreviewPath, hostilePath, fc.string(), fc.string({ unit: 'binary' }));
// JSON objects whose keys shadow Object.prototype methods break naive string conversion.
const trickyJson = fc.oneof(
  fc.jsonValue(),
  fc.dictionary(fc.constantFrom('toString', 'valueOf', 'constructor', '__proto__', 'hasOwnProperty'), fc.jsonValue(), { minKeys: 1 })
);
const safeName = fc.stringMatching(/^[a-z0-9][a-z0-9_-]{0,30}$/);

describe('Artifact Preview path properties', () => {
  for (const { type, prefix, extension } of previewTypes) {
    test(`${type} previews only resolve to same-origin ${prefix}*${extension} without traversal`, () => {
      fc.assert(fc.property(candidatePath, (candidate) => {
        const result = safeArtifactPreviewPath(candidate, type, baseUrl);
        if (result === '') return;
        const url = new URL(result);
        expect(url.origin).toBe('http://127.0.0.1');
        expect(url.pathname.startsWith(prefix)).toBe(true);
        expect(url.pathname.endsWith(extension)).toBe(true);
        expect(url.pathname.split('/')).not.toContain('..');
        // Encoded dots, slashes, and backslashes would let a decoding server step out of the prefix.
        expect(url.pathname).not.toMatch(/%(?:2e|2f|5c)/i);
      }), {
        numRuns: 2000,
        examples: [[`${prefix.slice(1)}..%252f..%252fsecret${extension}`], [`${prefix.slice(1)}%255cx${extension}`]]
      });
    });

    test(`${type} previews accept every plainly named file in ${prefix}`, () => {
      fc.assert(fc.property(safeName, (name) => {
        const candidate = `${prefix.slice(1)}${name}${extension}`;
        expect(safeArtifactPreviewPath(candidate, type, baseUrl)).toBe(`http://127.0.0.1/${candidate}`);
      }));
    });
  }
});

describe('Publication source properties', () => {
  const postLike = fc.record({
    title: fc.oneof(fc.string(), trickyJson),
    url: fc.oneof(fc.webUrl(), fc.string(), trickyJson),
    image: fc.oneof(fc.webUrl(), fc.string(), trickyJson),
    topic: fc.oneof(fc.string(), trickyJson),
    language: fc.oneof(fc.constantFrom('en', 'id'), fc.string(), trickyJson)
  }, { requiredKeys: [] });

  test('never throws and only publishes HTTPS Medium links and allowlisted images', () => {
    fc.assert(fc.property(fc.oneof(trickyJson, fc.array(postLike), fc.record({ posts: fc.array(postLike) })), (source) => {
      const { publications, failures } = createPublicationSourceFacts(source);
      expect(Array.isArray(failures)).toBe(true);
      for (const publication of publications) {
        expect(typeof publication.title).toBe('string');
        if (publication.url !== '#') {
          const url = new URL(publication.url);
          expect(url.protocol).toBe('https:');
          expect(url.hostname === 'medium.com' || url.hostname.endsWith('.medium.com')).toBe(true);
        }
        if (publication.image) {
          const image = new URL(publication.image);
          expect(image.protocol).toBe('https:');
          expect(['cdn-images-1.medium.com', 'miro.medium.com']).toContain(image.hostname);
        }
      }
    }), { numRuns: 500 });
  });
});

describe('Portfolio Item source properties', () => {
  test('reports malformed sources as failures instead of throwing', () => {
    const itemLike = fc.dictionary(
      fc.constantFrom('id', 'title', 'practiceArea', 'sourceType', 'sourceArtifact', 'thumbnail', 'summary', 'year', 'tags'),
      trickyJson
    );
    const sourceLike = fc.oneof(
      trickyJson,
      fc.record({
        schemaVersion: trickyJson,
        portfolioItemCount: trickyJson,
        featuredPortfolioItemIds: fc.oneof(trickyJson, fc.array(fc.oneof(fc.string(), trickyJson))),
        portfolioItems: fc.oneof(trickyJson, fc.array(itemLike)),
        caseStudies: trickyJson
      }, { requiredKeys: [] })
    );
    fc.assert(fc.property(sourceLike, trickyJson, (portfolioSource, proofSource) => {
      const result = validatePortfolioItemSource({ portfolioSource, proofSource });
      expect(Array.isArray(result.failures)).toBe(true);
      expect(result.failures.length).toBeGreaterThan(0);
    }), {
      numRuns: 200,
      examples: [[{ portfolioItemCount: { toString: 0 } }, {}], [{ schemaVersion: { toString: 0 } }, {}]]
    });
  });
});

describe('Site page shell properties', () => {
  const decodeHtml = (value) => value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

  test('escapeHtml leaves no markup characters and loses no text', () => {
    fc.assert(fc.property(fc.string({ unit: 'grapheme' }), (value) => {
      const escaped = escapeHtml(value);
      expect(escaped).not.toMatch(/[<>"']/);
      expect(escaped).not.toMatch(/&(?!(?:amp|lt|gt|quot|#39);)/);
      expect(decodeHtml(escaped)).toBe(value);
    }), { numRuns: 1000 });
  });

  test('parseSitePageSource rejects bad sources with a message naming the page', () => {
    const frontMatter = fc.oneof(
      trickyJson.map((value) => JSON.stringify(value)),
      fc.string(),
      fc.record({
        kind: fc.oneof(fc.constantFrom('home', 'portfolio', 'blog', 'contact', 'case-study'), fc.string()),
        title: fc.oneof(fc.string(), trickyJson),
        description: fc.oneof(fc.string(), trickyJson)
      }, { requiredKeys: [] }).map((value) => JSON.stringify(value))
    );
    const source = fc.oneof(
      fc.string(),
      fc.tuple(frontMatter, fc.string()).map(([meta, body]) => `<!--site-page ${meta} -->\n${body}`)
    );
    fc.assert(fc.property(source, (text) => {
      try {
        const page = parseSitePageSource({ pagePath: 'page.html', source: text });
        expect(page.title.trim()).not.toBe('');
        expect(page.description.trim()).not.toBe('');
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
        expect(error.message.startsWith('page.html: ')).toBe(true);
      }
    }), { numRuns: 1000 });
  });
});

describe('Hosting Header Contract properties', () => {
  const cspSamplePaths = [
    '/index.html',
    '/assets/portfolio-viewers/sample.html',
    '/assets/pdf/portfolio/sample.pdf'
  ];

  test('accepts each contract CSP whatever the directive order, source order, or spacing', () => {
    for (const samplePath of cspSamplePaths) {
      const expected = expectedHostingHeaders(samplePath);
      const directives = Object.entries(expected.csp);
      fc.assert(fc.property(
        fc.shuffledSubarray(directives, { minLength: directives.length, maxLength: directives.length }),
        fc.constantFrom(' ', '  ', '\t'),
        fc.boolean(),
        (shuffled, gap, trailingSemicolon) => {
          const value = shuffled
            .map(([name, sources]) => [name, ...[...sources].reverse()].join(gap))
            .join(`;${gap}`) + (trailingSemicolon ? ';' : '');
          const responseHeaders = new Map(expected.headers);
          responseHeaders.set('content-security-policy', value);
          expect(effectiveHeaderFailures(samplePath, samplePath, (name) => responseHeaders.get(name))).toEqual([]);
        }
      ));
    }
  });

  test('rejects any contract CSP with one directive removed', () => {
    for (const samplePath of cspSamplePaths) {
      const expected = expectedHostingHeaders(samplePath);
      const names = Object.keys(expected.csp);
      fc.assert(fc.property(fc.constantFrom(...names), (removed) => {
        const value = names
          .filter((name) => name !== removed)
          .map((name) => [name, ...expected.csp[name]].join(' '))
          .join('; ');
        const responseHeaders = new Map(expected.headers);
        responseHeaders.set('content-security-policy', value);
        expect(effectiveHeaderFailures(samplePath, samplePath, (name) => responseHeaders.get(name)))
          .toContainEqual(expect.stringContaining(`${removed} must be`));
      }));
    }
  });
});

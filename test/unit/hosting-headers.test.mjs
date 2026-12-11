import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { validateHostingHeaderConfig } from '../../scripts/site/hosting-headers.ts';
import { projectRoot } from '../helpers/dom.mjs';

const committedHeaders = readFileSync(path.join(projectRoot, '_headers'), 'utf8');
const committedVercelText = readFileSync(path.join(projectRoot, 'vercel.json'), 'utf8');
const committedVercel = JSON.parse(committedVercelText);

const headersBlocks = (source) => source.trim().split(/\r?\n\r?\n+/);

describe('Hosting Header Contract', () => {
  test('accepts committed _headers and vercel.json and ignores directive order', () => {
    expect(validateHostingHeaderConfig('headers', committedHeaders)).toEqual([]);
    expect(validateHostingHeaderConfig('vercel', committedVercelText)).toEqual([]);

    const reorderedDirectives = committedHeaders.replace(
      "script-src 'self'; connect-src 'self'",
      "connect-src 'self'; script-src 'self'"
    );
    expect(validateHostingHeaderConfig('headers', reorderedDirectives)).toEqual([]);
  });

  test('checks CSP rules, non-CSP headers, and rule order symmetrically for _headers', () => {
    const blocks = headersBlocks(committedHeaders);
    const reorderedCatchAll = [...blocks.slice(1), blocks[0]].join('\n\n');

    expect(validateHostingHeaderConfig(
      'headers',
      committedHeaders.replace("script-src 'none'", "script-src 'self'")
    )).toEqual(["_headers /assets/portfolio-viewers/*: script-src must be 'none'"]);

    expect(validateHostingHeaderConfig(
      'headers',
      committedHeaders.replace("default-src 'none'", "default-src 'self'")
    )).toEqual(["_headers /assets/pdf/portfolio/*: default-src must be 'none'"]);

    expect(validateHostingHeaderConfig(
      'headers',
      committedHeaders.replace(/\/assets\/portfolio-viewers\/\*[\s\S]*?(?=\/assets\/pdf\/portfolio\/\*)/, '')
    )).toEqual(['_headers /assets/portfolio-viewers/*: expected exactly one Content-Security-Policy; found 0']);

    expect(validateHostingHeaderConfig(
      'headers',
      committedHeaders.replace("script-src 'none'", "script-src 'self'; script-src 'none'")
    )).toEqual(['_headers /assets/portfolio-viewers/*: duplicate CSP directive script-src']);

    expect(validateHostingHeaderConfig(
      'headers',
      `${committedHeaders}\n/assets/portfolio-viewers/unsafe.html\n  Content-Security-Policy: script-src *\n`
    )).toEqual(['_headers /assets/portfolio-viewers/unsafe.html: CSP route has no reviewed publication contract']);

    expect(validateHostingHeaderConfig(
      'headers',
      committedHeaders.replace(/\/assets\/immutable\/\*[\s\S]*?(?=\/assets\/portfolio-viewers\/\*)/, '')
    )).toEqual(['_headers effective headers for /assets/immutable/sample.js: missing cache-control']);

    expect(validateHostingHeaderConfig(
      'headers',
      committedHeaders.replace('  Referrer-Policy: no-referrer', '  Referrer-Policy: origin')
    )).toEqual(['_headers effective headers for /assets/portfolio-viewers/sample.html: referrer-policy must be "no-referrer", found "origin"']);

    expect(validateHostingHeaderConfig('headers', reorderedCatchAll)).toEqual(expect.arrayContaining([
      "_headers effective headers for /assets/portfolio-viewers/sample.html: script-src must be 'none'",
      '_headers effective headers for /assets/portfolio-viewers/sample.html: referrer-policy must be "no-referrer", found "strict-origin-when-cross-origin"',
      "_headers effective headers for /assets/pdf/portfolio/sample.pdf: default-src must be 'none'",
      '_headers effective headers for /assets/pdf/portfolio/sample.pdf: referrer-policy must be "no-referrer", found "strict-origin-when-cross-origin"'
    ]));

    expect(validateHostingHeaderConfig(
      'headers',
      `${committedHeaders}\n/assets/:slug*\n  X-Robots-Tag: noindex\n`
    )).toEqual(['_headers /assets/:slug*: unsupported route pattern; use an exact path or a trailing /*']);
  });

  test('checks CSP rules, non-CSP headers, syntax, and rule order for vercel.json', () => {
    for (const [index, rule] of committedVercel.headers.entries()) {
      if (!rule.headers.some((header) => header.key === 'Content-Security-Policy')) continue;
      const modified = structuredClone(committedVercel);
      const csp = modified.headers[index].headers.find((header) => header.key === 'Content-Security-Policy');
      csp.value += "; script-src-elem 'unsafe-inline'";
      expect(validateHostingHeaderConfig('vercel', JSON.stringify(modified))).toEqual([
        `vercel.json ${rule.source.replace(/\(\.\*\)$/, '*')}: unreviewed CSP directive script-src-elem`
      ]);
    }

    expect(validateHostingHeaderConfig('vercel', JSON.stringify({
      headers: committedVercel.headers.filter((rule) => !rule.source.startsWith('/assets/pdf/'))
    }))).toEqual(['vercel.json /assets/pdf/portfolio/*: expected exactly one Content-Security-Policy; found 0']);

    const reorderedCatchAll = {
      headers: [
        ...committedVercel.headers.filter((rule) => rule.source !== '/(.*)'),
        committedVercel.headers.find((rule) => rule.source === '/(.*)')
      ]
    };
    expect(validateHostingHeaderConfig('vercel', JSON.stringify(reorderedCatchAll))).toEqual([
      ...[
        "script-src must be 'none'",
        "connect-src must be 'none'",
        "style-src must be 'self' 'unsafe-inline'",
        "img-src must be 'self' data:",
        "font-src must be 'none'",
        "frame-src must be 'none'",
        "base-uri must be 'none'",
        "form-action must be 'none'",
        'referrer-policy must be "no-referrer", found "strict-origin-when-cross-origin"'
      ].map((failure) => `vercel.json effective headers for /assets/portfolio-viewers/sample.html: ${failure}`),
      ...[
        'unreviewed CSP directive connect-src',
        'unreviewed CSP directive style-src',
        'unreviewed CSP directive font-src',
        'unreviewed CSP directive img-src',
        'unreviewed CSP directive frame-src',
        'unreviewed CSP directive upgrade-insecure-requests',
        "default-src must be 'none'",
        "script-src must be 'none'",
        "base-uri must be 'none'",
        "form-action must be 'none'",
        'referrer-policy must be "no-referrer", found "strict-origin-when-cross-origin"'
      ].map((failure) => `vercel.json effective headers for /assets/pdf/portfolio/sample.pdf: ${failure}`)
    ]);

    expect(validateHostingHeaderConfig('vercel', JSON.stringify({
      headers: committedVercel.headers.filter((rule) => !rule.source.startsWith('/assets/immutable/'))
    }))).toEqual(['vercel.json effective headers for /assets/immutable/sample.js: missing cache-control']);

    expect(validateHostingHeaderConfig('vercel', JSON.stringify({
      headers: [...committedVercel.headers, { source: '/assets/:slug*', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }]
    }))).toEqual(['vercel.json /assets/:slug*: unsupported route pattern; use an exact path or a trailing (.*)']);

    expect(validateHostingHeaderConfig('vercel', JSON.stringify({
      headers: [...committedVercel.headers, committedVercel.headers.find((rule) => rule.source.startsWith('/assets/portfolio-viewers/'))]
    }))).toEqual(['vercel.json /assets/portfolio-viewers/*: expected exactly one Content-Security-Policy; found 2']);

    expect(validateHostingHeaderConfig('vercel', '{')).toEqual([
      'vercel.json: cannot read or parse security header configuration'
    ]);
  });
});

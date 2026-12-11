import { describe, expect, test } from 'bun:test';
import { copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { projectRoot } from '../helpers/dom.mjs';
import {
  validateLearningPortfolioSite
} from '../../scripts/validation/learning-portfolio-site-validation.ts';

const run = async (command, args) => {
  const child = Bun.spawn([command, ...args], {
    cwd: projectRoot,
    stdout: 'pipe',
    stderr: 'pipe'
  });
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text()
  ]);
  return { code, stdout, stderr };
};

describe('Learning Portfolio Site Validation', () => {
  test('validates a temporary Learning Portfolio Site through the public interface', async () => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), 'learning-portfolio-validation-'));
    try {
      await Promise.all([
        mkdir(path.join(rootDir, 'assets/data'), { recursive: true }),
        mkdir(path.join(rootDir, 'css'), { recursive: true })
      ]);
      await Promise.all([
        writeFile(path.join(rootDir, 'index.html'), `
          <main id="main" onclick="return false">
            <h3>Publication Title 2</h3>
            <a href="missing.html">Missing</a>
            <a href="https://unreviewed.example/work">External</a>
            <a href="#missing-fragment">Fragment</a>
            <a href="https://medium.com" target="_blank">Read</a>
          </main>
          <script>window.inline = true;</script>
        `),
        writeFile(path.join(rootDir, 'css/style.css'), 'body { background: url(../assets/missing.webp); }'),
        writeFile(path.join(rootDir, '_headers'), "/*\n  Content-Security-Policy: script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'"),
        writeFile(path.join(rootDir, 'assets/blog.json'), JSON.stringify([{
          url: 'http://example.com/post',
          image: 'https://example.com/image.webp'
        }])),
        writeFile(path.join(rootDir, 'assets/data/portfolio-source.json'), JSON.stringify({
          schemaVersion: 1,
          portfolioItemCount: 0,
          featuredPortfolioItemIds: [],
          portfolioItems: [],
          caseStudies: []
        })),
        writeFile(path.join(rootDir, 'assets/data/portfolio-proof-points.json'), JSON.stringify({
          practiceAreaDefaults: {},
          itemOverrides: {}
        })),
        writeFile(path.join(rootDir, 'assets/data/portfolio-items.json'), JSON.stringify({ portfolioItems: [] })),
        writeFile(path.join(rootDir, 'assets/data/portfolio-ai-context.json'), JSON.stringify({ portfolioItems: [] }))
      ]);

      const result = await validateLearningPortfolioSite({ rootDir });

      expect(result.counts).toEqual({
        htmlFiles: 1,
        cssFiles: 1,
        blogPosts: 1,
        portfolioItems: 0,
        shippedArtifactProbes: 8
      });
      expect(result.failures).toEqual(expect.arrayContaining([
        'index.html: contains unfinished publication placeholder copy',
        'index.html: contains inline script; use an external JS file so CSP can block inline execution',
        'index.html: contains inline event handler; use external JavaScript instead',
        'index.html: missing local href target: missing.html',
        'index.html: href uses unreviewed external host: unreviewed.example',
        'index.html: broken fragment in href: #missing-fragment',
        'css/style.css: missing CSS asset target: ../assets/missing.webp',
        "_headers /*: script-src must be 'self'",
        "_headers /*: style-src must be 'self'",
        "_headers /*: connect-src must be 'self'",
        'assets/blog.json: post 1 url is not HTTPS',
        'assets/blog.json: post 1 URL is not a Medium host',
        'assets/blog.json: post 1 image host is not allowlisted',
        'assets/data/portfolio-source.json: expected at least one Portfolio Item source record',
        'assets/data/portfolio-items.json: expected at least one portfolio item',
        'Shipped Artifact Policy production probe missing from source: cv/Profile.pdf'
      ]));
    } finally {
      await rm(rootDir, { recursive: true, force: true });
    }
  });

  test('delegates _headers and vercel.json checks to the Hosting Header Contract', async () => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), 'portfolio-security-headers-'));
    const headers = await readFile(path.join(projectRoot, '_headers'), 'utf8');
    const vercel = await readFile(path.join(projectRoot, 'vercel.json'), 'utf8');
    try {
      await cp(path.join(projectRoot, 'assets/data'), path.join(rootDir, 'assets/data'), { recursive: true });
      await copyFile(path.join(projectRoot, 'assets/blog.json'), path.join(rootDir, 'assets/blog.json'));
      await writeFile(path.join(rootDir, '_headers'), headers);
      await writeFile(path.join(rootDir, 'vercel.json'), vercel);

      const valid = await validateLearningPortfolioSite({ rootDir });
      expect(valid.failures.filter((failure) => /^(?:_headers|vercel\.json)\b/.test(failure))).toEqual([]);

      await writeFile(path.join(rootDir, '_headers'), headers.replace("script-src 'none'", "script-src 'self'"));
      await writeFile(path.join(rootDir, 'vercel.json'), '{');
      const invalid = await validateLearningPortfolioSite({ rootDir });
      expect(invalid.failures).toEqual(expect.arrayContaining([
        "_headers /assets/portfolio-viewers/*: script-src must be 'none'",
        'vercel.json: cannot read or parse security header configuration'
      ]));
    } finally {
      await rm(rootDir, { recursive: true, force: true });
    }
  });

  test('keeps the Bun command as a thin passing adapter', async () => {
    const result = await run('bun', ['scripts/validate-site.ts']);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain('Validated');
  }, 15_000);
});

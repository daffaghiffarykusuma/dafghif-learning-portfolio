import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createSourceSiteInventory } from '../../scripts/site/site-inventory.ts';

let tempRoot = null;

afterEach(async () => {
  if (tempRoot) {
    await rm(tempRoot, { recursive: true, force: true });
    tempRoot = null;
  }
});

describe('Source Site Inventory', () => {
  test('exposes source HTML and CSS facts without caller-owned file walking', async () => {
    tempRoot = await mkdtemp(path.join(os.tmpdir(), 'site-inventory-'));
    await mkdir(path.join(tempRoot, 'css'), { recursive: true });
    await mkdir(path.join(tempRoot, 'node_modules'), { recursive: true });
    await mkdir(path.join(tempRoot, 'output'), { recursive: true });
    await writeFile(path.join(tempRoot, 'output', 'review.html'), '<h3>Publication Title 2</h3><script>reviewOnly()</script>', 'utf8');
    await writeFile(path.join(tempRoot, 'index.html'), '<main id="main"><a href="portfolio.html#work">Work</a><img src="assets/example.webp"><button data-pdf="assets/pdf/portfolio/sample.pdf">View</button></main>', 'utf8');
    await writeFile(path.join(tempRoot, 'portfolio.html'), '<section id="work"><a href="https://medium.com" target="_blank" rel="noopener noreferrer">Post</a></section>', 'utf8');
    await writeFile(path.join(tempRoot, 'css', 'style.css'), '.hero{background:url("../assets/example.webp")}', 'utf8');
    await writeFile(path.join(tempRoot, 'node_modules', 'ignored.html'), '<p id="ignored"></p>', 'utf8');

    const sourceInventory = await createSourceSiteInventory({ rootDir: tempRoot });

    expect(sourceInventory.htmlPages.map((page) => page.relPath)).toEqual(['index.html', 'portfolio.html']);
    expect(sourceInventory.cssFiles.map((file) => file.relPath)).toEqual(['css/style.css']);
    expect(sourceInventory.htmlPages[0]).toMatchObject({
      ids: ['main'],
      urlAttributes: [
        { attr: 'href', value: 'portfolio.html#work' },
        { attr: 'src', value: 'assets/example.webp' },
        { attr: 'data-pdf', value: 'assets/pdf/portfolio/sample.pdf' }
      ]
    });
    expect(sourceInventory.cssFiles[0].urls).toEqual(['../assets/example.webp']);
  });
});

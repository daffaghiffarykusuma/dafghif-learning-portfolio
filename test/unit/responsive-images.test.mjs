import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {
  IMAGE_SLOT_SIZES,
  addResponsiveImageAttributes,
  renditionFileName,
  renditionWidthsFor,
  responsiveImages
} from '../../scripts/site/responsive-images.ts';

let tempDir = null;

afterEach(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = null;
  }
});

describe('Responsive Images', () => {
  test('selects only rendition widths that save at least 10% of the original width', () => {
    expect(renditionWidthsFor(1500)).toEqual([480, 800, 1200]);
    expect(renditionWidthsFor(1200)).toEqual([480, 800]);
    expect(renditionWidthsFor(850)).toEqual([480]);
    expect(renditionWidthsFor(500)).toEqual([]);
  });

  test('rewrites raster img tags with srcset only when sizes is present and adds missing dimensions', async () => {
    const calls = [];
    const html = [
      `<img src="./assets/immutable/card-abc.webp" alt="Card" sizes="${IMAGE_SLOT_SIZES.threeColumnCard}">`,
      '<img src="./assets/immutable/avatar-xyz.webp" alt="Avatar" />',
      '<img src="./assets/immutable/card-abc.webp" alt="Pre-sized" sizes="400px" srcset="./custom.webp 400w" width="400" height="225">',
      '<img src="./assets/immutable/logo.svg" alt="Logo" sizes="100px">'
    ].join('\n');

    const rewritten = await addResponsiveImageAttributes(html, async (src, wantsRenditions) => {
      calls.push({ src, wantsRenditions });
      return {
        facts: { width: 1200, height: 675 },
        renditions: wantsRenditions
          ? [
            { url: './assets/immutable/card-abc-480w.webp', width: 480 },
            { url: './assets/immutable/card-abc-800w.webp', width: 800 }
          ]
          : []
      };
    });

    expect(calls).toEqual([
      { src: './assets/immutable/card-abc.webp', wantsRenditions: true },
      { src: './assets/immutable/avatar-xyz.webp', wantsRenditions: false }
    ]);
    expect(rewritten).toContain(
      `src="./assets/immutable/card-abc.webp" alt="Card" sizes="${IMAGE_SLOT_SIZES.threeColumnCard}" srcset="./assets/immutable/card-abc-480w.webp 480w, ./assets/immutable/card-abc-800w.webp 800w, ./assets/immutable/card-abc.webp 1200w" width="1200" height="675">`
    );
    expect(rewritten).toContain('<img src="./assets/immutable/avatar-xyz.webp" alt="Avatar" width="1200" height="675" />');
    expect(rewritten).toContain('srcset="./custom.webp 400w" width="400" height="225"');
    expect(rewritten).toContain('<img src="./assets/immutable/logo.svg" alt="Logo" sizes="100px">');
  });

  test('emits fingerprinted WebP renditions in Vite generateBundle and reuses its disk cache', async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'responsive-images-'));
    const cacheDir = path.join(tempDir, 'cache');
    const fixturePng = await sharp({
      create: { width: 1000, height: 563, channels: 3, background: { r: 24, g: 48, b: 96 } }
    }).png().toBuffer();

    const runBundle = async () => {
      const emitted = [];
      const plugin = responsiveImages({ rootDir: tempDir, cacheDir });
      const bundle = {
        'assets/immutable/sample-abc.png': {
          type: 'asset',
          fileName: 'assets/immutable/sample-abc.png',
          source: fixturePng
        },
        'index.html': {
          type: 'asset',
          fileName: 'index.html',
          source: `<img src="./assets/immutable/sample-abc.png" alt="Sample" sizes="${IMAGE_SLOT_SIZES.twoColumnCard}">`
        }
      };
      await plugin.generateBundle.handler.call({
        emitFile: (file) => {
          emitted.push(file);
          return file.fileName;
        }
      }, {}, bundle);
      return { emitted, html: bundle['index.html'].source };
    };

    const first = await runBundle();
    const expected480 = renditionFileName('assets/immutable/sample-abc.png', 480);
    const expected800 = renditionFileName('assets/immutable/sample-abc.png', 800);

    expect(first.emitted.map((file) => file.fileName).sort()).toEqual([expected480, expected800].sort());
    expect(first.html).toContain(`srcset="./${expected480} 480w, ./${expected800} 800w, ./assets/immutable/sample-abc.png 1000w"`);
    expect(first.html).toContain('width="1000" height="563"');

    const cachedFiles = await readdir(cacheDir);
    expect(cachedFiles).toHaveLength(2);

    const second = await runBundle();
    const byName = (items) => new Map(items.map((item) => [item.fileName, item.source]));
    expect([...byName(second.emitted).keys()].sort()).toEqual([expected480, expected800].sort());
    expect(byName(second.emitted).get(expected480)).toEqual(byName(first.emitted).get(expected480));
    expect(byName(second.emitted).get(expected800)).toEqual(byName(first.emitted).get(expected800));
  }, 15_000);
});

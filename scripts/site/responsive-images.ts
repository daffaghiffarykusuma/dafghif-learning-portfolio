import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

let sharpLoader: Promise<typeof import('sharp')> | undefined;
const loadSharp = async () => (await (sharpLoader ??= import('sharp'))).default;

export const IMAGE_SLOT_SIZES = Object.freeze({
  threeColumnCard: '(max-width: 767px) 92vw, (max-width: 1100px) 46vw, 400px',
  twoColumnCard: '(max-width: 767px) 92vw, (max-width: 1340px) 45vw, 600px',
  selectedWork: '(max-width: 860px) 92vw, (max-width: 1340px) 40vw, 520px'
});
export const RESPONSIVE_IMAGE_WIDTHS = Object.freeze([480, 800, 1200]);
const WEBP_OPTIONS = Object.freeze({ quality: 80, effort: 5, smartSubsample: true });
const RASTER_IMAGE = /\.(?:webp|png|jpe?g)$/i;
const RENDITION_FINGERPRINT = createHash('sha256').update(JSON.stringify({ WEBP_OPTIONS, RESPONSIVE_IMAGE_WIDTHS })).digest('base64url').slice(0, 6);

export const renditionFileName = (originalFileName: string, width: number) =>
  `${originalFileName.replace(/\.[^./]+$/, '')}-${width}w-${RENDITION_FINGERPRINT}.webp`;
export const renditionWidthsFor = (originalWidth: number) =>
  RESPONSIVE_IMAGE_WIDTHS.filter((w) => w <= originalWidth * 0.9);

export type ImageFacts = { width: number; height: number };
export type ImageRendition = { url: string; width: number };
export type ImageResolver = (src: string, wantsRenditions: boolean) => Promise<{ facts: ImageFacts; renditions: ImageRendition[] } | null>;

const hasAttr = (tag: string, name: string) => new RegExp(`\\s${name}(?:\\s*=|[\\s/>])`, 'i').test(tag);
const readAttr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'));

export const addResponsiveImageAttributes = async (html: string, resolve: ImageResolver) => {
  const tags = [...new Set(html.match(/<img\b[^>]*>/gi) || [])];
  const replacements = await Promise.all(tags.map(async (tag): Promise<readonly [string, string] | null> => {
    const m = readAttr(tag, 'src');
    const src = m?.[1] ?? m?.[2];
    if (!src || !RASTER_IMAGE.test(src)) return null;
    const wants = hasAttr(tag, 'sizes') && !hasAttr(tag, 'srcset');
    const needsDim = !hasAttr(tag, 'width') && !hasAttr(tag, 'height');
    if (!wants && !needsDim) return null;
    const resolved = await resolve(src, wants);
    if (!resolved) return null;
    const added: string[] = [];
    if (wants && resolved.renditions.length) {
      added.push(`srcset="${[...resolved.renditions, { url: src, width: resolved.facts.width }].map(({ url, width }) => `${url} ${width}w`).join(', ')}"`);
    }
    if (needsDim) added.push(`width="${resolved.facts.width}" height="${resolved.facts.height}"`);
    return added.length ? [tag, tag.replace(/\s*\/?>$/, (end) => ` ${added.join(' ')}${end.trim() === '/>' ? ' />' : '>'}`)] : null;
  }));
  let output = html;
  for (const entry of replacements) if (entry) output = output.split(entry[0]).join(entry[1]);
  return output;
};

type BundleAsset = { type: 'asset'; fileName: string; source: string | Uint8Array };
type PluginContext = { emitFile: (file: { type: 'asset'; fileName: string; source: Uint8Array }) => string };

export const responsiveImages = ({ rootDir, cacheDir = path.join(rootDir, 'node_modules/.cache/responsive-images') }: { rootDir: string; cacheDir?: string }) => {
  const renderRendition = async (source: Buffer, width: number) => {
    const cached = path.join(cacheDir, `${createHash('sha256').update(source).update(JSON.stringify({ width, WEBP_OPTIONS })).digest('hex')}.webp`);
    try { return await readFile(cached); } catch {
      const rendered = await (await loadSharp())(source).resize({ width }).webp(WEBP_OPTIONS).toBuffer();
      await mkdir(cacheDir, { recursive: true });
      await writeFile(cached, rendered);
      return rendered;
    }
  };
  return {
    name: 'responsive-images', apply: 'build' as const,
    generateBundle: {
      order: 'post' as const,
      async handler(this: PluginContext, _options: unknown, bundle: Record<string, BundleAsset | { type: 'chunk'; fileName: string }>) {
        const assets = Object.values(bundle).filter((item): item is BundleAsset => item.type === 'asset');
        const rasterByPath = new Map(assets.filter((a) => RASTER_IMAGE.test(a.fileName)).map((a) => [a.fileName, a]));
        const cache = new Map<string, Promise<{ facts: ImageFacts; renditions: { fileName: string; width: number }[] } | null>>();
        const describe = (asset: BundleAsset, wants: boolean) => {
          const key = `${asset.fileName}|${wants}`;
          if (!cache.has(key)) {
            cache.set(key, (async () => {
              const source = Buffer.from(typeof asset.source === 'string' ? Buffer.from(asset.source) : asset.source);
              const { width, height } = await (await loadSharp())(source).metadata();
              if (!width || !height) return null;
              const renditions = wants ? await Promise.all(renditionWidthsFor(width).map(async (w) => {
                const fileName = renditionFileName(asset.fileName, w);
                this.emitFile({ type: 'asset', fileName, source: await renderRendition(source, w) });
                return { fileName, width: w };
              })) : [];
              return { facts: { width, height }, renditions };
            })());
          }
          return cache.get(key)!;
        };
        await Promise.all(assets.filter((a) => a.fileName.endsWith('.html')).map(async (page) => {
          const html = typeof page.source === 'string' ? page.source : Buffer.from(page.source).toString('utf8');
          page.source = await addResponsiveImageAttributes(html, async (src, wants) => {
            const clean = src.replace(/^(?:\.\/|\/)+/, '');
            const asset = rasterByPath.get(clean);
            if (!asset) return null;
            const prefix = src.slice(0, src.length - clean.length);
            const described = await describe(asset, wants);
            return described ? { facts: described.facts, renditions: described.renditions.map(({ fileName, width }) => ({ url: `${prefix}${fileName}`, width })) } : null;
          });
        }));
      }
    }
  };
};

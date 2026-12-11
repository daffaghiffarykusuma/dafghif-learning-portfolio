import { readdirSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { responsiveImages } from './scripts/site/responsive-images.ts';
import { createShippedArtifactPolicy } from './scripts/site/shipped-artifact-policy.ts';

const root = process.cwd();
const shippedArtifacts = createShippedArtifactPolicy({ rootDir: root });

const htmlInputs = Object.fromEntries(
  readdirSync(root)
    .filter((file) => extname(file) === '.html')
    .map((file) => [basename(file, '.html'), resolve(root, file)]),
);

function copyStaticFiles() {
  return {
    name: 'copy-static-files',
    closeBundle() {
      shippedArtifacts.copyStaticArtifacts({ outDir: resolve(root, 'dist') });
    },
  };
}

export default {
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Every content-hashed build file lives here, so hosting can cache this one
    // folder as immutable (see _headers and vercel.json). Copied public assets
    // keep their stable URLs elsewhere under assets/.
    assetsDir: 'assets/immutable',
    // Keep images as cacheable files: base64 inlining would put lazy, below-the-fold
    // avatars into every page's HTML and skip the responsive-images step.
    assetsInlineLimit: (filePath) => (/\.(?:webp|png|jpe?g|gif|avif|svg)$/i.test(filePath) ? false : undefined),
    rollupOptions: {
      input: htmlInputs,
    },
  },
  plugins: [responsiveImages({ rootDir: root }), copyStaticFiles()],
};

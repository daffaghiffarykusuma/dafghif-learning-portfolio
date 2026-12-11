import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createShippedArtifactPolicy } from '../../scripts/site/shipped-artifact-policy.ts';

test('Shipped Artifact Policy static copy rejects Office files and excluded PDFs in every public tree', async () => {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), 'portfolio-static-copy-'));
  const publicTrees = ['assets/data', 'assets/pdf', 'assets/portfolio-viewers'];
  try {
    for (const directory of publicTrees) {
      await mkdir(path.join(rootDir, directory, 'nested'), { recursive: true });
      await writeFile(path.join(rootDir, directory, 'public.txt'), 'public');
      for (const extension of ['docx', 'PPTX', 'xlsx']) {
        await writeFile(path.join(rootDir, directory, 'nested', `private.${extension}`), 'private');
      }
    }
    await mkdir(path.join(rootDir, 'assets/pdf/portfolio'), { recursive: true });
    await writeFile(path.join(rootDir, 'assets/pdf/portfolio/adaptability.pdf'), 'excluded');
    await writeFile(path.join(rootDir, '_headers'), '/*\n');
    await writeFile(path.join(rootDir, 'favicon.ico'), 'ico');

    const shippedArtifacts = createShippedArtifactPolicy({ rootDir });
    shippedArtifacts.copyStaticArtifacts({ outDir: path.join(rootDir, 'dist') });

    for (const directory of publicTrees) {
      expect(await readFile(path.join(rootDir, 'dist', directory, 'public.txt'), 'utf8')).toBe('public');
      expect(await readdir(path.join(rootDir, 'dist', directory, 'nested'))).toEqual([]);
    }
    expect(await readdir(path.join(rootDir, 'dist/assets/pdf/portfolio'))).toEqual([]);
    expect(await readFile(path.join(rootDir, 'dist/_headers'), 'utf8')).toBe('/*\n');
    expect(await readFile(path.join(rootDir, 'dist/favicon.ico'), 'utf8')).toBe('ico');
  } finally {
    await rm(rootDir, { recursive: true, force: true });
  }
});

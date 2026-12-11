import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyProductionBuild } from './validation/production-build-verification.ts';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { failures, metrics } = await verifyProductionBuild({ rootDir });

if (failures.length) {
  console.error(failures.join('\n'));
  console.error(JSON.stringify(metrics, null, 2));
  process.exitCode = 1;
} else {
  console.log(JSON.stringify(metrics, null, 2));
}

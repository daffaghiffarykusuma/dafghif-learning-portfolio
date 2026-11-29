import { checkDeployedSite } from './site/deployed-site-check.ts';

const baseUrl = process.argv[2] || process.env.DEPLOYED_SITE_URL;
if (!baseUrl) {
  console.error('Usage: bun scripts/check-deployed-site.ts <deployed site URL>');
  process.exit(2);
}

const { failures, checkedPaths } = await checkDeployedSite({
  baseUrl,
  protectionBypass: process.env.VERCEL_AUTOMATION_BYPASS_SECRET || undefined
});

if (failures.length) {
  console.error(`Deployed site check failed for ${baseUrl}:\n${failures.map((failure) => `- ${failure}`).join('\n')}`);
  process.exit(1);
}

console.log(`Deployed site check passed for ${baseUrl}: ${checkedPaths.length} paths served with the Hosting Header Contract.`);

import { unknownPortfolioDiscoveryParams } from '../../src/portfolio-discovery.ts';
import { ENGAGEMENT_INQUIRY_CHANNELS, ENGAGEMENT_INQUIRY_PAGE, createEngagementInquiryHref } from '../../src/site/engagement-inquiry-journey.ts';

type Page = { relPath: string; source: string; urlAttributes: { attr: string; value: string }[] };
const decodeAttr = (v: string) => v.replace(/&amp;/g, '&');

export const validateOwnedLinks = (page: Page): string[] => {
  if (page.relPath.includes('/')) return [];
  const failures: string[] = [];
  for (const { attr, value } of page.urlAttributes) {
    if (attr.toLowerCase() !== 'href') continue;
    const href = decodeAttr(value.trim());
    const [base] = href.split('#'), qIdx = base.indexOf('?');
    if (qIdx < 0) continue;
    const pathname = base.slice(0, qIdx), search = base.slice(qIdx);
    if (pathname === 'portfolio.html') {
      for (const name of unknownPortfolioDiscoveryParams(search))
        failures.push(`${page.relPath}: ${href} uses a ${name} value that Portfolio Item Discovery does not define`);
    } else if (pathname === ENGAGEMENT_INQUIRY_PAGE) {
      const p = new URLSearchParams(search);
      const expected = createEngagementInquiryHref({ portfolioItem: p.get('portfolioItem') || undefined, engagement: p.get('engagement') || undefined });
      if (href !== expected) failures.push(`${page.relPath}: inquiry link ${href} must be ${expected}, as built by the Engagement Inquiry Journey`);
    }
  }
  return failures;
};

export const validateContactChannels = (contactSource: string): string[] => {
  const failures: string[] = [];
  for (const [channel, expected] of Object.entries(ENGAGEMENT_INQUIRY_CHANNELS)) {
    const href = contactSource.match(new RegExp(`<a\\s[^>]*class="contact-method-card ${channel}"[^>]*>`))?.[0].match(/\bhref="([^"]+)"/)?.[1];
    if (!href) failures.push(`${ENGAGEMENT_INQUIRY_PAGE}: missing the ${channel} contact channel card`);
    else if (decodeAttr(href) !== expected) failures.push(`${ENGAGEMENT_INQUIRY_PAGE}: ${channel} channel must link to ${expected}, the Engagement Inquiry Journey channel`);
  }
  return failures;
};

export const validateHomeSelectedWork = (homeSource: string, featuredPagePaths: readonly string[]): string[] => {
  const linked = Array.from(homeSource.matchAll(/class="selected-work-link" href="([^"]+)"/g), (m) => m[1]);
  return linked.join(' ') === featuredPagePaths.join(' ')
    ? [] : [`index.html: selected work links (${linked.join(', ') || 'none'}) must follow featuredCaseStudyIds in assets/data/portfolio-source.json (${featuredPagePaths.join(', ')})`];
};

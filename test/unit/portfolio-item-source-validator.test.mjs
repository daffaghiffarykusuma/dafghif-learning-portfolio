import { describe, expect, test } from 'bun:test';
import {
  assertValidPortfolioItemSource,
  validatePortfolioItemSource
} from '../../scripts/portfolio/portfolio-item-source-validator.ts';

const validPortfolioItem = {
  id: 'sample-deck',
  title: 'Sample Deck',
  practiceArea: 'Learning Materials',
  tags: ['learning-materials'],
  description: 'A generated learning deck.',
  image: { src: 'assets/images/portfolio/sample.webp', alt: 'Sample deck thumbnail' },
  sourceArtifact: 'assets/pdf/portfolio/sample.pdf',
  sourceType: 'pdf',
  portfolioItemUrl: 'portfolio.html#sample-deck'
};

const validCaseStudy = {
  id: 'case-sample-program',
  title: 'Sample Program',
  portfolioItemTitle: 'Sample Program Case Study',
  practiceArea: 'Instructional Design',
  tags: ['case-study'],
  description: 'A grouped program case.',
  summary: 'Shows the program from diagnosis through evaluation.',
  image: { src: 'assets/images/portfolio/case-sample.webp', alt: 'Sample case thumbnail' },
  pagePath: 'case-sample-program.html',
  reviewerContext: [],
  caseFlow: [],
  artifacts: [
    {
      id: 'artifact-sample-plan',
      title: 'Sample Plan',
      description: 'A facilitator-ready plan.',
      href: 'assets/pdf/portfolio/sample-plan.pdf',
      sourceType: 'pdf',
      practiceArea: 'Instructional Design',
      tags: ['instructional-design'],
      image: { src: 'assets/images/portfolio/sample-plan.webp', alt: 'Sample plan thumbnail' }
    }
  ]
};

const validProofSource = {
  practiceAreaDefaults: {
    'Learning Materials': {
      visibleProofLine: 'Converts concepts into facilitator-ready learning material.',
      workQuality: [{ claim: 'Turns concepts into structured activities.', sourceBasis: 'practice-area default', confidence: 'inferred' }]
    },
    'Instructional Design': {
      visibleProofLine: 'Connects objectives, activities, and evidence.',
      workQuality: [{ claim: 'Connects objectives, activities, and evidence.', sourceBasis: 'practice-area default', confidence: 'inferred' }]
    }
  },
  itemOverrides: {
    'sample-deck': {
      visibleProofLine: 'Uses a structured learning sequence.'
    }
  }
};

const createValidSource = () => ({
  schemaVersion: 1,
  portfolioItemCount: 1,
  featuredPortfolioItemIds: ['case-sample-program', 'sample-deck'],
  portfolioItems: [{ ...validPortfolioItem }],
  caseStudies: [{ ...validCaseStudy }]
});

describe('Portfolio Item Source validation', () => {
  test('requires a suggested starting Artifact to belong to its own Case Study', () => {
    const source = createValidSource();
    source.caseStudies[0].suggestedArtifactId = 'artifact-other-case';
    source.caseStudies.push({
      ...validCaseStudy,
      id: 'case-other-program',
      pagePath: 'case-other-program.html',
      artifacts: [{ ...validCaseStudy.artifacts[0], id: 'artifact-other-case' }]
    });

    expect(validatePortfolioItemSource({ portfolioSource: source, proofSource: validProofSource }).failures)
      .toContain('assets/data/portfolio-source.json: Case Study "case-sample-program" suggestedArtifactId must reference an Artifact in the same Case Study');

    source.caseStudies[0].suggestedArtifactId = 'artifact-sample-plan';
    expect(validatePortfolioItemSource({ portfolioSource: source, proofSource: validProofSource }).failures)
      .toEqual([]);
  });

  test('accepts only Evidence Photograph as an image kind and keeps it through normalization', () => {
    const source = createValidSource();
    source.portfolioItems[0].image = { ...validPortfolioItem.image, kind: 'evidence-photograph' };
    source.caseStudies[0].image = { ...validCaseStudy.image, kind: 'stock' };

    const result = validatePortfolioItemSource({ portfolioSource: source, proofSource: validProofSource });
    expect(result.failures).toEqual([
      'assets/data/portfolio-source.json: Case Study "case-sample-program" image.kind must be "evidence-photograph" when present'
    ]);

    source.caseStudies[0].image = { ...validCaseStudy.image };
    const valid = validatePortfolioItemSource({ portfolioSource: source, proofSource: validProofSource });
    expect(valid.failures).toEqual([]);
    expect(valid.portfolioItems.find((item) => item.id === 'sample-deck').image.kind).toBe('evidence-photograph');
    expect('kind' in valid.portfolioItems.find((item) => item.id === 'case-sample-program').image).toBe(false);
  });

  test('returns one normalized, expanded, featured-order Portfolio Item representation', () => {
    const result = validatePortfolioItemSource({
      portfolioSource: createValidSource(),
      proofSource: validProofSource
    });

    expect(result).toMatchObject({
      failures: [],
      rawPortfolioItemCount: 1,
      caseStudyCount: 1,
      generatedPortfolioItemCount: 2
    });
    expect(result.portfolioItems.map((item) => item.id)).toEqual([
      'case-sample-program',
      'sample-deck'
    ]);
    expect(result.portfolioItems[0]).toMatchObject({
      id: 'case-sample-program',
      title: 'Sample Program Case Study',
      sourceType: 'case-study-page',
      sourceArtifact: 'case-sample-program.html',
      proof: {
        visibleProofLine: 'Connects objectives, activities, and evidence.'
      }
    });
    expect(result.portfolioItems[1].proof.visibleProofLine)
      .toBe('Uses a structured learning sequence.');
  });

  test('rejects structural drift, duplicate identities, invalid Practice Areas, and orphan Proof Points', () => {
    const source = createValidSource();
    source.schemaVersion = 2;
    source.portfolioItemCount = 9;
    source.featuredPortfolioItemIds = ['missing-item', 'missing-item'];
    source.portfolioItems.push({
      ...validPortfolioItem,
      title: '',
      practiceArea: 'Unknown Practice',
      image: { src: '', alt: '' }
    });
    source.caseStudies.push({
      ...validCaseStudy,
      id: 'case-second-program',
      pagePath: validCaseStudy.pagePath,
      outputPath: '../case-second-program.html',
      discussUrl: 'contact.html?portfolioItem=Hand%20written',
      absorbedPortfolioItemIds: ['missing-item'],
      artifacts: [
        validCaseStudy.artifacts[0],
        { ...validCaseStudy.artifacts[0], title: '' },
        null
      ]
    });

    const result = validatePortfolioItemSource({
      portfolioSource: source,
      proofSource: {
        ...validProofSource,
        itemOverrides: {
          ...validProofSource.itemOverrides,
          'missing-item': { visibleProofLine: 'This override has no generated Portfolio Item.' }
        }
      }
    });

    expect(result.failures).toContain('assets/data/portfolio-source.json: schemaVersion must be 1; received 2');
    expect(result.failures).toContain('assets/data/portfolio-source.json: portfolioItemCount must equal raw portfolioItems length; declared=9, actual=2');
    expect(result.failures).toContain('assets/data/portfolio-source.json: duplicate Portfolio Item id "sample-deck"');
    expect(result.failures).toContain('assets/data/portfolio-source.json: duplicate featured Portfolio Item id "missing-item"');
    expect(result.failures).toContain('assets/data/portfolio-source.json: featured Portfolio Item "missing-item" does not reference a generated Portfolio Item');
    expect(result.failures).toContain('assets/data/portfolio-source.json: Portfolio Item "sample-deck" is missing title');
    expect(result.failures).toContain('assets/data/portfolio-source.json: Portfolio Item "sample-deck" uses unknown Practice Area "Unknown Practice"');
    expect(result.failures).toContain('assets/data/portfolio-source.json: duplicate Case Study pagePath "case-sample-program.html"');
    expect(result.failures).toContain('assets/data/portfolio-source.json: Case Study "case-second-program" outputPath is derived by Case Study Publication; remove it from the source');
    expect(result.failures).toContain('assets/data/portfolio-source.json: Case Study "case-second-program" discussUrl is derived by Case Study Publication; remove it from the source');
    expect(result.failures).toContain('assets/data/portfolio-source.json: Case Study "case-second-program" absorbs missing Portfolio Item "missing-item"');
    expect(result.failures).toContain('assets/data/portfolio-source.json: duplicate Case Study "case-second-program" Artifact id "artifact-sample-plan"');
    expect(result.failures).toContain('assets/data/portfolio-source.json: Case Study "case-second-program" Artifact "artifact-sample-plan" is missing title');
    expect(result.failures).toContain('assets/data/portfolio-source.json: Case Study "case-second-program" Artifact "record 3" is missing id');
    expect(result.failures).toContain('assets/data/portfolio-proof-points.json: itemOverride "missing-item" does not reference a generated Portfolio Item');
  });

  test('allows a Case Study to replace a raw Portfolio Item with the same id', () => {
    const source = createValidSource();
    source.portfolioItems.push({ ...validPortfolioItem, id: validCaseStudy.id });
    source.portfolioItemCount = 2;

    const result = validatePortfolioItemSource({
      portfolioSource: source,
      proofSource: validProofSource
    });

    expect(result.failures).toEqual([]);
    expect(result.portfolioItems.map((item) => item.id)).toEqual([
      'case-sample-program',
      'sample-deck'
    ]);
    expect(result.portfolioItems[0]).toMatchObject({
      title: 'Sample Program Case Study',
      sourceArtifact: 'case-sample-program.html',
      sourceType: 'case-study-page'
    });
  });

  test('rejects empty sources, denied shipped Artifacts, and incomplete or inferred Proof Points before generation', () => {
    const empty = validatePortfolioItemSource({
      portfolioSource: {
        schemaVersion: 1,
        portfolioItemCount: 0,
        featuredPortfolioItemIds: [],
        portfolioItems: [],
        caseStudies: []
      },
      proofSource: validProofSource
    });
    expect(empty.failures).toContain('assets/data/portfolio-source.json: expected at least one Portfolio Item source record');

    const deniedSource = createValidSource();
    deniedSource.portfolioItems[0].sourceArtifact = 'assets/spreadsheets/portfolio/source-workbook.xlsx';
    deniedSource.caseStudies[0].artifacts[0].href = 'assets/private/unshipped.pdf';
    const denied = validatePortfolioItemSource({
      portfolioSource: deniedSource,
      proofSource: {
        practiceAreaDefaults: {
          'Learning Materials': { visibleProofLine: '', workQuality: [] },
          'Instructional Design': validProofSource.practiceAreaDefaults['Instructional Design']
        },
        itemOverrides: {
          'sample-deck': {
            impact: [
              { claim: 'Unsupported broad result.', confidence: 'inferred' },
              { confidence: 'direct' }
            ]
          }
        }
      }
    });

    expect(denied.failures).toEqual(expect.arrayContaining([
      'assets/data/portfolio-source.json: Portfolio Item "sample-deck" references a denied shipped Artifact source type: assets/spreadsheets/portfolio/source-workbook.xlsx',
      'assets/data/portfolio-source.json: Case Study "case-sample-program" Artifact "artifact-sample-plan" sourceArtifact is outside the Shipped Artifact Policy: assets/private/unshipped.pdf',
      'assets/data/portfolio-proof-points.json: Portfolio Item "sample-deck" is missing proof.visibleProofLine',
      'assets/data/portfolio-proof-points.json: Portfolio Item "sample-deck" is missing proof.workQuality evidence',
      'assets/data/portfolio-proof-points.json: Portfolio Item "sample-deck" impact proof 1 must be a direct, explicitly supported claim',
      'assets/data/portfolio-proof-points.json: Portfolio Item "sample-deck" impact proof 2 must be a direct, explicitly supported claim'
    ]));
  });

  test('throws one generation-facing error with all validation failures', () => {
    const source = createValidSource();
    source.portfolioItems[0].title = '';
    source.portfolioItems[0].sourceArtifact = '';

    expect(() => assertValidPortfolioItemSource({
      portfolioSource: source,
      proofSource: validProofSource
    })).toThrow(/Portfolio Item Source validation failed[\s\S]*missing title[\s\S]*missing sourceArtifact/);
  });
});

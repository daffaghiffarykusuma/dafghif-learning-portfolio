import type { PortfolioItem, ProofPoint } from './portfolio-item-source-validator.ts';

type Profile = { defaultRole: string; defaultDeliverables: string[]; defaultSkills: string[]; cvVerb: string };
const p = (cvVerb: string, defaultRole: string, defaultDeliverables: string[], defaultSkills: string[]): Profile => ({
  defaultRole, defaultDeliverables, defaultSkills, cvVerb
});

export const practiceAreaProfiles: Record<string, Profile> = {
  'Training Needs Analysis': p('Diagnosed', 'Diagnosed learning and performance gaps, translated findings into training priorities, and prepared design-ready recommendations.', ['needs analysis', 'gap diagnosis', 'learning priorities'], ['training needs analysis', 'performance consulting', 'competency mapping', 'learning design']),
  'Training Proposal': p('Developed', 'Converted learning needs into a structured proposal with objectives, program logic, delivery plan, and expected outcomes.', ['training proposal', 'program objectives', 'delivery plan'], ['proposal development', 'instructional design', 'curriculum planning', 'stakeholder communication']),
  'Instructional Design': p('Designed', 'Structured learning objectives, session flow, learner activities, practice tasks, and evidence of competency.', ['lesson plan', 'learning flow', 'practice activities'], ['instructional design', 'competency-based learning', 'activity design', 'assessment alignment']),
  'Curriculum Development': p('Built', 'Mapped competencies, learning sequence, program structure, and evidence requirements into a usable curriculum asset.', ['curriculum map', 'competency matrix', 'syllabus'], ['curriculum development', 'competency mapping', 'learning architecture', 'program design']),
  'Learning Materials': p('Created', 'Created facilitator-ready learning materials that convert concepts into structured explanations, activities, and learner prompts.', ['training deck', 'facilitator material', 'learner activities'], ['learning material development', 'presentation design', 'facilitation design', 'adult learning']),
  'Assessment & Evaluation': p('Designed', 'Designed assessment and evaluation tools to measure learner understanding, behavior, quality, or decision readiness.', ['assessment tool', 'evaluation form', 'scoring structure'], ['assessment design', 'learning evaluation', 'rubric design', 'measurement']),
  'Learning Analytics': p('Built', 'Converted learning data, response inputs, or budget assumptions into analysis-ready dashboards and decision tools.', ['analysis dashboard', 'calculation model', 'decision report'], ['learning analytics', 'dashboard design', 'Kirkpatrick evaluation', 'spreadsheet modeling']),
  'L&D Strategy': p('Framed', 'Framed learning products, business goals, capability priorities, and growth logic into an actionable L&D plan.', ['strategy plan', 'business roadmap', 'portfolio positioning'], ['L&D strategy', 'business planning', 'program portfolio design', 'go-to-market planning']),
  'Mentoring & Coaching': p('Structured', 'Structured mentoring activities, reflection prompts, and action planning tools to help learners move from insight to execution.', ['mentoring workbook', 'reflection prompts', 'action plan'], ['mentoring design', 'coaching tools', 'workbook design', 'learner reflection']),
  'Presentation Design': p('Designed', 'Organized complex ideas into a clear slide narrative, evidence structure, and presentation-ready flow.', ['presentation template', 'slide narrative', 'pitch structure'], ['presentation design', 'storytelling', 'visual communication', 'pitch design']),
  'Custom Training & Workshops': p('Delivered', 'Designed and delivered applied training or workshop experiences using practical activities, facilitation, and implementation support.', ['workshop design', 'facilitation plan', 'participant activities'], ['training facilitation', 'workshop design', 'experiential learning', 'program delivery']),
  'Review: Legacy Project': p('Created', 'Produced an earlier portfolio item that demonstrates applied program, people, or learning operations capability.', ['legacy project artifact', 'operational framework', 'implementation support'], ['program design', 'people development', 'operations improvement', 'stakeholder collaboration']),
  'Mentoring & Speaking': p('Created', 'Designed a mentoring or speaking asset that helps learners build confidence, communication, and professional influence.', ['speaking material', 'mentoring prompts', 'reflection activities'], ['mentoring', 'public speaking', 'career development', 'storytelling'])
};

const matchRule = (text: string, rules: readonly [readonly string[], string][], fallback: string) =>
  rules.find(([keys]) => keys.some((k) => text.includes(k)))?.[1] ?? fallback;

const AUDIENCE_RULES: readonly [readonly string[], string][] = [
  [['smk'], 'vocational students'],
  [['msme', 'umkm'], 'MSME owners and entrepreneurs'],
  [['student', 'graduate', 'scholarship'], 'students and early-career talent'],
  [['manager', 'supervisor', 'leader'], 'managers and team leaders'],
  [['crew', 'maritime', 'onboard'], 'maritime professionals'],
  [['entrepreneur', 'startup', 'business'], 'entrepreneurs and startup founders'],
  [['sales'], 'sales teams'],
  [['corporate', 'workplace', 'employee'], 'working professionals']
];
const HINT_RULES: readonly [readonly string[], string][] = [
  [['needs', 'gap'], 'Clarified the real performance gap before investing in training design or delivery.'],
  [['dashboard', 'learning data'], 'Improved visibility into learning data so decisions, remediation, and program improvements could be made faster.'],
  [['assessment', 'rubric', 'post-test', 'feedback'], 'Made learning outcomes and participant experience easier to measure, compare, and improve.'],
  [['proposal', 'business plan', 'marketing plan'], 'Turned learning ideas into a clearer plan for stakeholder alignment, delivery, and business decision-making.'],
  [['workbook', 'worksheet', 'template'], 'Gave learners and facilitators practical tools for reflection, planning, and follow-through.'],
  [['bootcamp', 'program', 'seminar', 'workshop'], 'Supported applied learning through structured activities, facilitation, and practical implementation tasks.']
];

const inferTools = (item: Pick<PortfolioItem, 'title' | 'description' | 'practiceArea' | 'sourceArtifact'>) => {
  const src = (item.sourceArtifact || '').toLowerCase();
  const txt = `${item.title} ${item.description} ${item.practiceArea}`.toLowerCase();
  const tools: string[] = [];
  if (src.endsWith('.xlsx') || src.includes('portfolio-viewers') || txt.includes('dashboard') || txt.includes('calculator')) tools.push('Excel or Google Sheets');
  if (src.endsWith('.pptx') || txt.includes('deck') || txt.includes('presentation') || txt.includes('pitch')) tools.push('PowerPoint or Google Slides');
  if (src.endsWith('.pdf')) tools.push('PDF learning artifact');
  if (txt.includes('ai ') || txt.includes(' ai') || txt.includes('sentiment')) tools.push('AI-enabled analysis concepts');
  return tools;
};

const SCALE_RE = /\b\d{1,3}(?:,\d{3})?\+?\b/g;

export const createAiContextPortfolioItem = (item: PortfolioItem) => {
  const profile = practiceAreaProfiles[item.practiceArea] || practiceAreaProfiles['Learning Materials'];
  const rawText = `${item.title} ${item.description}`, lower = rawText.toLowerCase();
  const audience = matchRule(lower, AUDIENCE_RULES, 'learners, teams, or program stakeholders');
  const applicationHint = matchRule(lower, HINT_RULES, 'Converted a learning topic into a usable artifact that supports understanding, practice, and application.');
  const outcomeEvidence: ProofPoint[] = item.proof.impact.filter((e) => e.claim && e.confidence === 'direct');
  const evidenceClause = outcomeEvidence[0]?.claim
    ? `with supported outcome evidence: ${outcomeEvidence[0].claim}`
    : `with a non-proof AI application hint: ${applicationHint}`;

  return {
    id: item.id, title: item.title, practiceArea: item.practiceArea, tags: item.tags,
    publicDescription: item.description, sourceArtifact: item.sourceArtifact,
    aiContext: {
      evidenceLevel: 'inferred from structured portfolio source', role: profile.defaultRole, audience,
      deliverables: profile.defaultDeliverables,
      skills: [...new Set([...profile.defaultSkills, ...item.tags.map((t) => t.replace(/-/g, ' '))])],
      tools: inferTools(item),
      scaleSignals: rawText.match(SCALE_RE) ?? [],
      aiHint: { evidenceLevel: 'inferred non-proof drafting hint', application: applicationHint },
      outcomeEvidence, proof: item.proof,
      cvBullet: `${profile.cvVerb} ${item.title} as a ${item.practiceArea.toLowerCase()} portfolio item, creating practical context for ${audience}, ${evidenceClause}`
    }
  };
};

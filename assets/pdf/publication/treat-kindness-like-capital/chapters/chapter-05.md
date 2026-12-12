# Part III: Engineer Kindness Into Company Systems

> **Part III Core Thesis:** Relying on individual managers to be nicer collapses whenever deadlines tighten or leadership changes. Companies deliver reliable, scalable altruism only by embedding evidence-based fairness across the four core pillars of the employee lifecycle: Entry (Chapter 5), Daily Work (Chapter 6), Growth (Chapter 7), and Evaluation (Chapter 8).

---

# Chapter 5: Fair Doors: Eliminating Human and Algorithmic Bias in Hiring

Part II showed how to diagnose root causes before prescribing remedies and apply Effective Altruism's ITN Filter (Importance, Tractability, and Neglectedness) to direct limited budgets toward the highest-leverage human problems. Part III now moves inside the operating engine of the company. Asking individual managers to "be nicer" breaks down whenever deadlines tighten or leadership changes. Companies deliver reliable, scalable altruism only by embedding evidence-based fairness across the four core pillars of the employee lifecycle: **Entry (Chapter 5), Daily Work (Chapter 6), Growth (Chapter 7), and Evaluation (Chapter 8)**.

We start at the front door.

Imagine a Thursday afternoon hiring debrief at a growing logistics and technology firm. Four leaders evaluate finalists for an Operations Planning Lead role. One finalist, Maya, spent six years managing regional warehouse schedules after graduating from a public university outside the capital. In her case exercise, she isolated a routing bottleneck that had drained inventory buffers for three quarters and proposed a clean prioritization rule to fix it. Within four minutes, however, the hiring manager shakes his head. "She is sharp," he says, "but I did not feel the executive polish we want. She seemed hesitant early on, and I am not sure she fits our culture." Two panelists, who never submitted independent scores beforehand, nod in agreement. The offer goes to a smoother, extroverted finalist from an elite private university whose technical analysis was thinner, but who reminded the hiring manager of himself at thirty.

Nobody in that room sees the quieter exclusion two weeks earlier. Before a single recruiter opened a resume, the company's new artificial intelligence (AI) screener ranked 640 applications and auto-rejected 480. Trained on five years of past hires from a predominantly male, top-university cohort, the algorithm penalized career gaps, non-linear job titles, and unfamiliar schools. Maya barely cleared the cutoff; dozens of equally capable applicants never reached human eyes. Weeks later, rejected candidates receive either a cold form email or silence.

Hiring is the highest-leverage ethical touchpoint a company controls. Every selection decision affects dozens or hundreds of livelihoods while determining who holds internal authority for years. Through Chapter 4's ITN lens, hiring pairs high Importance and proven Tractability with deep Neglectedness: firms pour budgets into employer-branding videos while running chaotic interviews behind closed doors. Most organizations stay trapped between gut-feel interviews that reward similarity and unaudited AI screeners that scale historical bias while ghosting rejected applicants. How can companies turn recruitment into a rigorously fair, bias-resistant, and human-respecting system that also hires stronger talent?

**Structured competency-based selection paired with calibrated behavioral rubrics and human-in-the-loop AI governance simultaneously maximizes predictive hiring accuracy and treats every applicant with measurable fairness and dignity.** When leaders treat kindness like capital at the hiring door, ethical stewardship and talent performance converge: the exact disciplines that protect applicants from arbitrary luck and hidden algorithmic exclusion are the exact disciplines that predict superior work on the job.

---

## 5.1 Unstructured Interviews Fail Both Predictive Accuracy and Basic Fairness

Unstructured, conversational interviews fail both business accuracy and basic fairness; replacing them with structured competency-based selection more than doubles a company's predictive power while narrowing unfair subgroup disparities. For decades, executives defended casual interviews under the belief that seasoned managers possessed an intuitive instinct for talent. Peer-reviewed selection science decisively refutes that belief.

The modern empirical benchmark is the meta-analytic recalibration by Paul Sackett, Charlene Zhang, Christopher Berry, and Filip Lievens (2022) in the *Journal of Applied Psychology*. For decades, HR relied on legacy reviews (such as Schmidt and Hunter, 1998) that placed general cognitive ability far above all alternatives at a validity of .51. Sackett et al. (2022) proved those legacy estimates systematically overcorrected for range restriction by .10 to .20 correlation points. Applying rigorous corrections reshaped the hiring leaderboard.

In Sackett et al.'s (2022) updated Table 3 operational validity rankings, **structured interviews rank first (`ρ = .42`)**, followed by job knowledge tests (`ρ = .40`), empirically keyed biodata (`ρ = .38`), work sample tests (`ρ = .33`), cognitive ability tests (`ρ = .31`), and integrity tests (`ρ = .31`). By contrast, conscientiousness falls to `ρ = .19`, **unstructured interviews drop to `ρ = .19`**, and years of job experience collapses to `ρ = .07`. As Figure 5.1 shows, moving from unstructured chats (`.19`) to structured interviews (`.42`) **more than doubles (2.2x)** predictive validity.

![Figure 5.1: Structured interviews more than double the operational validity of unstructured interviews](../visuals/fig-05-1.svg)

These numbers expose a costly contradiction in corporate hiring. Employers routinely screen resumes by years of experience (`ρ = .07`) and school pedigree, then choose finalists via unstructured interviews (`ρ = .19`). Without standardized prompts and scoring anchors, interviewers form snap verdicts within minutes based on polish or shared background, then fish for confirming evidence. Sackett et al. (2022) also dissolved the supposed "validity-diversity trade-off": by pairing updated validities with subgroup difference analyses, they showed that structured interviews (`ρ = .42`), job knowledge tests (`ρ = .40`), and work samples (`ρ = .33`) now outperform cognitive ability (`ρ = .31`) while typically generating smaller demographic score gaps when standardized.

Executives often object: *"Structured interviews feel robotic and kill chemistry."* That confuses **structural rigor** with **emotional coldness**. Warmth belongs in the opening five minutes (welcoming the candidate and clarifying the agenda) and the final ten minutes (candid Q&A). Structure governs the evaluation core so every applicant answers identical job-relevant prompts scored against explicit anchors. As for "chemistry," ask whether it predicts execution under pressure or merely rewards shared upbringing.

---

## 5.2 Unaudited AI Screening Scales Hidden Discrimination at Machine Speed

Deploying unaudited AI screening does not remove human prejudice; it launders historical bias through opaque algorithms, scales exclusion across every applicant instantly, and creates severe regulatory exposure. Overwhelmed by hundreds of resumes per posting, companies increasingly buy commercial AI resume parsers, automated scoring platforms, or video-analysis tools marketed as "bias-free." Without independent stage-level audits and formal privacy governance, those tools routinely convert past workplace inequities into automated rejection engines.

In a foundational audit published at the 2020 ACM Conference on Fairness, Accountability, and Transparency (*ACM FAT\**), Manish Raghavan, Solon Barocas, Jon Kleinberg, and Karen Levy (2020) evaluated the public claims and validation practices of commercial algorithmic hiring vendors. Their study exposed a wide gap between vendors' "de-biasing" marketing language and verifiable technical or legal validation. Many vendors offered scant transparency into how historical training labels were constructed, which proxies entered the model, or whether predicted scores validated against actual job performance.

Even when engineers delete protected demographic attributes such as gender, race, or age, supervised algorithms quietly reconstruct them through **proxy features**. A model trained on five years of historical "top hires" or "fast promotions" learns whatever patterns dominated past decisions: elite university names, uninterrupted full-time work histories, specific postal codes, or familiar resume wording. Human bias is sporadic and slow; algorithmic proxy bias executes silently and identically on every application in milliseconds.

To catch hidden proxy discrimination before it empties your talent pipeline, organizations must institutionalize **Disparate Impact Stage Auditing** using the widely adopted **four-fifths (80%) selection-ratio benchmark** (originating in the U.S. Uniform Guidelines on Employee Selection Procedures, 1978) as a proactive internal alarm. People Analytics teams calculate the pass-through rate of each demographic or non-traditional candidate group at *every individual hiring gate*. Whenever any group's stage pass-through rate falls below 80% (`0.80`) of the highest-passing comparison group, the organization flags a breach and halts the offending filter for immediate inspection.

Consider a parameterized **`[Worked Model]`** showing how stage auditing isolates harm hidden by aggregate reports. Suppose a company screens 1,000 analyst applicants: 500 from a traditional pedigree baseline (`BL`) and 500 from underrepresented or non-traditional backgrounds (`AC`). In Figure 5.2, Stage 1 (minimum job eligibility) passes 92% versus 90% (`0.98` ratio), Stage 3 (blind work sample) passes 42% versus 40% (`0.95`), and Stage 4 (calibrated human panel) extends offers to 35% versus 34% (`0.97`). Yet at Stage 2, an unaudited AI screener passes 48% of traditional resumes against 24% of non-traditional resumes, a `-24 percentage point` drop and `0.50` selection ratio breaching the `0.80` rule. Cumulative final offers therefore fall to 6.6% versus 3.0% (overall ratio `0.45`). Without stage variance pins, executives often misdiagnose that gap by retraining fair Stage 4 interviewers while leaving the broken Stage 2 proxy filter running untouched.

![Figure 5.2: Stage-by-stage pass-through audit catches algorithmic proxy disparity before human shortlisting](../visuals/fig-05-2.svg)

Rigorous AI hiring governance is also an explicit legal mandate across global and fast-growing Asian markets:

* **European Union GDPR (Articles 22 and 35):** Article 22 restricts subjecting individuals to decisions based *solely* on automated processing, including profiling, that produce legal or similarly significant effects such as hiring denial. Article 35 mandates a formal **Data Protection Impact Assessment (DPIA)** before launching high-risk automated evaluation systems.
* **Indonesia's Personal Data Protection Law (UU PDP, Law No. 27 of 2022):** Southeast Asian organizations operate under equally concrete statutory duties. **UU PDP Article 10(1)** grants every Personal Data Subject the explicit right to object to any decision-making action based *solely* on automated processing, including profiling, that carries legal or significant impacts. Simultaneously, **UU PDP Article 34(2)(a)** legally requires Personal Data Controllers (*Pengendali Data Pribadi*) to conduct a formal **Data Protection Impact Assessment (DPIA)** whenever automated decision-making produces legal or significant effects.

Treating compliance and kindness as allies makes governance straightforward: require a signed DPIA before turning on any AI screening feature, prohibit solely automated rejections, scrub proxy fields, and enforce an automatic kill-switch whenever a stage's four-fifths ratio dips below `0.80`.

---

## 5.3 Behavioral Rubrics and Decision Hygiene Cut Arbitrary Assessor Noise

Even with structured questions and audited software, hiring fairness breaks down if companies leave **judgment noise** unchecked. Replacing holistic impressions with **decision hygiene**, anchored behavioral rubrics, and pre-hiring assessor calibration collapses arbitrary scoring luck so candidates are judged on job evidence rather than which interviewer happened to sit across the table.

In *Noise: A Flaw in Human Judgment*, Daniel Kahneman, Olivier Sibony, and Cass Sunstein (2021) draw a vital distinction between **bias** (systematic skew in one direction, such as penalizing career breaks) and **noise** (unwanted random scatter across judgments that should agree). Two interviewers assessing the same candidate can be completely free of demographic prejudice yet still hand in wildly contradictory verdicts driven by mood, fatigue, personal pet peeves, or leniency habits.

Empirical research reveals that uncalibrated human rating noise is enormous. In a landmark variance decomposition published in the *Journal of Applied Psychology*, Steven Scullen, Michael Mount, and Maynard Goff (2000) analyzed two large multi-rater managerial datasets to isolate what drives human performance ratings. Across the two datasets, **idiosyncratic rater effects accounted for 62% and 53% of total rating variance**, whereas the evaluated individual's **actual performance accounted for only 21% and 25%**. We revisit Scullen et al. (2000) in Chapter 8 for annual appraisals, yet its implication for recruitment is immediate: without behavioral anchors and calibration, more than half of a candidate's rating reflects rater idiosyncrasy rather than candidate capability.

To reduce judgment noise systematically, Kahneman et al. (2021) recommend **decision hygiene** structured through a **Mediating Assessments Protocol**. In hiring, four concrete practices operationalize decision hygiene immediately:

1. **Lock a Competency Blueprint Before Sourcing:** Define four to six observable competencies proven to drive role performance before reviewing resumes. Ban ambiguous labels like "executive presence" or "culture fit," which act as magnets for rater noise.
2. **Embed Realistic Work Samples:** Incorporate a brief, job-relevant task (`ρ = .33` validity in Sackett et al., 2022), such as diagnosing an operational bottleneck, drafting a client memo, or analyzing a clean sample dataset, so candidates demonstrate real work rather than interview rehearsal.
3. **Score With Anchored 1-to-4 Behavioral Rubrics:** Attach observable behavioral evidence to every score level so a `3` means the same thing to every assessor. Table 5.1 contrasts clear behavioral anchors against vague intuition.
4. **Enforce Independent Pre-Debrief Scoring and Calibration:** Require every assessor to submit written evidence and numeric 1-to-4 ratings into the applicant tracking system *before* viewing peers' notes or entering the debrief room. This single guardrail neutralizes the **HiPPO effect** (Highest-Paid Person's Opinion), preventing junior panelists from conforming to senior leaders. Debriefs then focus strictly on gaps wider than 1.0 point, demanding observable behavioral evidence rather than gut feelings.

| Level | Rubric Label | Observable Behavioral Anchor (*Example: Analytical Problem Framing*) |
| :---: | :--- | :--- |
| **1** | **Below Standard** | Jumps straight to solutions without defining the problem; ignores contradictory evidence; confuses surface symptoms with root causes even after prompting. |
| **2** | **Developing** | Names visible symptoms and basic constraints accurately, yet misses core trade-offs or relies on unverified assumptions without flagging uncertainty. |
| **3** | **Meets Hiring Bar** | Frames the problem clearly before recommending fixes; separates environmental barriers from skill gaps; reasons logically from data and states key trade-offs. |
| **4** | **Exceeds Bar** | Synthesizes complex data into a crisp, non-overlapping diagnosis; anticipates second-order operational risks unprompted; proposes a realistic, testable plan with clear metrics. |

*Table 5.1: Illustrative 4-level anchored behavioral rubric replacing vague trait labels (`[Worked Template]`).*

Figure 5.3 presents a conceptual comparison of four assessors evaluating five finalists under uncalibrated chats versus calibrated behavioral rubrics (`[Conceptual: E5.3, E8.2]`). In Panel A, uncalibrated ratings sprawl across an average 2.0-point spread on a 4.0 scale, causing **Candidate 3** (the Data Analyst) to be misranked and overlooked because two harsh or distracted raters submitted low scores (`1.3` and `2.1`). In Panel B, anchored rubrics and independent pre-meeting scoring collapse average spread to `0.4` points, surfacing Candidate 3 as the strongest performer (`3.6` consensus mean).

![Figure 5.3: Decision hygiene and calibrated behavioral rubrics collapse arbitrary inter-rater scoring spread](../visuals/fig-05-3.svg)

Before launching a major hiring cycle, run a **45-minute assessor calibration session**. Ask panel members to independently score two anonymized sample work tasks using the 1-to-4 rubric, then compare ratings openly and reconcile discrepancies around concrete behaviors. That brief upfront discipline protects candidates from interviewer lottery luck while dramatically speeding up hiring debriefs.

---

## 5.4 Treating Rejected Candidates With Dignity Is High-Tractability Altruism

Treating the 95% to 99% of applicants who are not hired with transparency, timeliness, and respect is one of the highest-tractability, most neglected acts of corporate altruism available to any executive team. Every open role invites dozens or hundreds of people to prepare after hours, manage quiet financial stress, and entrust your team with their time. Yet companies lavish care on the single offer recipient while leaving nearly everyone else in a silent black hole.

Viewed through Effective Altruism's **ITN Filter** (MacAskill, 2015; Chapter 4), rejected-candidate dignity stands out immediately:

* **Importance:** A company hiring 50 people annually routinely evaluates 5,000 or more applicants. Weeks of ghosting after multi-round interviews and exploitative unpaid multi-day "take-home projects" inflict real stress and lost income on job seekers.
* **Neglectedness:** Recruiting scorecards track *time-to-fill* and *offer-acceptance rate*, leaving rejected candidates' experience unmeasured and invisible to executives.
* **Tractability:** Publishing salary bands, capping unpaid assessments, enforcing a 5-business-day status update SLA, and sending brief rubric-anchored finalist feedback require virtually zero capital expenditure while yielding immediate human relief.

Ignoring candidate dignity also carries measurable business harm. As established in Chapter 1 through meta-analytic research on **psychological contract breach** (Robinson & Rousseau, 1994; Zhao et al., 2007), gaps between espoused corporate values and lived behavior breed swift cynicism and distrust. Proclaiming a "people-first culture" on your careers page while ghosting finalists or extracting 15 hours of free consulting disguised as an "assessment" signals to the external talent market and future customers that your kindness is performative.

To make fairness operational across every touchpoint, embed the **Human-in-the-Loop Fair Hiring Protocol** across five stages and three governance lanes, illustrated in Figure 5.4 (`[Conceptual: E5.2, E5.3]`):

1. **Upfront Clarity at Sourcing:** Publish a realistic salary range, core job competencies, interview stages, and target timeline before candidates invest hours applying. Withholding pay ranges wastes everyone's time and disproportionately disadvantages applicants without insider networks.
2. **Time-Capped, Ethical Work Samples:** Limit unpaid assessments strictly to **60 to 120 minutes** using simulated problems rather than live proprietary company projects. Whenever a senior role genuinely requires a multi-hour deliverable, pay finalists fairly and pledge never to deploy rejected submissions commercially.
3. **Human Decision Authority:** Automated tools may support scheduling or audited minimum eligibility checks, never issue final unappealable rejections. Human reviewers retain explicit accountability for borderline and appealed cases, satisfying GDPR Article 22 and UU PDP Article 10.
4. **Transparent Data-Privacy Consent:** Explain in plain language what applicant data is collected, whether AI touches it, how candidates can request human review or deletion, and when records expire. Prohibit vendors from training commercial AI models on candidate data without explicit consent.
5. **Zero-Ghosting Closure SLA and Rubric Feedback:** Commit to a **5-business-day response SLA** after every interview stage. For finalists who completed structured interviews or work samples without receiving an offer, share a respectful closure note citing one observable strength and one specific job-rubric gap where the selected candidate provided stronger evidence.

![Figure 5.4: Human-in-the-loop governance embeds transparency, bias audits, and dignity checkpoints across every hiring stage](../visuals/fig-05-4.svg)

Corporate legal teams sometimes object: *"Giving feedback to rejected candidates increases lawsuit risk; isn't silent boilerplate safer?"* That fear holds true only when hiring relies on subjective gut feelings, where loose remarks like *"not a culture fit"* create real liability. When selection runs on anchored behavioral rubrics, brief, HR-checked feedback tied strictly to job-relevant evidence *lowers* grievance risk by demonstrating transparent procedural justice while giving rejected applicants actionable insight they can carry into their next interview.

---

## Chapter 5 Executive Summary (Key Takeaways)

* **Structured Selection Doubles Accuracy and Advances Fairness:** Sackett, Zhang, Berry, and Lievens (2022) prove that structured interviews (`ρ = .42`) rank first in operational validity, more than doubling unstructured interviews (`ρ = .19`) and vastly outperforming years of job experience (`ρ = .07`), while narrowing subgroup gaps compared with relying on cognitive tests alone.
* **Unaudited AI Scales Proxy Bias and Legal Exposure:** Raghavan et al. (2020) expose wide gaps between commercial AI "de-biasing" claims and rigorous validation. Organizations must run stage-by-stage four-fifths (`0.80`) pass-through audits, scrub proxy features, ban solely automated rejections, and complete mandatory DPIAs under EU GDPR (Articles 22 and 35) and Indonesia's UU PDP (Law No. 27 of 2022, Articles 10 and 34).
* **Decision Hygiene Collapses Arbitrary Rater Noise:** Because uncalibrated ratings reflect idiosyncratic rater variance (`53% to 62%`) far more than true performance (`21% to 25%`; Scullen et al., 2000), hiring panels must lock 4 to 6 observable competencies, score with 1-to-4 anchored rubrics, and submit ratings independently before calibration debriefs (Kahneman et al., 2021).
* **Rejected-Candidate Dignity Delivers High-ITN Care:** Upfront pay bands, time-capped assessments, a 5-business-day closure SLA, and concise rubric-based feedback protect thousands of non-hired applicants at minimal cost.

---

## Executive One-Page Tool 5.1: The Fair Selection and AI-Ethics Governance Checklist

*Apply this mandatory gate checklist before opening any requisition or enabling any recruitment software. No hiring funnel launches until all five gates pass.*

| Governance Gate | Required Operational Standard | Owner | Verification Artifact | Status |
| :--- | :--- | :--- | :--- | :---: |
| **1. Competency Blueprint** | 4 to 6 observable job competencies locked prior to sourcing; vague traits ("culture fit," "polish") removed; pay range and timeline published in job ad. | Hiring Manager + Talent Partner | Signed Requisition Blueprint & Job Ad | `[ ]` Pass / `[ ]` Hold |
| **2. Anchored Rubric & Calibration** | Standardized prompts and time-capped (<= 2 hr or paid) work sample tied to 1-to-4 behavioral anchors; 45-min panel calibration completed; independent ATS pre-scoring enabled. | Panel Lead + HRBP | 1-4 Rubric Sheet & ATS Blind-Score Toggle | `[ ]` Pass / `[ ]` Hold |
| **3. Stage-by-Stage Bias Audit** | Funnel pass-through tracked per gate across demographic and non-traditional groups; kill-switch pauses any gate or AI filter falling below `0.80` selection ratio. | People Analytics + Talent Ops | Quarterly 4/5ths Funnel Variance Report | `[ ]` Pass / `[ ]` Hold |
| **4. Privacy & AI Compliance** | Proxy features (alumni, postal code, age, gaps) stripped; DPIA signed before AI activation; applicant notice, consent, and human-review appeal path live (GDPR Art. 22/35; UU PDP Art. 10/34). | Legal / DPO + HR Tech Lead | Signed DPIA & Applicant Privacy Notice | `[ ]` Pass / `[ ]` Hold |
| **5. Candidate Dignity & SLA** | 5-business-day post-interview update SLA enforced; rubric-linked closure feedback sent to interviewed finalists; applicant data retention limit active. | Recruiting Lead | Monthly SLA & Candidate Dignity NPS | `[ ]` Pass / `[ ]` Hold |

**Gate Sign-Off:** Requisition / Tool: `_____________________` | Quarter: `Q__ / 20__` | Hiring Lead: `_____________________` | People / DPO Approval: `_____________________`
*(Escalation Rule: Any single `Hold` pauses automated screening or delays opening until resolved within 5 business days.)*

---

## Bridge to Chapter 6

Opening fair, bias-resistant doors ensures that talent enters your organization through merit and dignity rather than luck or opaque algorithms. Yet fair hiring collapses in value if the people you carefully select walk into a daily workplace engineered for chronic overload, always-on messaging, and silent isolation. Recruiting stronger talent into an unsustainable workload simply burns out better people faster. **Chapter 6: Designing Sustainable Work** moves to the second pillar of Part III, showing how to replace surface coping perks with primary work redesign, Job Demands-Resources balance, and psychosocial safety.

---

## References

European Parliament and Council of the European Union. (2016). *Regulation (EU) 2016/679 of the European Parliament and of the Council (General Data Protection Regulation, Articles 22 and 35)*. Official Journal of the European Union.

Kahneman, D., Sibony, O., & Sunstein, C. R. (2021). *Noise: A flaw in human judgment*. Little, Brown Spark.

MacAskill, W. (2015). *Doing good better: How effective altruism can help you make a difference*. Gotham Books.

Raghavan, M., Barocas, S., Kleinberg, J., & Levy, K. (2020). Mitigating bias in algorithmic hiring: Evaluating claims and practices. *Proceedings of the 2020 ACM Conference on Fairness, Accountability, and Transparency (FAT\*)*, 469-481. https://doi.org/10.1145/3351095.3372828

Republic of Indonesia. (2022). *Law of the Republic of Indonesia Number 27 of 2022 on Personal Data Protection (Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi, Articles 10 and 34)*. State Gazette of the Republic of Indonesia.

Robinson, S. L., & Rousseau, D. M. (1994). Violating the psychological contract: Not the exception but the norm. *Journal of Organizational Behavior*, 15(3), 245-259.

Sackett, P. R., Zhang, C., Berry, C. M., & Lievens, F. (2022). Revisiting meta-analytic estimates of validity in personnel selection: Addressing systematic overcorrection for restriction of range. *Journal of Applied Psychology*, 107(11), 2040-2068.

Schmidt, F. L., & Hunter, J. E. (1998). The validity and utility of selection methods in personnel psychology: Practical and theoretical implications of 85 years of research findings. *Psychological Bulletin*, 124(2), 262-274.

Scullen, S. E., Mount, M. K., & Goff, M. (2000). Understanding the latent structure of job performance ratings. *Journal of Applied Psychology*, 85(6), 956-970.

U.S. Equal Employment Opportunity Commission, Civil Service Commission, Department of Labor, & Department of Justice. (1978). *Uniform Guidelines on Employee Selection Procedures*, 29 C.F.R. § 1607.4(D).

Zhao, H., Wayne, S. J., Glibkowski, B. C., & Bravo, J. (2007). The impact of psychological contract breach on work-related outcomes: A meta-analysis. *Personnel Psychology*, 60(3), 647-680.

# Book Style Guide & IBCS Visualization Contract

**Title:** *Treat Kindness Like Capital: Why Effective Altruism Outperforms Every Corporate Perk*  
**Author:** Daffa Ghiffary Kusuma  
**Language:** English (International Executive & Practitioner Standard)

---

## 1. Hard Editorial Rules (Zero-Tolerance Checks)

1. **ZERO EM-DASHES (Unicode `U+2014`, HTML em-dash entities, or double hyphens used as punctuation):**
   * Never use an em-dash anywhere in chapter prose, headings, blockquotes, tables, footnotes, Mermaid blocks, or SVG text.
   * Never substitute double hyphens as punctuation dashes.
   * Use commas, colons, semicolons, parentheses, or clean period-separated sentences instead.
2. **Minto Pyramid Discipline (Top-Down, Answer First):**
   * Open every chapter with a crisp **SCQA** (Situation, Complication, Question, Answer) woven into engaging executive narrative (do not use robotic labels like "S:" or "C:" in final book prose; let the narrative flow naturally while clearly delivering the Answer / Governing Thought by the end of the opening section).
   * Begin every major section (`##`) with an **IBCS Action Heading (SAY)** that states the section's governing claim, followed immediately by the core answer in the opening paragraph before unpacking supporting MECE arguments and evidence.
   * End every chapter with a concise **Chapter Executive Summary (Key Takeaways)**, a complete **Executive One-Page Tool**, a **Bridge to the Next Chapter**, and a **References** list.
3. **Scientific Authority & Zero Fabrication:**
   * Back every empirical claim with verified peer-reviewed studies from [evidence-registry.md](file:///C:/Users/Lenovo/Documents/VS%20Code%20Projetcs/dafghif-learning-portfolio/assets/pdf/publication/treat-kindness-like-capital/evidence-registry.md) using inline APA-style citations, e.g., `(Fleming, 2024)` or `Sackett et al. (2022)`.
   * **Never invent study statistics, survey percentages, or paper titles.**
   * Any illustrative company budget, P&L calculation, ROTI waterfall, or hypothetical scenario MUST be explicitly labeled **`Worked Model`** in prose and in the SVG subtitle/footer so readers clearly distinguish verified empirical findings from parameterized business templates.
   * Report effect-size limitations honestly (e.g., Eby et al., 2008 on small standalone mentoring effects; Alliger et al., 1997 on weak reaction-to-transfer correlations).
4. **Voice, Tone & Depth:**
   * Authoritative, clear, compassionate yet analytically sharp (similar to Adam Grant, Daniel Kahneman, and William MacAskill writing for CEOs, CFOs, CHROs, and HR consultants).
   * Target **3,000 to 4,200 words per chapter** of rich, publication-ready prose (no bullet-only outline stubs!). Include concrete workplace vignettes, nuanced objection-rebuttals, and immediately usable executive tools.

---

## 2. IBCS® SVG Visualization Contract (UNIFY / EXPRESS / CONDENSE / CHECK / SIMPLIFY)

Every figure must be saved as a standalone, valid XML SVG file at `assets/pdf/publication/treat-kindness-like-capital/visuals/fig-XX-Y.svg` and embedded in the chapter markdown as:

```markdown
![Figure X.Y: Clear action title without em-dashes](../visuals/fig-XX-Y.svg)
```

### Mandatory SVG Layout & Visual Grammar
* **Canvas:** `viewBox="0 0 960 540"` (use `960 600` if extra vertical space is needed for dense tables/small multiples), explicit `width="960"` and `height="540"` (or `600`), `xmlns="http://www.w3.org/2000/svg"`, clean `<rect width="100%" height="100%" fill="#FFFFFF"/>`.
* **Typography:** `font-family="'Segoe UI', 'Helvetica Neue', Arial, sans-serif"`.
  * Header Line 1 (Metadata + Units + `[Empirical]` or `[Worked Model]`): `13px`, `#555555`, `y="32"`.
  * Header Line 2 (IBCS SAY Action Title, bold, max ~78 chars per line or cleanly wrapped on two lines): `18px`, `font-weight="700"`, `#111111`, `y="58"`.
  * Header Separator Line: `<line x1="40" y1="76" x2="920" y2="76" stroke="#202020" stroke-width="1.5"/>` (shift down to `y="96"` if title wraps to 2 lines).
  * Data Labels: `12px–13px`, direct on bars/points (no cluttered legend boxes where direct labels fit cleanly).
  * Footer Source Line: `11px`, `#666666`, `y="520"` (or `height - 20`), clearly citing the exact paper/year or `Worked Model` parameters.
* **Exact IBCS Semantic Palette (UNIFY):**
  * `#202020` Solid Charcoal: Actual / Primary Series (`AC`)
  * `#B8B8B8` Light Gray: Baseline / Prior / Comparison (`BL` / `PY`)
  * `#FFFFFF` fill + `#202020` 2px stroke: Target / Plan / Benchmark (`PL`)
  * `#2E7D32` Semantic Green: Favorable Variance / Gain / High-ITN Priority (`+Δ`)
  * `#C62828` Semantic Red: Unfavorable Variance / Harm / Waste (`-Δ`)
  * `#1565C0` Highlight Blue: Callout Annotation / Counterfactual Focus
  * `#F5F5F5` Soft Neutral: Subtle callout box or alternating table row tint only (never heavy colored backgrounds).
* **Axis & Integrity Laws (EXPRESS / CHECK):**
  * **Horizontal (X-axis) = TIME** (months, quarters, years, Day 1 to Day 90).
  * **Vertical (Y-axis) = STRUCTURE** (departments, selection methods, interventions, competencies) using horizontal bars.
  * Bar/column charts MUST start at **zero** (or explicitly center at `0.0` for effect sizes/diverging variance).
  * **ZERO pie charts, ZERO 3D effects, ZERO decorative clip-art, ZERO overlapping text.** Leave generous padding (`>= 40px` outer margin, clear spacing between labels and bars).
  * Escape XML special characters cleanly (`&amp;`, `&lt;`, `&gt;`).

import type { CaseStudy } from "../../types/case-study";

export type CaseStudyEntry = CaseStudy & {
  slug: string;
  href: string;
  year: string;
};

/**
 * JSON imports widen literals (e.g. "text" becomes string), so we cast once here.
 * Add new case studies to this list. Order doesn't matter, because they are
 * sorted by date (newest first).
 */
const raw: [slug: string, data: unknown][] = [

  
  
    // add new ones here: ["my-slug", myJson],
];

export const caseStudies: CaseStudyEntry[] = raw
  .map(([slug, data]) => {
    const study = data as CaseStudy;
    return {
      ...study,
      slug,
      href: `/case-studies/${slug}`,
      year: study.date.slice(0, 4),
    };
  })
  .sort((a, b) => b.date.localeCompare(a.date));

export const getCaseStudy = (slug: string) =>
  caseStudies.find((c) => c.slug === slug);
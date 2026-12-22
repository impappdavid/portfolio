export type CaseStudyBlock =
  | { type: "text"; text: string }
  | { type: "list"; items: string[]; ordered?: boolean }
  | { type: "figure"; src: string; caption: string }
  | {
      type: "images";
      items: { src: string; caption: string }[];
      caption?: string;
    }
  | { type: "equation"; text: string; note?: string }
  | { type: "code"; label?: string; code: string | string[] }
  | { type: "stats"; items: { value: string; label: string }[] }
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "callout"; label?: string; text: string }
  | { type: "timeline"; items: { when: string; title: string; text: string }[] }
  | {
      type: "decision-log";
      items: { title: string; chose: string; rejected: string; why: string }[];
    }
  | { type: "before-after"; before: string; after: string; caption: string }
  | {
      type: "links";
      items: {
        topic: string;
        links: { label: string; href: string }[];
      }[];
    };

export type CaseStudySection = {
  id: string;
  title: string;
  blocks: CaseStudyBlock[];
};

export type CaseStudy = {
  eyebrow?: string;
  title: string;
  description: string;
  /** ISO date, e.g. "2026-03-14". The year is derived from it, and the list is sorted newest first. */
  date: string;
  readTime?: string; // e.g. "8 min read"
  tags?: string[];
  cover?: { src: string; caption: string };
  stats?: { value: string; label: string }[];
  sections: CaseStudySection[];
};
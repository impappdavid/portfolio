export type LinkItem = {
  label: string;
  href: string;
  description?: string;
  image?: string;
  metadata?: string;

  // Case study (internal link)
  kind?: "case-study";
  readTime?: string; // e.g. "8 min read"

  // YouTube
  duration?: string;
  channel?: string;
  views?: string;
  posted?: string;
  avatarColor?: string; // e.g. "#22c55e"

  // GitHub
  language?: string;
  languageColor?: string; // e.g. "#3178c6"
  visibility?: string; // defaults to "Public"
};

export type Block =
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
  | { type: "links"; items: LinkItem[] };

export type Section = {
  id: string;
  title: string;
  blocks: Block[];
};

export type Project = {
  eyebrow?: string;
  title: string;
  description: string;
  /** Image or GIF for the home page card. Falls back to cover.src. */
  preview?: string;
  tags?: string[];
  cover?: { src: string; caption: string };
  stats?: { value: string; label: string }[];
  sections: Section[];
};
import type { Project } from "../../types/project";

import orbit from "./project/orbit.json";
import pulse from "./project/pulse.json";
import project1 from "./project/project-1.json"

export type ProjectEntry = Project & { slug: string; href: string };

/**
 * JSON imports widen literals (e.g. "text" becomes string), so we cast to
 * Project once here. The order of this array is the order on the home page.
 */
const raw: [slug: string, data: unknown][] = [
  ["orbit", orbit],
  ["pulse", pulse],
  ["project1", project1],
  // add new projects here: ["my-slug", myJson],
];

export const projects: ProjectEntry[] = raw.map(([slug, data]) => ({
  ...(data as Project),
  slug,
  href: `/work/${slug}`,
}));

export const getProject = (slug: string) =>
  projects.find((p) => p.slug === slug);

/** Image shown on the home page card: preview first, then cover. */
export const getPreview = (p: Project) => p.preview ?? p.cover?.src;
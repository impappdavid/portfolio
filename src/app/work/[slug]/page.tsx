import fs from "node:fs/promises";
import path from "node:path";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProjectView } from "@/components/project/project-view";
import type { Project } from "@/types/project";

// Point to the central data directory for projects
const DIR = path.join(process.cwd(), "src", "app", "data", "project");

// Unknown slugs return 404 instead of trying to render on demand.
export const dynamicParams = false;

async function getProject(slug: string): Promise<Project | null> {
  // Only allow plain file names, so "../" can't escape the folder.
  if (!/^[a-z0-9_-]+$/i.test(slug)) return null;
  try {
    const raw = await fs.readFile(path.join(DIR, `${slug}.json`), "utf8");
    return JSON.parse(raw) as Project;
  } catch {
    return null;
  }
}

export async function generateStaticParams() {
  try {
    const files = await fs.readdir(DIR);
    return files
      .filter((f) => f.endsWith(".json"))
      .map((f) => ({ slug: f.replace(/\.json$/, "") }));
  } catch {
    return [];
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const project = await getProject(slug);
  if (!project) return {};
  return { title: project.title, description: project.description };
}

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const project = await getProject(slug);
  if (!project) notFound();
  return <ProjectView project={project} slug={slug} />;
}
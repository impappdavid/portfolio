import fs from "node:fs/promises";
import path from "node:path";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CaseStudyView } from "@/components/case-study/case-study-view";
import type { CaseStudy } from "@/types/case-study";

// Point to the central data directory
const DIR = path.join(process.cwd(), "src", "app", "data", "case-study");

export const dynamicParams = false;

async function getCaseStudy(slug: string): Promise<CaseStudy | null> {
  if (!/^[a-z0-9_-]+$/i.test(slug)) return null;
  try {
    const raw = await fs.readFile(path.join(DIR, `${slug}.json`), "utf8");
    return JSON.parse(raw) as CaseStudy;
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
  const caseStudy = await getCaseStudy(slug);
  if (!caseStudy) return {};
  return { title: caseStudy.title, description: caseStudy.description };
}

export default async function CaseStudyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const caseStudy = await getCaseStudy(slug);
  if (!caseStudy) notFound();
  return <CaseStudyView caseStudy={caseStudy} slug={slug} />;;
}
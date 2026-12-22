import { supabase } from "@/lib/supabase";

export type ScoreRow = { id: string; name: string; score: number };

/** Top scores, one entry per name (their best). */
export async function fetchTopScores(limit = 5): Promise<ScoreRow[]> {
  const { data, error } = await supabase
    .from("scores")
    .select("id,name,score")
    .order("score", { ascending: false })
    .limit(60);
  if (error) throw error;

  const seen = new Set<string>();
  const out: ScoreRow[] = [];
  for (const r of (data ?? []) as ScoreRow[]) {
    const key = r.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}

/** Returns an error message, or null when it worked. */
export async function submitScore(name: string, score: number): Promise<string | null> {
  const { error } = await supabase.rpc("submit_score", { p_name: name, p_score: score });
  if (!error) return null;
  return error.message.includes("slow down")
    ? "Too many tries, wait a minute."
    : "Couldn’t save the score.";
}
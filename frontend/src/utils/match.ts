/**
 * Fuzzy subsequence matcher with scoring.
 * Returns a score (higher = better) and match indices, or null if no match.
 *
 * Scoring heuristics:
 * - Consecutive chars score higher (run bonus)
 * - Matches at word boundaries (/, _, -, ., camelCase) score higher
 * - Earlier matches score higher
 * - Shorter candidate scores higher (path length penalty)
 */

export interface MatchResult {
  score: number
  indices: number[] // positions in `text` that matched
}

const WORD_BOUNDARY = /[/\\_.\-\s]/

export function fuzzyMatch(query: string, text: string): MatchResult | null {
  if (!query) return { score: 0, indices: [] }
  const q = query.toLowerCase()
  const t = text.toLowerCase()
  if (!t.includes(q[0])) return null

  let qi = 0
  let score = 0
  let prevMatchIdx = -2
  const indices: number[] = []

  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      // Boundary bonus
      const isBoundary = ti === 0 || WORD_BOUNDARY.test(t[ti - 1]) ||
        (t[ti - 1] !== t[ti - 1].toUpperCase() && text[ti] === text[ti].toUpperCase())
      if (isBoundary) score += 8

      // Consecutive bonus
      if (ti === prevMatchIdx + 1) score += 6

      // Position penalty (earlier is better)
      score -= ti * 0.1

      indices.push(ti)
      prevMatchIdx = ti
      qi++
    }
  }

  if (qi < q.length) return null

  // Exact substring bonus
  if (t.includes(q)) score += 30

  // Path length penalty (shorter candidates preferred)
  score -= text.length * 0.05

  return { score, indices }
}

export interface SearchableItem {
  key: string
  label: string
  detail?: string
  icon?: string
  shortcut?: string
  category?: string
  payload: unknown
}

export interface RankedItem<T> {
  item: T
  score: number
  indices: number[]
}

/** Filter + rank items by fuzzy match against label (and detail). Cap results. */
export function fuzzyRank<T extends SearchableItem>(
  query: string,
  items: T[],
  limit = 50,
): RankedItem<T>[] {
  const results: RankedItem<T>[] = []
  for (const item of items) {
    const m = fuzzyMatch(query, item.label)
    if (m) {
      results.push({ item, score: m.score, indices: m.indices })
    }
  }
  results.sort((a, b) => b.score - a.score)
  return results.slice(0, limit)
}

import type { RecipeSummary } from "@/lib/types";

export const QUICK_MINUTES = 45;

/** Every word must appear, in any order, in the name, tags or ingredients. */
export function matchesQuery(recipe: RecipeSummary, query: string): boolean {
  const haystack = [recipe.name, recipe.category ?? "", ...recipe.cuisine_tags, ...(recipe.ingredient_names ?? [])]
    .join(" ")
    .toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every((word) => haystack.includes(word));
}

export function isQuick(recipe: RecipeSummary): boolean {
  return recipe.total_minutes != null && recipe.total_minutes <= QUICK_MINUTES;
}

/** Tags and categories, most used first, so no shortcut can come up empty. */
export function popularTopics(recipes: RecipeSummary[]): string[] {
  const counts = new Map<string, number>();
  for (const recipe of recipes) {
    // Decades and the like are not things people browse by.
    const topics = recipe.cuisine_tags.filter((tag) => !/^\d/.test(tag));
    for (const topic of new Set(topics)) counts.set(topic, (counts.get(topic) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([topic]) => topic);
}

"use client";

import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RecipeCard } from "@/components/RecipeCard";
import { RecipeSearch } from "@/components/RecipeSearch";
import { PageSpinner } from "@/components/ui/Spinner";
import { Button } from "@/components/ui/Button";
import { useAssistant } from "@/context/AssistantContext";
import { useRecipes } from "@/context/RecipesContext";
import { isQuick, matchesQuery, popularTopics, QUICK_MINUTES } from "@/lib/recipeSearch";

function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      type="button"
      aria-pressed={active}
      className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${
        active ? "border-brand bg-brand-soft text-brand" : "border-border bg-surface hover:border-brand"
      }`}
    >
      {label}
    </button>
  );
}

function RecipesInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { recipes, loading } = useRecipes();
  const { setOpen } = useAssistant();

  const query = (searchParams.get("q") || "").trim().toLowerCase();
  const category = searchParams.get("category") || "";
  const tag = searchParams.get("tag") || "";
  const publishedOnly = searchParams.get("published") === "1";
  const visibleRecipes = useMemo(
    () => (publishedOnly ? recipes.filter((recipe) => recipe.status !== "draft") : recipes),
    [recipes, publishedOnly],
  );
  const quick = searchParams.get("quick") === "1";
  const [showAll, setShowAll] = useState(false);
  const topics = useMemo(() => {
    const all = popularTopics(visibleRecipes);
    const shown = showAll ? all : all.slice(0, 8);
    // A selected filter stays visible so it can be switched off.
    return tag && !shown.includes(tag) ? [tag, ...shown] : shown;
  }, [visibleRecipes, showAll, tag]);
  const hasMore = popularTopics(visibleRecipes).length > 8;

  function setFilter(key: "tag" | "quick", value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value && params.get(key) !== value) {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    router.push(`/recipes${params.toString() ? `?${params}` : ""}`);
  }

  const filtered = useMemo(() => {
    return visibleRecipes.filter((r) => {
      if (category && r.category !== category) return false;
      if (tag && !r.cuisine_tags.includes(tag)) return false;
      if (quick && !isQuick(r)) return false;
      if (query && !matchesQuery(r, query)) return false;
      return true;
    });
  }, [visibleRecipes, query, category, tag, quick]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl">{category || "All recipes"}</h1>
      </div>

      <RecipeSearch key={query} initialQuery={query} className="max-w-2xl" />

      <div className="flex flex-wrap items-center gap-2">
        {visibleRecipes.some(isQuick) && (
          <FilterChip label={`Under ${QUICK_MINUTES} minutes`} active={quick} onClick={() => setFilter("quick", "1")} />
        )}
        {topics.map((t) => (
          <FilterChip key={t} label={t} active={tag === t} onClick={() => setFilter("tag", t)} />
        ))}
        {hasMore && (
          <button type="button" className="min-h-11 px-2 text-sm font-semibold text-brand" onClick={() => setShowAll(!showAll)}>
            {showAll ? "Fewer filters" : "More filters"}
          </button>
        )}
      </div>

      {loading ? (
        <div className="rounded-md border border-border bg-surface py-14 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/cf/logos/symbol-light.svg" alt="" className="theme-asset h-11 w-auto" />
          </div>
          <PageSpinner label="Opening the cloche..." />
          <p className="mt-2 text-sm text-muted">Finding today&apos;s recipes.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-md border border-dashed border-border bg-surface px-4 py-16 text-center text-muted">
          {query || category || tag || quick ? (
            <>
              No recipes match your filters.{" "}
              <button className="underline" onClick={() => router.push(publishedOnly ? "/recipes?published=1" : "/recipes")}>
                Clear filters
              </button>
            </>
          ) : (
            <div className="mx-auto max-w-sm space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/cf/logos/symbol-light.svg" alt="" className="theme-asset h-11 w-auto" />
              </div>
              <div>
                <div className="font-semibold text-ink">No recipes found yet.</div>
                <p className="mt-1 text-sm text-muted">Start by asking the assistant to create one.</p>
              </div>
              <Button size="md" onClick={() => setOpen(true)}>
                Ask the assistant
              </Button>
            </div>
          )}
        </div>
      ) : (
        <>
          <p className="text-sm text-muted" aria-live="polite">
            {filtered.length} recipe{filtered.length === 1 ? "" : "s"}
          </p>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((r) => (
              <RecipeCard key={r.recipe_id} recipe={r} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function RecipesPage() {
  return (
    <Suspense fallback={<PageSpinner label="Opening the cloche..." />}>
      <RecipesInner />
    </Suspense>
  );
}

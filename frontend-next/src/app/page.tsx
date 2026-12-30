"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { RecipeCard } from "@/components/RecipeCard";
import { RecipeSearch } from "@/components/RecipeSearch";
import { Button } from "@/components/ui/Button";
import { PageSpinner } from "@/components/ui/Spinner";
import { useRecipes } from "@/context/RecipesContext";
import { publicRecipeHref } from "@/lib/recipeLinks";
import { isQuick, popularTopics, QUICK_MINUTES } from "@/lib/recipeSearch";

const chip =
  "inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-4 text-sm font-semibold text-foreground hover:border-brand hover:text-brand";

export default function HomePage() {
  const router = useRouter();
  const { recipes, loading } = useRecipes();
  const latest = useMemo(
    () =>
      recipes
        .filter((recipe) => recipe.status !== "draft")
        .sort((a, b) => (b.first_created_at ?? "").localeCompare(a.first_created_at ?? "")),
    [recipes],
  );
  const topics = useMemo(() => popularTopics(latest).slice(0, 4), [latest]);

  return (
    <div className="space-y-12 py-6">
      <section className="max-w-3xl">
        <h1 className="text-4xl leading-tight sm:text-5xl">What are we cooking today?</h1>
        <RecipeSearch className="mt-6" />
        {latest.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {latest.some(isQuick) && (
              <Link href="/recipes?published=1&quick=1" className={chip}>
                Under {QUICK_MINUTES} minutes
              </Link>
            )}
            {topics.map((topic) => (
              <Link key={topic} href={`/recipes?published=1&tag=${encodeURIComponent(topic)}`} className={chip}>
                {topic}
              </Link>
            ))}
            <button
              type="button"
              className={`${chip} border-accent bg-accent-soft`}
              onClick={() => router.push(publicRecipeHref(latest[Math.floor(Math.random() * latest.length)]))}
            >
              Surprise me
            </button>
          </div>
        )}
      </section>

      {loading ? (
        <PageSpinner label="Finding recipes..." />
      ) : (
        latest.length > 0 && (
          <section>
            <h2 className="text-2xl sm:text-3xl">New recipes</h2>
            <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {latest.slice(0, 6).map((recipe) => (
                <RecipeCard key={recipe.recipe_id} recipe={recipe} />
              ))}
            </div>
            <div className="mt-6">
              <Link href="/recipes?published=1">
                <Button variant="secondary">See all {latest.length} recipes</Button>
              </Link>
            </div>
          </section>
        )
      )}
    </div>
  );
}

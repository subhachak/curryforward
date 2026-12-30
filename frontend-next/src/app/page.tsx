"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useMemo, useState } from "react";
import { RecipeSearch } from "@/components/RecipeSearch";
import { Button } from "@/components/ui/Button";
import { SparklesIcon } from "@/components/ui/icons";
import { PageSpinner } from "@/components/ui/Spinner";
import { useAuth } from "@/context/AuthContext";
import { useRecipes } from "@/context/RecipesContext";
import { publicRecipeHref } from "@/lib/recipeLinks";
import type { RecipeSummary } from "@/lib/types";

export default function HomePage() {
  const { isAdmin } = useAuth();
  const { recipes, loading } = useRecipes();
  const latest = useMemo(
    () =>
      recipes
        .filter((recipe) => recipe.status !== "draft")
        .sort((a, b) => (b.first_created_at ?? "").localeCompare(a.first_created_at ?? "")),
    [recipes],
  );
  // Shortcuts come from the recipes themselves, so none of them can come up empty.
  const topics = useMemo(() => {
    const counts = new Map<string, number>();
    latest.forEach((recipe) => recipe.cuisine_tags.forEach((tag) => counts.set(tag, (counts.get(tag) ?? 0) + 1)));
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([tag]) => tag);
  }, [latest]);

  return (
    <div className="space-y-12 py-4">
      <section className="mx-auto max-w-2xl text-center">
        <h1 className="text-4xl leading-tight sm:text-5xl">What do you want to cook?</h1>
        <RecipeSearch className="mt-6" />
        {topics.length > 0 && (
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {topics.map((topic) => (
              <Link
                key={topic}
                href={`/recipes?published=1&tag=${encodeURIComponent(topic)}`}
                className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-4 text-sm font-medium text-foreground hover:border-brand hover:text-brand"
              >
                {topic}
              </Link>
            ))}
          </div>
        )}
      </section>

      {loading ? (
        <PageSpinner label="Finding recipes..." />
      ) : (
        latest.length > 0 && (
          <>
            <section>
              <h2 className="text-2xl sm:text-3xl">Latest recipes</h2>
              <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {latest.slice(0, 8).map((recipe) => (
                  <RecipeTile key={recipe.recipe_id} recipe={recipe} />
                ))}
              </div>
              <div className="mt-6 text-center">
                <Link href="/recipes?published=1">
                  <Button variant="secondary">See all {latest.length} recipes</Button>
                </Link>
              </div>
            </section>
            <AskAI recipes={latest} />
          </>
        )
      )}

      {isAdmin && (
        <section className="text-center">
          <Link href="/admin?tab=research">
            <Button>
              <SparklesIcon className="h-5 w-5" />
              Create a new recipe with AI
            </Button>
          </Link>
        </section>
      )}
    </div>
  );
}

/** Pick a recipe, and it opens with the assistant already on it. */
function AskAI({ recipes }: { recipes: RecipeSummary[] }) {
  const router = useRouter();
  const [recipeId, setRecipeId] = useState("");

  function open(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const recipe = recipes.find((item) => item.recipe_id === recipeId) ?? recipes[0];
    const href = publicRecipeHref(recipe);
    router.push(`${href}${href.includes("?") ? "&" : "?"}ask=1`);
  }

  return (
    <section className="rounded-[1.25rem] bg-surface-muted p-6 text-center sm:p-10">
      <h2 className="text-2xl sm:text-3xl">Have a cooking question?</h2>
      <p className="mt-2 text-muted">Pick a recipe and ask the AI about ingredients, steps, timing or swaps.</p>
      <form onSubmit={open} className="mx-auto mt-5 flex max-w-xl flex-col gap-2 sm:flex-row">
        <select
          value={recipeId}
          onChange={(event) => setRecipeId(event.target.value)}
          aria-label="Recipe to ask about"
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 text-foreground"
        >
          {recipes.map((recipe) => (
            <option key={recipe.recipe_id} value={recipe.recipe_id}>
              {recipe.name}
            </option>
          ))}
        </select>
        <Button type="submit">
          <SparklesIcon className="h-5 w-5" />
          Ask AI
        </Button>
      </form>
    </section>
  );
}

function RecipeTile({ recipe }: { recipe: RecipeSummary }) {
  return (
    <Link href={publicRecipeHref(recipe)} className="group overflow-hidden rounded-[14px] border border-border bg-surface shadow-sm">
      <div className="flex aspect-[4/3] items-center justify-center overflow-hidden bg-surface-muted">
        {recipe.hero_image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={recipe.hero_image_url} alt="" className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.025]" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src="/brand/cf/logos/symbol-light.svg" alt="" className="theme-asset h-20 w-auto opacity-70" />
        )}
      </div>
      <h3 className="p-4 text-lg font-semibold leading-snug">{recipe.name}</h3>
    </Link>
  );
}

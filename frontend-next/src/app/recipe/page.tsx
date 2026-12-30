"use client";

import { CookingModeToggle } from "@/components/CookingModeToggle";
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { NutritionCard } from "@/components/NutritionCard";
import { RecipeContent } from "@/components/RecipeContent";
import { RecipeFeedbackPanel } from "@/components/RecipeFeedbackPanel";
import { VersionHistory } from "@/components/VersionHistory";
import { Card, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { DownloadIcon, RefreshIcon, SparklesIcon } from "@/components/ui/icons";
import { LikeButton } from "@/components/LikeButton";
import { RecipeSeo } from "@/components/RecipeSeo";
import { PageSpinner } from "@/components/ui/Spinner";
import { useAuth } from "@/context/AuthContext";
import { useAssistant } from "@/context/AssistantContext";
import { useToast } from "@/context/ToastContext";
import { api, ApiError } from "@/lib/api";
import { placeholderFor } from "@/lib/placeholder";
import { estimatedRecipeYieldGrams, nutritionServingGrams } from "@/lib/recipeNutrition";
import type { RecipeDetail } from "@/lib/types";

function RecipeDetailInner() {
  const { isAdmin } = useAuth();
  const { push } = useToast();
  const { setOpen, setTarget, setPendingPrompt } = useAssistant();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const pathSlug = pathname && pathname !== "/recipe" && pathname !== "/recipe/" ? pathname.replace(/^\/+|\/+$/g, "") : null;
  const askOnLoad = searchParams.get("ask") === "1";
  const recipeLookup = searchParams.get("slug") || searchParams.get("id") || pathSlug;

  const [recipe, setRecipe] = useState<RecipeDetail | null>(null);
  const [history, setHistory] = useState<RecipeDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [resettingIngredients, setResettingIngredients] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooking, setCooking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (recipeLookup) {
        // Version history is an admin/power-user detail — skip fetching it
        // for guests so normal browsing doesn't pay for or show it.
        const [r, h] = await Promise.all([
          api.getRecipe(recipeLookup),
          isAdmin ? api.getHistory(recipeLookup) : Promise.resolve([]),
        ]);
        setRecipe(r);
        setHistory(h);
      } else {
        setError("No recipe specified.");
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load recipe");
    } finally {
      setLoading(false);
    }
  }, [recipeLookup, isAdmin]);

  useEffect(() => {
    // Intentional fetch-on-mount/on-id-change; load() sets loading state
    // before awaiting the network call.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // Register this recipe with the Assistant so chat messages get routed to
  // /recipes/{id}/chat instead of being treated as a search/create request.
  useEffect(() => {
    if (recipe) {
      setTarget({
        recipe,
        onPersisted: load,
        onPreview: (updated) => setRecipe((prev) => (prev ? { ...prev, ...updated } : updated)),
      });
      // Arrived from the home page's "Ask AI" box.
      if (askOnLoad) setOpen(true);
    }
    return () => setTarget(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipe]);

  function handleDownload() {
    if (!recipe) return;
    const a = document.createElement("a");
    a.href = api.downloadRecipe(recipe.recipe_id);
    a.click();
  }

  async function handleResetIngredientsToGrams() {
    if (!recipe) return;
    setResettingIngredients(true);
    try {
      const updated = await api.resetRecipeIngredientsToGrams(recipe.recipe_id);
      setRecipe(updated);
      if (isAdmin) {
        setHistory(await api.getHistory(recipe.recipe_id));
      }
      const missingGrams = updated.components
        .flatMap((component) => component.ingredients)
        .filter((ingredient) => ingredient.gram_amount == null && ingredient.gram_equivalent == null).length;
      push(
        missingGrams
          ? `Ingredients reset. ${missingGrams} ingredient${missingGrams === 1 ? "" : "s"} still need grams.`
          : "Ingredients reset to canonical grams",
        missingGrams ? "info" : "success",
      );
    } catch (e) {
      push(e instanceof ApiError ? e.message : "Ingredient reset failed", "error");
    } finally {
      setResettingIngredients(false);
    }
  }

  if (loading) return <RecipeLoadingState />;

  if (error || !recipe) {
    return (
      <div className="space-y-4">
        <Link href="/recipes" className="text-sm text-muted hover:underline">
          &larr; Back to recipes
        </Link>
        <Card>
          <CardBody className="text-center text-muted">{error || "Recipe not found"}</CardBody>
        </Card>
      </div>
    );
  }

  const metadata = recipe.metadata;
  const feedback = recipe.feedback_summary;
  const totalMinutes = (recipe.prep_time_minutes ?? 0) + (recipe.cook_time_minutes ?? 0);
  const region = recipe.cuisine_tags[0] ?? recipe.category ?? "Recipe";
  const servingCount = formatServingCount(recipe);
  const facts = [
    totalMinutes > 0 && formatDuration(totalMinutes),
    servingCount && `Serves ${servingCount.replace(/ servings?$/, "")}`,
    recipe.category,
    recipe.cuisine_tags[0],
  ].filter(Boolean);

  return (
    <div className="space-y-8">
      <RecipeSeo recipe={recipe} />
      <Link href="/recipes?published=1" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:underline">
        &larr; All recipes
      </Link>

      <header className="grid gap-6 lg:grid-cols-2 lg:items-center">
        <div className="space-y-4">
          <h1 className="text-4xl leading-tight sm:text-5xl">{recipe.name}</h1>
          {recipe.intro && <p className="line-clamp-2 max-w-xl text-lg text-muted">{recipe.intro}</p>}
          <div className="flex flex-wrap gap-2">
            {facts.map((fact) => (
              <span key={String(fact)} className="rounded-full border border-border bg-surface px-3 py-1.5 text-sm font-semibold">
                {fact}
              </span>
            ))}
            {isAdmin && recipe.status === "draft" && <Badge tone="warning">Draft - not published</Badge>}
          </div>
          <CookingModeToggle key={recipe.recipe_id} />
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button onClick={() => setCooking(true)} disabled={recipe.steps.length === 0}>Start cooking</Button>
            <LikeButton key={recipe.recipe_id} recipeId={recipe.recipe_id} likeCount={recipe.like_count} />
            {(recipe.status === "published" || isAdmin) && (
              <Button variant="secondary" onClick={handleDownload}>
                <DownloadIcon className="h-4 w-4" />
                Download
              </Button>
            )}
            {isAdmin && (
              <IconButton
                label="Reset ingredients to grams"
                icon={<RefreshIcon />}
                loading={resettingIngredients}
                onClick={handleResetIngredientsToGrams}
              />
            )}
          </div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={recipe.hero_image_url || placeholderFor(recipe)}
          alt={recipe.hero_image_url ? recipe.name : ""}
          className="order-first aspect-[16/10] w-full rounded-[20px] object-cover lg:order-none"
        />
      </header>

      <RecipeContent
        recipe={recipe}
        cooking={cooking}
        onCookingChange={setCooking}
        onAsk={(prompt) => (prompt ? setPendingPrompt(prompt) : setOpen(true))}
        aside={<AskBox isAdmin={isAdmin} onAsk={setPendingPrompt} />}
      >
        <NutritionSummary recipe={recipe} />
        <RecipeFeedbackPanel recipeId={recipe.recipe_id} />
        {isAdmin && (
          <Card>
            <CardBody>
              <div className="font-semibold">Version and details</div>
              <dl className="mt-3 space-y-2 text-sm">
                <MetaRow label="Region" value={region} />
                <MetaRow label="First published" value={formatDate(metadata?.first_published_at)} />
                <MetaRow label="Last updated" value={formatDate(metadata?.last_updated_at ?? recipe.updated_at)} />
                <MetaRow label="Versions" value={metadata?.version_count?.toString() ?? "1"} />
                <MetaRow
                  label="Rating"
                  value={feedback?.average_rating ? `${feedback.average_rating.toFixed(1)} (${feedback.rating_count})` : "Not rated"}
                />
              </dl>
            </CardBody>
          </Card>
        )}
        {isAdmin && <VersionHistory versions={history} />}
      </RecipeContent>
    </div>
  );
}

function AskBox({ isAdmin, onAsk }: { isAdmin: boolean; onAsk: (prompt: string) => void }) {
  const [question, setQuestion] = useState("");
  // Admins get a proposed change; visitors can only ask questions, so theirs are phrased as one.
  const prompts = [
    ["Make it dairy-free", "How can I make this dairy-free?"],
    ["Make it spicier", "How can I make this spicier?"],
    ["Reduce calories", "How can I reduce the calories?"],
  ];
  return (
    <section className="space-y-3 rounded-2xl border border-accent bg-accent-soft p-4">
      <h2 className="flex items-center gap-2 text-xl">
        <SparklesIcon className="h-5 w-5" />
        Ask about this dish
      </h2>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!question.trim()) return;
          onAsk(question.trim());
          setQuestion("");
        }}
      >
        <input
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          aria-label="Your question"
          placeholder="Can I skip the nuts?"
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 placeholder:text-muted"
        />
        <Button type="submit" variant="accent">Ask</Button>
      </form>
      <div className="flex flex-wrap gap-2">
        {prompts.map(([label, ask]) => (
          <button
            key={label}
            type="button"
            onClick={() => onAsk(isAdmin ? label : ask)}
            className="min-h-11 rounded-full border border-border bg-surface px-3 text-sm font-semibold hover:border-brand"
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}

function NutritionSummary({ recipe }: { recipe: RecipeDetail }) {
  const { nutrition } = recipe;
  if (!nutrition?.calories || nutritionServingGrams(recipe) < 10) return null;
  const total = estimatedRecipeYieldGrams(recipe);
  const factor = total ? nutritionServingGrams(recipe) / total : 1;
  const figures: [string, number | undefined, string][] = [
    ["calories", nutrition.calories, ""],
    ["protein", nutrition.protein_g, " g"],
    ["fat", nutrition.fat_g, " g"],
    ["carbs", nutrition.carbs_g, " g"],
  ];
  return (
    <Card>
      <CardBody className="space-y-3">
        <h2 className="text-xl">Per serving of {nutritionServingGrams(recipe)} g</h2>
        <div className="grid grid-cols-4 gap-2">
          {figures.map(([label, value, unit]) => (
            <div key={label}>
              <div className="font-[family-name:var(--cf-font-display)] text-2xl font-bold">
                {Math.round((value ?? 0) * factor)}
                {unit}
              </div>
              <div className="text-sm text-muted">{label}</div>
            </div>
          ))}
        </div>
        <details>
          <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-brand">Full nutrition label</summary>
          <div className="max-w-sm">
            <NutritionCard recipe={recipe} />
          </div>
        </details>
      </CardBody>
    </Card>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium text-foreground">{value}</dd>
    </div>
  );
}

function RecipeLoadingState() {
  return (
    <div className="rounded-md border border-[#FFD2AE] bg-[#FFF8F1] px-4 py-14 text-center">
      <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-[#FFE7D1]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/cf/logos/symbol-light.svg" alt="" className="theme-asset h-10 w-auto animate-pulse" />
      </div>
      <PageSpinner label="Opening the cloche..." />
      <p className="mt-2 text-sm text-[#5A4038]">Preparing your recipe.</p>
      <div className="mx-auto mt-6 grid max-w-3xl gap-3 sm:grid-cols-[1fr_280px]">
        <div className="space-y-3 rounded-md border border-[#FFD2AE] bg-[#FFF1E6] p-4">
          <div className="h-5 w-2/3 rounded bg-[#FFE7D1]" />
          <div className="h-4 w-full rounded bg-[#FFE7D1]" />
          <div className="h-4 w-5/6 rounded bg-[#FFE7D1]" />
        </div>
        <div className="rounded-md border border-[#FFD2AE] bg-white p-4">
          <div className="h-5 w-1/2 rounded bg-[#FFE7D1]" />
          <div className="mt-4 h-12 rounded bg-[#FFE7D1]" />
        </div>
      </div>
    </div>
  );
}

function formatDate(value?: string | null) {
  if (!value) return "Not published";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (!hours) return `${mins} min`;
  if (!mins) return `${hours} hr`;
  return `${hours} hr ${mins} min`;
}

function formatServingCount(recipe: RecipeDetail) {
  // A serving of a few grams is a data entry slip, and the count from it is nonsense.
  if (recipe.serving_size.amount != null && recipe.serving_size.amount < 10) return "";
  if (recipe.serving_count != null && recipe.serving_count > 0) {
    return formatCount(recipe.serving_count);
  }

  const baseAmount = recipe.base_servings.amount;
  const baseUnit = recipe.base_servings.unit?.trim().toLowerCase();
  const servingSizeAmount = recipe.serving_size.amount;
  const servingSizeUnit = recipe.serving_size.unit?.trim().toLowerCase();

  if (baseAmount && baseUnit === "g" && servingSizeAmount && servingSizeUnit === "g") {
    const count = Math.max(1, Math.round(baseAmount / servingSizeAmount));
    return count.toString();
  }

  if (baseAmount && baseUnit && baseUnit !== "g") {
    return `${formatCount(baseAmount)} ${recipe.base_servings.unit}`;
  }

  return null;
}

function formatCount(value: number) {
  return Number.isInteger(value) ? value.toString() : value.toFixed(1).replace(/\.0$/, "");
}

export default function RecipeDetailPage() {
  return (
    <Suspense fallback={<RecipeLoadingState />}>
      <RecipeDetailInner />
    </Suspense>
  );
}

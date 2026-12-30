"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { useAuth } from "@/context/AuthContext";
import type { RecipeSummary } from "@/lib/types";
import { publicRecipeHref } from "@/lib/recipeLinks";

export function RecipeCard({ recipe }: { recipe: RecipeSummary }) {
  const { isAdmin } = useAuth();
  const meta = [
    recipe.total_minutes && formatMinutes(recipe.total_minutes),
    recipe.servings && `Serves ${recipe.servings}`,
    recipe.cuisine_tags[0] ?? recipe.category,
  ].filter(Boolean);

  return (
    <Link
      href={publicRecipeHref(recipe)}
      className="group block overflow-hidden rounded-[18px] border border-border bg-surface text-foreground hover:border-brand"
    >
      <div className="flex aspect-[4/3] items-center justify-center overflow-hidden bg-brand-soft">
        {recipe.hero_image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={recipe.hero_image_url} alt="" className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.025]" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src="/brand/cf/logos/symbol-light.svg" alt="" className="theme-asset h-20 w-auto" />
        )}
      </div>
      <div className="space-y-1 p-4">
        <h3 className="text-xl leading-snug">{recipe.name}</h3>
        {meta.length > 0 && <p className="text-sm text-muted">{meta.join(" · ")}</p>}
        {isAdmin && recipe.status === "draft" && <Badge tone="warning">Draft</Badge>}
      </div>
    </Link>
  );
}

function formatMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
}

"use client";

import { useState, type ReactNode } from "react";
import { CookMode } from "@/components/CookMode";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import type { Ingredient, IngredientUnitOption, RecipeDetail } from "@/lib/types";
import { ingredientGrams } from "@/lib/recipeNutrition";
import { smartUnitChoices } from "@/lib/ingredientUnits";

interface RecipeContentProps {
  recipe: RecipeDetail;
  /** Lets the page open cook mode from its own button. */
  cooking?: boolean;
  onCookingChange?: (cooking: boolean) => void;
  onAsk?: (prompt?: string) => void;
  /** Shown under the ingredients. */
  aside?: ReactNode;
  /** Shown after the method. */
  children?: ReactNode;
}

/**
 * The recipe body. Shared by the public recipe page and the editor's preview,
 * so what an admin reviews is what visitors see.
 */
export function RecipeContent({ recipe, cooking, onCookingChange, onAsk, aside, children }: RecipeContentProps) {
  const [ownCooking, setOwnCooking] = useState(false);
  const isCooking = cooking ?? ownCooking;
  const setCooking = onCookingChange ?? setOwnCooking;
  const [multiplier, setMultiplier] = useState(1);
  const [units, setUnits] = useState<UnitMode>("recipe");
  const panConversions = recipe.pan_conversions || [];
  const utensils = recipe.suggested_utensils || [];
  const singleSection =
    recipe.components.length === 1 && recipe.components[0]?.component_name?.trim().toLowerCase() === "main";
  const amountFor = (ingredient: Ingredient) => amountText(ingredient, units, multiplier);

  return (
    <div className="@container">
      <div className="grid gap-8 @4xl:grid-cols-[minmax(0,400px)_minmax(0,1fr)] @4xl:items-start">
        <div className="space-y-5">
          <Card>
            <CardBody className="space-y-3">
              <h2 className="text-2xl">Ingredients</h2>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div role="group" aria-label="Units" className="flex rounded-xl border border-border p-1">
                  {(["recipe", "grams", "cups"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={units === mode}
                      onClick={() => setUnits(mode)}
                      className={`min-h-9 rounded-lg px-3 text-sm font-semibold capitalize ${units === mode ? "bg-brand-soft text-brand" : "text-muted"}`}
                    >
                      {mode === "recipe" ? "As written" : mode}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-sm font-semibold">
                  Scale
                  <select
                    value={multiplier}
                    onChange={(event) => setMultiplier(Number(event.target.value))}
                    className="min-h-11 rounded-xl border border-border bg-surface px-2"
                  >
                    {[0.5, 1, 1.5, 2, 3, 4].map((value) => (
                      <option key={value} value={value}>
                        {value}×
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {recipe.components.map((component, ci) => (
                <div key={`${component.component_name}-${ci}`}>
                  {!singleSection && <h3 className="mt-3 text-base text-brand">{component.component_name}</h3>}
                  <ul>
                    {component.ingredients.map((ingredient, i) => (
                      <li key={ingredient.ingredient_id ?? i} className="border-b border-border last:border-0">
                        <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2 has-[:checked]:text-muted has-[:checked]:line-through">
                          <input type="checkbox" className="h-5 w-5 shrink-0 accent-brand" />
                          <span>
                            <strong>{amountFor(ingredient)}</strong> {ingredient.name}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {panConversions.length > 0 && (
                <div className="rounded-xl bg-surface-muted p-3 text-sm">
                  <div className="font-semibold">Other pan sizes</div>
                  {panConversions.map((pan, i) => (
                    <div key={i}>
                      {formatPanSide(pan.from_count, pan.from_size)} → {formatPanSide(pan.to_count, pan.to_size)}
                      {pan.note ? ` (${pan.note})` : ""}
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
          {aside}
        </div>

        <div className="space-y-6">
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl">Method</h2>
              {recipe.steps.length > 0 && (
                <Button variant="secondary" onClick={() => setCooking(true)}>Cook step by step</Button>
              )}
            </div>
            <ol className="space-y-5">
              {recipe.steps.map((step, i) => (
                <li key={i} className="flex gap-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-lg font-bold text-brand">
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    {step.component_ref && !singleSection && (
                      <div className="text-sm font-semibold text-muted">{step.component_ref}</div>
                    )}
                    <p className="text-[17px] leading-7">{step.instruction}</p>
                    {step.image_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={step.image_url} alt="" className="mt-3 max-h-64 rounded-xl object-cover" />
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <Guidance title="Tips" items={recipe.tips} />
          <Guidance title="Watch out for" items={recipe.watch_outs} />
          <Guidance title="Useful equipment" items={utensils} />

          {recipe.history && (
            <Card>
              <CardBody className="space-y-2">
                <h2 className="text-xl">The story</h2>
                <details>
                  <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-brand">Read the story</summary>
                  {recipe.intro && <p className="mb-3 leading-7">{recipe.intro}</p>}
                  <p className="whitespace-pre-wrap leading-7 text-muted">{recipe.history}</p>
                </details>
              </CardBody>
            </Card>
          )}
          {children}
        </div>
      </div>

      {isCooking && <CookMode recipe={recipe} amountFor={amountFor} onClose={() => setCooking(false)} onAsk={onAsk} />}
    </div>
  );
}

function Guidance({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <Card>
      <CardBody className="space-y-2">
        <h2 className="text-xl">{title}</h2>
        <ul className="list-disc space-y-2 pl-5 leading-7">
          {items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}

type UnitMode = "recipe" | "grams" | "cups";

function amountText(ingredient: Ingredient, mode: UnitMode, multiplier: number): string {
  const grams = ingredientGrams(ingredient);
  const written = (ingredient.unit_options || []).find((option) => option.amount != null);
  // Whole spices and the like have no weight, only "4 pods".
  if (grams == null) return written ? `${roundAmount((written.amount ?? 0) * multiplier)} ${written.unit}` : "";

  let option: IngredientUnitOption | undefined;
  if (mode === "recipe") option = unitChoices(ingredient)[defaultUnitIndex(ingredient)];
  if (mode === "cups") {
    const smallest: Record<string, number> = { cup: 0.25, tbsp: 1, tsp: 0.125 };
    option = unitChoices(ingredient).find((o) => o.unit in smallest && (o.amount ?? 0) * multiplier >= smallest[o.unit]);
  }
  const amount = option?.amount ?? grams;
  return `${roundAmount(amount * multiplier)} ${option?.unit || "g"}`;
}

function unitChoices(ingredient: Ingredient): IngredientUnitOption[] {
  return smartUnitChoices(ingredient);
}

function defaultUnitIndex(ingredient: Ingredient): number {
  const displayUnit = (ingredient.display_unit || "").trim().toLowerCase();
  if (!displayUnit || displayUnit === "g") return 0;
  const index = unitChoices(ingredient).findIndex((option) => option.unit.toLowerCase() === displayUnit);
  return index >= 0 ? index : 0;
}

function roundAmount(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatPanSide(count: number | null, size: string): string {
  return `${count ?? "?"} x ${size}`.trim();
}

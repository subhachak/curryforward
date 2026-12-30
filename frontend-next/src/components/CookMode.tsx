"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/Button";
import { SparklesIcon } from "@/components/ui/icons";
import { useAssistant } from "@/context/AssistantContext";
import type { Ingredient, RecipeDetail } from "@/lib/types";

/** One large step at a time, with the screen kept awake where the browser allows it. */
export function CookMode({
  recipe,
  amountFor,
  onClose,
  onAsk,
}: {
  recipe: RecipeDetail;
  amountFor: (ingredient: Ingredient) => string;
  onClose: () => void;
  onAsk?: (prompt?: string) => void;
}) {
  const [index, setIndex] = useState(0);
  const { open: assistantOpen } = useAssistant();
  const step = recipe.steps[index];
  const last = index === recipe.steps.length - 1;
  const component = recipe.components.find((c) => c.component_name === step?.component_ref);

  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    let closed = false;
    const acquire = async () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (closed) void lock.release();
      } catch {
        // Battery saver can refuse; cooking still works.
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", acquire);
      document.body.style.overflow = overflow;
      void lock?.release().catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    // While the assistant is open, keys belong to it.
    if (assistantOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") setIndex((i) => Math.min(i + 1, recipe.steps.length - 1));
      if (event.key === "ArrowLeft") setIndex((i) => Math.max(i - 1, 0));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [assistantOpen, onClose, recipe.steps.length]);

  if (!step) return null;

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Cooking ${recipe.name}`} className="fixed inset-0 z-[70] flex flex-col bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-5 pt-4">
        <Button variant="secondary" onClick={onClose}>Close</Button>
        <span className="font-semibold">Step {index + 1} of {recipe.steps.length}</span>
      </div>
      <div className="mx-auto mt-3 w-full max-w-2xl px-5">
        <div className="h-2 rounded-full bg-border">
          <div className="h-2 rounded-full bg-brand" style={{ width: `${((index + 1) / recipe.steps.length) * 100}%` }} />
        </div>
      </div>
      <div className="mx-auto w-full max-w-2xl flex-1 space-y-5 overflow-y-auto px-5 py-6">
        {step.component_ref && <h2 className="text-3xl">{step.component_ref}</h2>}
        <p className="text-2xl leading-10">{step.instruction}</p>
        {component && (
          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="text-sm text-muted">Ingredients for {component.component_name}</div>
            <ul className="mt-2 space-y-1 text-lg">
              {component.ingredients.map((ingredient, i) => (
                <li key={i}>
                  <strong>{amountFor(ingredient)}</strong> {ingredient.name}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="mx-auto w-full max-w-2xl space-y-3 px-5 pb-5">
        {onAsk && (
          <Button variant="accent" className="w-full" onClick={() => onAsk()}>
            <SparklesIcon className="h-5 w-5" />
            Ask about this recipe
          </Button>
        )}
        <div className="flex gap-3">
          <Button variant="secondary" className="min-h-14" disabled={index === 0} onClick={() => setIndex(index - 1)}>Back</Button>
          <Button className="min-h-14 flex-1 text-base" onClick={() => (last ? onClose() : setIndex(index + 1))}>
            {last ? "Finished" : "Next step"}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

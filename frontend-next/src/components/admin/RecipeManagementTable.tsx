"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { MoreMenu, type MenuItem } from "@/components/ui/Menu";
import {
  CopyIcon,
  EyeOffIcon,
  PencilIcon,
  TrashIcon,
} from "@/components/ui/icons";
import { useToast } from "@/context/ToastContext";
import { api, ApiError } from "@/lib/api";
import { adminRecipeHref, publicRecipeHref } from "@/lib/recipeLinks";
import type { AdminRecipeSummary } from "@/lib/types";

interface RecipeManagementTableProps {
  recipes: AdminRecipeSummary[];
  onChanged: () => void;
}

type SortKey = "updated" | "name" | "status" | "completeness" | "views";

const sortOptions: { key: SortKey; label: string }[] = [
  { key: "updated", label: "Recently changed" },
  { key: "name", label: "Name" },
  { key: "completeness", label: "Most complete" },
  { key: "views", label: "Most viewed" },
];

/** In the order they are worth fixing. */
const gapLabels: [keyof AdminRecipeSummary["completeness"], string][] = [
  ["ingredients", "ingredients"],
  ["steps", "steps"],
  ["image", "a photo"],
  ["intro", "an intro"],
  ["category", "a category"],
  ["timing", "timing"],
];

function missingParts(recipe: AdminRecipeSummary) {
  return gapLabels.filter(([key]) => !recipe.completeness[key]).map(([, label]) => label);
}

export function RecipeManagementTable({ recipes, onChanged }: RecipeManagementTableProps) {
  const { push } = useToast();
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sortBy, setSortBy] = useState<SortKey>("updated");

  const sortedRecipes = useMemo(() => {
    const rows = [...recipes];
    rows.sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "completeness") return completenessScore(b) - completenessScore(a) || a.name.localeCompare(b.name);
      if (sortBy === "views") return b.view_count - a.view_count || a.name.localeCompare(b.name);
      return new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime();
    });
    return rows;
  }, [recipes, sortBy]);

  const selectedRecipes = useMemo(
    () => recipes.filter((recipe) => selectedIds.has(recipe.version_id)),
    [recipes, selectedIds]
  );
  const allSelected = recipes.length > 0 && selectedRecipes.length === recipes.length;
  const selectedDrafts = selectedRecipes.filter((recipe) => recipe.status !== "published");
  const selectedPublished = selectedRecipes.filter((recipe) => recipe.status === "published");

  if (recipes.length === 0) {
    return (
      <Card>
        <CardBody className="text-sm text-muted">Nothing here.</CardBody>
      </Card>
    );
  }

  async function copyRecipe(recipe: AdminRecipeSummary) {
    setPendingId(recipe.recipe_id);
    try {
      await api.forkRecipe(recipe.recipe_id);
      push("Duplicated as a new draft", "success");
      onChanged();
    } catch (e) {
      push(e instanceof ApiError ? e.message : "Copy failed", "error");
    } finally {
      setPendingId(null);
    }
  }

  async function editRecipe(recipe: AdminRecipeSummary) {
    setPendingId(recipe.recipe_id);
    try {
      const result = await api.createEditDraft(recipe.recipe_id);
      if (result.note) push(result.note, result.created ? "success" : "info");
      onChanged();
      router.push(adminRecipeHref(result.draft));
    } catch (e) {
      push(e instanceof ApiError ? e.message : "Edit failed", "error");
    } finally {
      setPendingId(null);
    }
  }

  async function del(recipe: AdminRecipeSummary) {
    setPendingId(recipe.recipe_id);
    try {
      await api.deleteRecipe(recipe.recipe_id);
      push("Moved to Trash", "success");
      onChanged();
    } catch (e) {
      push(e instanceof ApiError ? e.message : "Delete failed", "error");
    } finally {
      setPendingId(null);
      setConfirmingDeleteId(null);
    }
  }

  async function bulkDuplicate() {
    setBulkBusy(true);
    try {
      for (const recipe of selectedRecipes) {
        await api.forkRecipe(recipe.recipe_id);
      }
      push(`Duplicated ${selectedRecipes.length} recipe${selectedRecipes.length === 1 ? "" : "s"} as drafts`, "success");
      setSelectedIds(new Set());
      onChanged();
    } catch (e) {
      push(e instanceof ApiError ? e.message : "Bulk duplicate failed", "error");
    } finally {
      setBulkBusy(false);
    }
  }

  async function bulkUnpublish() {
    setBulkBusy(true);
    try {
      for (const recipe of selectedPublished) {
        await api.unpublishResearch(recipe.recipe_id);
      }
      push(`Took down ${selectedPublished.length} recipe${selectedPublished.length === 1 ? "" : "s"} for servicing`, "success");
      setSelectedIds(new Set());
      onChanged();
    } catch (e) {
      push(e instanceof ApiError ? e.message : "Bulk take down failed", "error");
    } finally {
      setBulkBusy(false);
    }
  }

  async function bulkMoveToTrash() {
    setBulkBusy(true);
    try {
      for (const recipe of selectedDrafts) {
        await api.deleteRecipe(recipe.recipe_id);
      }
      push(`Moved ${selectedDrafts.length} draft${selectedDrafts.length === 1 ? "" : "s"} to Trash`, "success");
      setSelectedIds(new Set());
      onChanged();
    } catch (e) {
      push(e instanceof ApiError ? e.message : "Bulk move to Trash failed", "error");
    } finally {
      setBulkBusy(false);
    }
  }

  async function unpublish(recipe: AdminRecipeSummary) {
    setPendingId(recipe.recipe_id);
    try {
      await api.unpublishResearch(recipe.recipe_id);
      push("Taken down for servicing — recipe is now a draft", "success");
      onChanged();
    } catch (e) {
      push(e instanceof ApiError ? e.message : "Take down failed", "error");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <Card className="bg-white">
      <CardBody>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface p-2">
          <label className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={(e) => setSelectedIds(e.target.checked ? new Set(recipes.map((recipe) => recipe.version_id)) : new Set())}
              className="h-4 w-4 rounded border-border accent-accent"
            />
            Select all
          </label>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            aria-label="Sort recipes"
            className="min-h-9 rounded-lg border border-border bg-surface px-2 text-sm"
          >
            {sortOptions.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
          {selectedRecipes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted">{selectedRecipes.length} selected</span>
              <Button size="sm" variant="secondary" loading={bulkBusy} onClick={bulkDuplicate}>
                <CopyIcon className="h-3.5 w-3.5" />
                Duplicate
              </Button>
              <Button size="sm" variant="secondary" loading={bulkBusy} disabled={selectedPublished.length === 0} onClick={bulkUnpublish}>
                <EyeOffIcon className="h-3.5 w-3.5" />
                Take down
              </Button>
              <Button size="sm" variant="danger" loading={bulkBusy} disabled={selectedDrafts.length === 0} onClick={bulkMoveToTrash}>
                <TrashIcon className="h-3.5 w-3.5" />
                Move to Trash
              </Button>
            </div>
          )}
        </div>

        <ul>
          {sortedRecipes.map((r) => {
                const busy = pendingId === r.recipe_id;
                const missing = missingParts(r);
                const gaps = missing.length ? `Missing ${missing.join(", ")}` : "";
                const note =
                  r.status === "draft"
                    ? gaps || "Ready to publish"
                    : gaps || `${r.view_count} view${r.view_count === 1 ? "" : "s"} · ${r.like_count} like${r.like_count === 1 ? "" : "s"}`;
                const action = r.status === "published" ? "Edit" : missing.length ? "Finish" : "Review";
                const menuItems: MenuItem[] = [
                  {
                    label: r.status === "published" ? "Create or open edit draft" : "Edit draft",
                    icon: <PencilIcon />,
                    onClick: () => editRecipe(r),
                  },
                  { label: "Duplicate as draft", icon: <CopyIcon />, onClick: () => copyRecipe(r) },
                  ...(r.status === "published"
                    ? [{ label: "Take down for servicing", icon: <EyeOffIcon />, onClick: () => unpublish(r) }]
                    : []),
                  {
                    label: "Move to Trash",
                    icon: <TrashIcon />,
                    onClick: () => setConfirmingDeleteId(r.recipe_id),
                    disabled: r.status === "published",
                    disabledReason: "Unpublish this recipe first",
                    danger: true,
                  },
                ];
            return (
              <li key={r.version_id} className="border-t border-border py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(r.version_id)}
                    onChange={(e) => {
                      setSelectedIds((current) => {
                        const next = new Set(current);
                        if (e.target.checked) next.add(r.version_id);
                        else next.delete(r.version_id);
                        return next;
                      });
                    }}
                    className="h-5 w-5 shrink-0 accent-brand"
                    aria-label={`Select ${r.name}`}
                  />
                  {r.hero_image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.hero_image_url} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                  ) : (
                    <div className="h-14 w-14 shrink-0 rounded-xl bg-brand-soft" aria-hidden />
                  )}
                  <div className="min-w-0 flex-1 basis-40">
                    <button type="button" onClick={() => editRecipe(r)} className="text-left font-semibold hover:underline">
                      {r.name}
                    </button>
                    <p className="text-sm text-muted">{note}</p>
                    {r.status === "published" && (
                      <Link href={publicRecipeHref(r)} className="text-sm font-semibold text-brand hover:underline">
                        View live
                      </Link>
                    )}
                  </div>
                  <div className="ml-auto flex items-center gap-2">
                    <Badge tone={r.status === "published" ? "success" : "warning"}>
                      {r.status === "published" ? "Live" : "Draft"}
                    </Badge>
                    <Button variant="secondary" loading={busy} onClick={() => editRecipe(r)} className="min-w-24">
                      {action}
                    </Button>
                    <MoreMenu items={menuItems} label={`More actions for ${r.name}`} />
                  </div>
                </div>
                {confirmingDeleteId === r.recipe_id && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-danger-soft p-3">
                    <div className="text-sm">
                      Move draft <strong>{r.name}</strong> to Trash? You can restore it later.
                    </div>
                    <div className="flex gap-2">
                      <Button variant="secondary" onClick={() => setConfirmingDeleteId(null)}>
                        Cancel
                      </Button>
                      <Button variant="danger" loading={busy} onClick={() => del(r)}>
                        Move to Trash
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </CardBody>
    </Card>
  );
}

function completenessScore(recipe: AdminRecipeSummary) {
  return gapLabels.length - missingParts(recipe).length;
}

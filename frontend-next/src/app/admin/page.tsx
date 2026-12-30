"use client";

import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AutoResearchPanel } from "@/components/research/AutoResearchPanel";
import { CopyAssistField } from "@/components/research/CopyAssistField";
import { RecipeManagementTable } from "@/components/admin/RecipeManagementTable";
import { TrashPanel } from "@/components/admin/TrashPanel";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { IconButton } from "@/components/ui/IconButton";
import {
  CheckIcon,
  LogOutIcon,
  PlusIcon,
  SearchIcon,
  SendIcon,
  UploadIcon,
  XIcon,
} from "@/components/ui/icons";
import { PageSpinner } from "@/components/ui/Spinner";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { useRecipes } from "@/context/RecipesContext";
import { api, ApiError } from "@/lib/api";
import { adminRecipeHref, adminRecipeRef } from "@/lib/recipeLinks";
import type {
  AdminAuditLog,
  AdminRecipeSummary,
  LLMSettingsResponse,
  LLMUsageResponse,
  PendingRecipeFeedback,
  RecipeImportPreview,
  RecipeImportRow,
  RecipeResearchDetail,
  SiteAnalytics,
  TrashedRecipeSummary,
} from "@/lib/types";

type WorkspaceTab = "recipes" | "research" | "analytics" | "models";
type RecipeView = "needs" | "drafts" | "live" | "all" | "flagged" | "deleted";
type ImportStatus = { tone: "info" | "success" | "warning" | "error"; text: string } | null;

const tabCopy: Record<WorkspaceTab, { nav: string; title: string; description: string }> = {
  recipes: { nav: "Recipes", title: "Recipes", description: "Start with what needs you." },
  research: {
    nav: "New recipe",
    title: "New recipe",
    description: "Start from a dish name, pasted text or a spreadsheet.",
  },
  analytics: { nav: "Insights", title: "Insights", description: "What people cook, and what has happened lately." },
  models: { nav: "Settings", title: "Settings", description: "Which AI model does each job." },
};

/** Also understands the addresses of the screens that were merged into the recipe list. */
function startingPlace(): { tab: WorkspaceTab; view: RecipeView } {
  const requested = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("tab");
  if (requested === "research" || requested === "analytics" || requested === "models") {
    return { tab: requested, view: "needs" };
  }
  const view = requested === "feedback" ? "flagged" : requested === "trash" ? "deleted" : "needs";
  return { tab: "recipes", view };
}

/** A draft, or a live recipe with a gap visitors can see. */
function needsYou(recipe: AdminRecipeSummary) {
  return recipe.status === "draft" || Object.values(recipe.completeness).some((done) => !done);
}

const promptExamples = [
  "Create a Bengali mutton kosha recipe",
  "Research a classic patishapta recipe",
  "Convert this recipe to a lower-sugar version",
  "Make a traditional nolen gur sandesh",
];

const modelGroups = [
  {
    title: "Public experience",
    description: "Guest-facing AI behavior and recipe Q&A.",
    keys: ["recipe_context_chat", "recipe_customize"],
  },
  {
    title: "Recipe creation",
    description: "Draft generation, research planning, and broader recipe edits.",
    keys: ["recipe_draft", "gap_generation", "research_plan", "auto_research_crew", "recipe_wide_edit", "admin_assistant"],
  },
  {
    title: "Admin cleanup",
    description: "Moderation, extraction, and focused copy refinement.",
    keys: ["feedback_moderation", "dish_name_extraction", "copy_rewrite", "section_refine"],
  },
  {
    title: "Imports",
    description: "Spreadsheet and CSV mapping into draft recipes.",
    keys: ["recipe_import"],
  },
];

export default function AdminPage() {
  const { isAdmin, loading: authLoading, logout } = useAuth();
  const { reload: reloadRecipes } = useRecipes();
  const { push } = useToast();
  const router = useRouter();

  const [pendingFeedback, setPendingFeedback] = useState<PendingRecipeFeedback[]>([]);
  const [loadingFeedback, setLoadingFeedback] = useState(true);
  const [llmSettings, setLLMSettings] = useState<LLMSettingsResponse | null>(null);
  const [loadingLLMSettings, setLoadingLLMSettings] = useState(true);
  const [llmUsage, setLLMUsage] = useState<LLMUsageResponse | null>(null);
  const [siteAnalytics, setSiteAnalytics] = useState<SiteAnalytics | null>(null);
  const [auditLog, setAuditLog] = useState<AdminAuditLog[]>([]);
  const [loadingAnalytics, setLoadingAnalytics] = useState(true);
  const [adminRecipes, setAdminRecipes] = useState<AdminRecipeSummary[]>([]);
  const [trash, setTrash] = useState<TrashedRecipeSummary[]>([]);
  const [loadingRecipes, setLoadingRecipes] = useState(true);
  const [researchPrompt, setResearchPrompt] = useState("");
  const [startingResearch, setStartingResearch] = useState(false);
  const [activeResearchDraft, setActiveResearchDraft] = useState<RecipeResearchDetail | null>(null);
  const [importPreview, setImportPreview] = useState<RecipeImportPreview | null>(null);
  const [importStatus, setImportStatus] = useState<ImportStatus>(null);
  const [importing, setImporting] = useState(false);
  const [previewingImport, setPreviewingImport] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() => startingPlace().tab);
  const [recipeView, setRecipeView] = useState<RecipeView>(() => startingPlace().view);
  const [workspaceSearch, setWorkspaceSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");

  const loadFeedbackQueue = useCallback(async () => {
    setLoadingFeedback(true);
    try {
      setPendingFeedback(await api.listPendingFeedback());
    } catch (e) {
      push(e instanceof ApiError ? e.message : "Failed to load feedback review", "error");
    } finally {
      setLoadingFeedback(false);
    }
  }, [push]);

  const loadRecipeManagement = useCallback(async () => {
    setLoadingRecipes(true);
    try {
      const [recipes, trashed] = await Promise.all([api.listAllRecipesAdmin(), api.listTrash()]);
      setAdminRecipes(recipes);
      setTrash(trashed);
    } catch (e) {
      push(e instanceof ApiError ? e.message : "Failed to load recipes", "error");
    } finally {
      setLoadingRecipes(false);
    }
  }, [push]);

  const loadLLMSettings = useCallback(async () => {
    setLoadingLLMSettings(true);
    try {
      setLLMSettings(await api.getLLMSettings());
    } catch (e) {
      push(e instanceof ApiError ? e.message : "Failed to load model settings", "error");
    } finally {
      setLoadingLLMSettings(false);
    }
  }, [push]);

  const loadAnalytics = useCallback(async () => {
    setLoadingAnalytics(true);
    try {
      const [usage, audit, site] = await Promise.all([api.getLLMUsage(), api.getAuditLog(), api.getSiteAnalytics()]);
      setLLMUsage(usage);
      setAuditLog(audit);
      setSiteAnalytics(site);
    } catch (e) {
      push(e instanceof ApiError ? e.message : "Failed to load analytics", "error");
    } finally {
      setLoadingAnalytics(false);
    }
  }, [push]);

  useEffect(() => {
    if (isAdmin) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      loadFeedbackQueue();
      loadRecipeManagement();
      loadLLMSettings();
      loadAnalytics();
    }
  }, [isAdmin, loadAnalytics, loadFeedbackQueue, loadLLMSettings, loadRecipeManagement]);

  async function handleStartResearch(e: FormEvent) {
    e.preventDefault();
    const prompt = researchPrompt.trim();
    if (!prompt) return;
    setStartingResearch(true);
    let draft: RecipeResearchDetail | null = null;
    try {
      draft = await api.startResearch(prompt);
      // A new research prompt is already the user's intent to run the crew;
      // don't make them confirm that intent with a second click.
      setResearchPrompt("");
      const started = await api.runAutoResearch(adminRecipeRef(draft));
      setActiveResearchDraft(started);
    } catch (e) {
      // If draft creation succeeded but launching failed, keep the draft on
      // screen so the admin can retry instead of losing their prompt.
      if (draft) setActiveResearchDraft(draft);
      push(e instanceof ApiError ? e.message : "Couldn't start research", "error");
    } finally {
      setStartingResearch(false);
    }
  }

  function handleResearchComplete(updated: RecipeResearchDetail) {
    setActiveResearchDraft(updated);
    push("Research complete — opening the editor for review", "success");
    router.push(adminRecipeHref(updated));
  }

  async function handleImportPreview(file: File) {
    setPreviewingImport(true);
    setImportStatus({ tone: "info", text: `Reading ${file.name}...` });
    try {
      const preview = await api.previewRecipeImport(file);
      setImportPreview(preview);
      setImportStatus({
        tone: preview.valid_count > 0 ? "success" : "warning",
        text: `Previewed ${preview.rows.length} row${preview.rows.length === 1 ? "" : "s"} from ${file.name}: ${
          preview.valid_count
        } ready, ${preview.issue_count} need cleanup.`,
      });
    } catch (e) {
      const message = e instanceof ApiError ? e.message : "Import preview failed";
      setImportPreview(null);
      setImportStatus({ tone: "error", text: message });
      push(message, "error");
    } finally {
      setPreviewingImport(false);
    }
  }

  async function handleImportCommit(rows: RecipeImportRow[]) {
    setImporting(true);
    setImportStatus({ tone: "info", text: "Importing valid rows as draft recipes..." });
    try {
      const result = await api.commitRecipeImport(rows);
      push(`Imported ${result.created.length} draft recipe${result.created.length === 1 ? "" : "s"}`, "success");
      setImportPreview(null);
      setImportStatus({
        tone: result.created.length > 0 ? "success" : "warning",
        text: `Imported ${result.created.length} draft recipe${result.created.length === 1 ? "" : "s"}. ${
          result.skipped.length
        } row${result.skipped.length === 1 ? "" : "s"} skipped.`,
      });
      await handleRecipesChanged();
      setActiveTab("recipes");
      setRecipeView("drafts");
    } catch (e) {
      const message = e instanceof ApiError ? e.message : "Import failed";
      setImportStatus({ tone: "error", text: message });
      push(message, "error");
    } finally {
      setImporting(false);
    }
  }

  async function handleLogout() {
    await logout();
    router.push("/");
  }

  async function handleFeedbackDecided() {
    await loadFeedbackQueue();
  }

  async function handleRecipesChanged() {
    await Promise.all([loadRecipeManagement(), reloadRecipes()]);
  }

  const pendingFeedbackCount = pendingFeedback.length;
  const totalViews = adminRecipes.reduce((sum, r) => sum + r.view_count, 0);
  const totalDownloads = adminRecipes.reduce((sum, r) => sum + r.download_count, 0);
  const categories = useMemo(
    () => Array.from(new Set(adminRecipes.map((r) => r.category).filter(Boolean) as string[])).sort(),
    [adminRecipes]
  );
  const filteredRecipes = useMemo(() => {
    const q = workspaceSearch.trim().toLowerCase();
    return adminRecipes.filter((recipe) => {
      const matchesView =
        recipeView === "drafts"
          ? recipe.status === "draft"
          : recipeView === "live"
            ? recipe.status === "published"
            : recipeView === "needs"
              ? needsYou(recipe)
              : true;
      const matchesCategory = categoryFilter === "all" || recipe.category === categoryFilter;
      const haystack = [recipe.name, recipe.category, recipe.status, recipe.lineage, recipe.intro].filter(Boolean).join(" ").toLowerCase();
      const matchesSearch = !q || haystack.includes(q);
      return (q ? true : matchesView) && matchesCategory && matchesSearch;
    });
  }, [adminRecipes, categoryFilter, recipeView, workspaceSearch]);
  const filteredFeedback = useMemo(() => {
    const q = workspaceSearch.trim().toLowerCase();
    if (!q) return pendingFeedback;
    return pendingFeedback.filter((item) =>
      [item.recipe_name, item.author_name, item.comment, item.moderation_reason]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [pendingFeedback, workspaceSearch]);
  const filteredTrash = useMemo(() => {
    const q = workspaceSearch.trim().toLowerCase();
    if (!q) return trash;
    return trash.filter((recipe) => [recipe.name, recipe.category].filter(Boolean).join(" ").toLowerCase().includes(q));
  }, [trash, workspaceSearch]);
  const topRecipes = [...adminRecipes]
    .sort((a, b) => b.view_count + b.download_count - (a.view_count + a.download_count))
    .slice(0, 5);

  if (authLoading) return <PageSpinner />;

  if (!isAdmin) {
    return (
      <Card>
        <CardBody className="text-center text-muted">
          Log in to access this section.{" "}
          <Link href="/login" className="underline">
            Log in
          </Link>
          .
        </CardBody>
      </Card>
    );
  }

  const activeCopy = tabCopy[activeTab];
  const searchPlaceholder =
    activeTab !== "recipes"
      ? getSearchPlaceholder(activeTab)
      : recipeView === "flagged"
        ? "Search flagged feedback"
        : recipeView === "deleted"
          ? "Search deleted recipes"
          : getSearchPlaceholder(activeTab);
  const showSearch = activeTab === "recipes" || activeTab === "models";
  const views: { id: RecipeView; label: string; count: number }[] = [
    { id: "needs", label: "Needs you", count: adminRecipes.filter(needsYou).length },
    { id: "drafts", label: "Drafts", count: adminRecipes.filter((r) => r.status === "draft").length },
    { id: "live", label: "Live", count: adminRecipes.filter((r) => r.status === "published").length },
    { id: "all", label: "All", count: adminRecipes.length },
    { id: "flagged", label: "Flagged comments", count: pendingFeedbackCount },
    { id: "deleted", label: "Deleted", count: trash.length },
  ];
  const showList = recipeView !== "flagged" && recipeView !== "deleted";

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <nav className="flex flex-wrap items-center gap-2 border-b border-border pb-4" aria-label="Admin">
        {(["recipes", "analytics", "models"] as const).map((id) => (
          <button
            key={id}
            type="button"
            aria-current={activeTab === id ? "page" : undefined}
            onClick={() => {
              setActiveTab(id);
              setWorkspaceSearch("");
            }}
            className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${
              activeTab === id ? "bg-brand-soft text-brand" : "text-muted hover:text-foreground"
            }`}
          >
            {tabCopy[id].nav}
          </button>
        ))}
        <span className="flex-1" />
        <button type="button" onClick={handleLogout} className="inline-flex min-h-11 items-center gap-2 px-2 text-sm text-muted hover:text-foreground">
          <LogOutIcon className="h-4 w-4" />
          Sign out
        </button>
        <Button onClick={() => setActiveTab("research")}>
          <PlusIcon className="h-4 w-4" />
          New recipe
        </Button>
      </nav>

      <div>
        <h1 className="text-3xl">{activeCopy.title}</h1>
        <p className="mt-1 text-sm text-muted">{activeCopy.description}</p>
      </div>

      {activeTab === "recipes" && (
        <div className="flex flex-wrap items-center gap-2">
          {views.map((view) => (
            <button
              key={view.id}
              type="button"
              aria-pressed={recipeView === view.id}
              onClick={() => setRecipeView(view.id)}
              className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${
                recipeView === view.id ? "border-foreground bg-foreground text-background" : "border-border bg-surface hover:border-brand"
              }`}
            >
              {view.label} · {view.count}
            </button>
          ))}
        </div>
      )}

      {showSearch && (
        <div className="flex flex-wrap gap-2">
          <label className="flex min-h-11 min-w-0 flex-1 basis-64 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm text-muted focus-within:border-brand">
            <SearchIcon className="h-4 w-4" />
            <input
              value={workspaceSearch}
              onChange={(e) => setWorkspaceSearch(e.target.value)}
              className="min-w-0 flex-1 bg-transparent text-foreground placeholder:text-muted focus:outline-none"
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
            />
            {workspaceSearch && (
              <button type="button" onClick={() => setWorkspaceSearch("")} aria-label="Clear search" className="rounded p-1 hover:bg-surface-muted">
                <XIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </label>
          {activeTab === "recipes" && showList && categories.length > 0 && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-11 rounded-xl border border-border bg-surface px-3 text-sm"
              aria-label="Filter by category"
            >
              <option value="all">All categories</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {activeTab === "recipes" && showList && (
        <RecipesTab
          loading={loadingRecipes}
          recipes={filteredRecipes}
          totalRecipes={adminRecipes.length}
          onRecipesChanged={handleRecipesChanged}
        />
      )}

      {activeTab === "research" && (
        <NewRecipeTab
          prompt={researchPrompt}
          starting={startingResearch}
          preview={importPreview}
          importStatus={importStatus}
          previewingImport={previewingImport}
          importing={importing}
          onPromptChange={setResearchPrompt}
          onSubmit={handleStartResearch}
          activeDraft={activeResearchDraft}
          onResearchComplete={handleResearchComplete}
          onPreview={handleImportPreview}
          onImport={handleImportCommit}
          onClear={() => {
            setImportPreview(null);
            setImportStatus(null);
          }}
        />
      )}

      {activeTab === "recipes" && recipeView === "flagged" && (
        <FeedbackTab
          loadingFeedback={loadingFeedback}
          pendingFeedback={filteredFeedback}
          totalFeedback={pendingFeedback.length}
          onFeedbackDecided={handleFeedbackDecided}
        />
      )}

      {activeTab === "recipes" && recipeView === "deleted" && (
        <TrashTab loading={loadingRecipes} recipes={filteredTrash} totalRecipes={trash.length} onChanged={handleRecipesChanged} />
      )}

      {activeTab === "analytics" && (
        <AnalyticsTab
          topRecipes={topRecipes}
          totalViews={totalViews}
          totalDownloads={totalDownloads}
          loadingAnalytics={loadingAnalytics}
          llmUsage={llmUsage}
          siteAnalytics={siteAnalytics}
          auditLog={auditLog}
        />
      )}

      {activeTab === "models" && (
        <ModelsTab loading={loadingLLMSettings} settings={llmSettings} searchQuery={workspaceSearch} onChanged={loadLLMSettings} />
      )}
    </div>
  );
}

function RecipesTab({
  loading,
  recipes,
  totalRecipes,
  onRecipesChanged,
}: {
  loading: boolean;
  recipes: AdminRecipeSummary[];
  totalRecipes: number;
  onRecipesChanged: () => void;
}) {
  if (loading) {
    return (
      <Card>
        <CardBody>
          <PageSpinner label="Loading recipes..." />
        </CardBody>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="text-xs text-muted">Showing {recipes.length} of {totalRecipes}</div>
      <RecipeManagementTable recipes={recipes} onChanged={onRecipesChanged} />
    </div>
  );
}

function NewRecipeTab({
  prompt,
  starting,
  activeDraft,
  preview,
  importStatus,
  previewingImport,
  importing,
  onPromptChange,
  onSubmit,
  onResearchComplete,
  onPreview,
  onImport,
  onClear,
}: {
  prompt: string;
  starting: boolean;
  activeDraft: RecipeResearchDetail | null;
  preview: RecipeImportPreview | null;
  importStatus: ImportStatus;
  previewingImport: boolean;
  importing: boolean;
  onPromptChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onResearchComplete: (recipe: RecipeResearchDetail) => void;
  onPreview: (file: File) => void;
  onImport: (rows: RecipeImportRow[]) => void;
  onClear: () => void;
}) {
  const [mode, setMode] = useState<"ai" | "import">("ai");
  const importActive = Boolean(preview || previewingImport);

  return (
    <div className="space-y-4">
      <div
        className="relative grid h-11 w-80 grid-cols-2 rounded-full border border-border bg-surface p-1 text-sm shadow-inner"
        role="switch"
        aria-checked={mode === "import"}
        aria-label="Choose how to create a recipe"
      >
        <span
          className={`absolute bottom-1 left-1 top-1 w-[calc(50%-0.25rem)] rounded-full bg-brand shadow-sm transition-transform duration-200 ${
            mode === "import" ? "translate-x-full" : "translate-x-0"
          }`}
        />
        <button
          type="button"
          onClick={() => setMode("ai")}
          className={`relative z-10 whitespace-nowrap rounded-full px-3 font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-brand/40 ${
            mode === "ai" ? "text-white dark:text-brand-contrast" : "text-muted hover:text-foreground"
          }`}
          aria-pressed={mode === "ai"}
        >
          Create with AI
        </button>
        <button
          type="button"
          onClick={() => setMode("import")}
          className={`relative z-10 whitespace-nowrap rounded-full px-3 font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-brand/40 ${
            mode === "import" ? "text-white dark:text-brand-contrast" : "text-muted hover:text-foreground"
          }`}
          aria-pressed={mode === "import"}
        >
          Import spreadsheet
          {importActive && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-accent" />}
        </button>
      </div>

      {mode === "ai" && (
        <Card className="bg-white">
          <CardBody className="space-y-4">
            <form onSubmit={onSubmit} className="space-y-3">
              <CopyAssistField
                fieldLabel="new recipe research prompt"
                value={prompt}
                onChange={onPromptChange}
                placeholder="A dish name, a longer description, or paste a draft recipe to refine..."
                multiline
                rows={8}
              />
              <div className="flex flex-wrap gap-2">
                {promptExamples.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => onPromptChange(example)}
                    className="rounded-full border border-border bg-surface px-3 py-1.5 text-xs text-muted transition-colors hover:bg-brand-soft hover:text-ink focus:outline-none focus:ring-2 focus:ring-brand/40"
                  >
                    {example}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <IconButton
                  type="submit"
                  label="Start new draft"
                  icon={<SendIcon />}
                  size="md"
                  loading={starting}
                  disabled={!prompt.trim()}
                />
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      {activeDraft && (
        <Card className="bg-white">
          <CardBody className="space-y-3">
            <div>
              <h2 className="text-lg font-semibold text-ink">Research progress</h2>
              <p className="text-sm text-muted">
                Research starts automatically. When the draft is ready, CurryForward opens the editor automatically.
              </p>
            </div>
            <div className="min-h-[32rem]">
              <AutoResearchPanel
                recipe={activeDraft}
                onComplete={onResearchComplete}
              />
            </div>
          </CardBody>
        </Card>
      )}

      {mode === "import" && (
        <ImportTab
          preview={preview}
          status={importStatus}
          previewing={previewingImport}
          importing={importing}
          onPreview={onPreview}
          onImport={onImport}
          onClear={onClear}
        />
      )}
    </div>
  );
}

function ImportTab({
  preview,
  status,
  previewing,
  importing,
  onPreview,
  onImport,
  onClear,
}: {
  preview: RecipeImportPreview | null;
  status: ImportStatus;
  previewing: boolean;
  importing: boolean;
  onPreview: (file: File) => void;
  onImport: (rows: RecipeImportRow[]) => void;
  onClear: () => void;
}) {
  const validRows = preview?.rows.filter((row) => row.issues.length === 0) ?? [];
  const [selectedImportKeys, setSelectedImportKeys] = useState<Set<string>>(new Set());

  const selectedRows = preview?.rows.filter((row) => selectedImportKeys.has(importRowKey(row)) && row.issues.length === 0) ?? [];
  const allValidSelected = validRows.length > 0 && selectedRows.length === validRows.length;

  return (
    <div className="space-y-4">
      <Card className="bg-white">
        <CardBody className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-ink">Import from Excel</h2>
            <p className="text-sm text-muted">
              Upload a workbook with one or more tabs. CurryForward maps each sheet into recipe drafts for review.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm font-medium text-foreground hover:bg-surface-muted">
              <UploadIcon className="h-4 w-4" />
              Choose workbook
              <input
                type="file"
                accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) onPreview(file);
                }}
              />
            </label>
            {previewing && <span className="text-sm text-muted">Mapping workbook...</span>}
            {preview && <IconButton label="Clear import preview" icon={<XIcon />} onClick={onClear} />}
          </div>
          {status && (
            <div className={`rounded-md border p-3 text-sm ${importStatusClass(status.tone)}`}>
              {status.text}
            </div>
          )}
          <div className="rounded-md border border-border bg-surface-muted p-3 text-xs text-muted">
            Each tab should have a header row. Works best with columns like name, category, cuisine_tags, servings,
            ingredients, steps, intro, history, tips, watch_outs, and source_url. Messy column names are okay.
          </div>
        </CardBody>
      </Card>

      {preview && (
        <Card className="bg-white">
          <CardBody className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-ink">Preview</div>
                <div className="text-sm text-muted">
                  {preview.valid_count} ready · {preview.issue_count} need cleanup ·{" "}
                  {preview.file_type.toUpperCase()} ·{" "}
                  {preview.source === "ai" ? `AI mapped with ${preview.model}` : "fallback parser used"}
                </div>
                {preview.ai_error && <div className="mt-1 text-xs text-warning">{preview.ai_error}</div>}
              </div>
              <IconButton
                label="Import valid rows as drafts"
                icon={<CheckIcon />}
                loading={importing}
                disabled={validRows.length === 0}
                onClick={() => onImport(selectedRows.length ? selectedRows : validRows)}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface p-2">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={allValidSelected}
                  onChange={(e) =>
                    setSelectedImportKeys(e.target.checked ? new Set(validRows.map(importRowKey)) : new Set())
                  }
                  className="h-4 w-4 rounded border-border accent-accent"
                />
                Select all valid rows
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted">
                  {selectedRows.length || validRows.length} of {validRows.length} valid rows will import
                </span>
                {selectedRows.length > 0 && (
                  <Button size="sm" variant="secondary" onClick={() => setSelectedImportKeys(new Set())}>
                    Clear selection
                  </Button>
                )}
              </div>
            </div>
            <div className="space-y-2">
              {preview.rows.slice(0, 30).map((row, index) => (
                <div
                  key={`${row.sheet_name ?? "sheet"}-${row.row_number}-${index}`}
                  className={`rounded-md border p-3 ${
                    row.issues.length ? "border-warning/50 bg-warning-soft/30" : "border-border bg-surface"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <input
                        type="checkbox"
                        checked={selectedImportKeys.has(importRowKey(row))}
                        disabled={row.issues.length > 0}
                        onChange={(e) => {
                          setSelectedImportKeys((current) => {
                            const next = new Set(current);
                            const key = importRowKey(row);
                            if (e.target.checked) next.add(key);
                            else next.delete(key);
                            return next;
                          });
                        }}
                        className="mt-1 h-4 w-4 shrink-0 rounded border-border accent-accent disabled:opacity-40"
                        aria-label={`Select import row ${row.name}`}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-foreground">
                          {row.sheet_name ? `${row.sheet_name} · ` : ""}Row {row.row_number}: {row.name}
                        </div>
                        <div className="mt-1 text-xs text-muted">
                          {row.category || "No category"} · {row.components[0]?.ingredients.length ?? 0} ingredients ·{" "}
                          {row.steps.length} steps
                        </div>
                      </div>
                    </div>
                    {row.issues.length > 0 && (
                      <div className="text-xs font-medium text-warning">{row.issues.join(", ")}</div>
                    )}
                  </div>
                  {row.intro && <p className="mt-2 line-clamp-2 text-sm text-muted">{row.intro}</p>}
                </div>
              ))}
            </div>
            {preview.rows.length > 30 && (
              <div className="text-sm text-muted">Showing first 30 rows. Import still includes all valid rows.</div>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}

function importRowKey(row: RecipeImportRow) {
  return `${row.sheet_name ?? "sheet"}-${row.row_number}-${row.name}`;
}

function importStatusClass(tone: NonNullable<ImportStatus>["tone"]) {
  if (tone === "error") return "border-danger/40 bg-danger-soft/50 text-danger";
  if (tone === "warning") return "border-warning/40 bg-warning-soft/40 text-warning";
  if (tone === "success") return "border-success/40 bg-success-soft/40 text-success";
  return "border-border bg-surface-muted text-muted";
}

function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="mt-3 rounded-md border border-border bg-surface p-5 text-center">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-md bg-brand-soft text-ink">
        <span className="h-5 w-5">{icon}</span>
      </div>
      <div className="mt-3 font-semibold text-ink">{title}</div>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted">{body}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

function FeedbackTab({
  loadingFeedback,
  pendingFeedback,
  totalFeedback,
  onFeedbackDecided,
}: {
  loadingFeedback: boolean;
  pendingFeedback: PendingRecipeFeedback[];
  totalFeedback: number;
  onFeedbackDecided: () => void;
}) {
  return (
    <div className="max-w-3xl">
      {loadingFeedback ? (
        <Card>
          <CardBody>
            <PageSpinner label="Loading feedback review..." />
          </CardBody>
        </Card>
      ) : (
        <FeedbackReviewPanel items={pendingFeedback} totalItems={totalFeedback} onDecided={onFeedbackDecided} />
      )}
    </div>
  );
}

function FeedbackReviewPanel({
  items,
  totalItems,
  onDecided,
}: {
  items: PendingRecipeFeedback[];
  totalItems: number;
  onDecided: () => void;
}) {
  const { push } = useToast();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const selectedItems = useMemo(
    () => items.filter((item) => selectedIds.has(item.feedback_id)),
    [items, selectedIds]
  );
  const allSelected = items.length > 0 && selectedItems.length === items.length;

  async function decide(item: PendingRecipeFeedback, approved: boolean) {
    setPendingId(item.feedback_id);
    try {
      await api.decideFeedback(item.feedback_id, approved);
      push(approved ? "Feedback approved" : "Feedback rejected", "success");
      onDecided();
    } catch (e) {
      push(e instanceof ApiError ? e.message : "Feedback decision failed", "error");
    } finally {
      setPendingId(null);
    }
  }

  async function bulkDecide(approved: boolean) {
    setBulkBusy(true);
    try {
      for (const item of selectedItems) {
        await api.decideFeedback(item.feedback_id, approved);
      }
      push(`${approved ? "Approved" : "Rejected"} ${selectedItems.length} feedback item${selectedItems.length === 1 ? "" : "s"}`, "success");
      setSelectedIds(new Set());
      onDecided();
    } catch (e) {
      push(e instanceof ApiError ? e.message : "Bulk feedback decision failed", "error");
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <Card className="bg-white">
      <CardBody>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold">Feedback review</div>
          <div className="text-xs text-muted">Showing {items.length} of {totalItems}</div>
        </div>
        {items.length === 0 ? (
          <EmptyState
            icon={<CheckIcon />}
            title="No feedback needs review"
            body="Flagged comments, ratings, and recipe notes will appear here after the AI moderation scan."
            action={
              <Link href="/recipes" className="text-sm font-medium text-accent hover:underline">
                View public recipes
              </Link>
            }
          />
        ) : (
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface p-2">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={(e) => setSelectedIds(e.target.checked ? new Set(items.map((item) => item.feedback_id)) : new Set())}
                  className="h-4 w-4 rounded border-border accent-accent"
                />
                Select all
              </label>
              {selectedItems.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted">{selectedItems.length} selected</span>
                  <Button size="sm" variant="secondary" loading={bulkBusy} onClick={() => bulkDecide(true)}>
                    <CheckIcon className="h-3.5 w-3.5" />
                    Approve
                  </Button>
                  <Button size="sm" variant="danger" loading={bulkBusy} onClick={() => bulkDecide(false)}>
                    <XIcon className="h-3.5 w-3.5" />
                    Reject
                  </Button>
                </div>
              )}
            </div>
            {items.map((item) => {
              const busy = pendingId === item.feedback_id;
              return (
                <div key={item.feedback_id} className="rounded-md border border-border bg-surface p-2.5 transition-colors hover:bg-surface-muted/60">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(item.feedback_id)}
                        onChange={(e) => {
                          setSelectedIds((current) => {
                            const next = new Set(current);
                            if (e.target.checked) next.add(item.feedback_id);
                            else next.delete(item.feedback_id);
                            return next;
                          });
                        }}
                        className="mt-1 h-4 w-4 shrink-0 rounded border-border accent-accent"
                        aria-label={`Select feedback for ${item.recipe_name}`}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-medium text-foreground">{item.recipe_name}</span>
                          {item.rating != null && <Badge tone="neutral">{item.rating}/5</Badge>}
                        </div>
                        <div className="mt-1 text-xs text-muted">{item.author_name || "Anonymous"}</div>
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <IconButton
                        label="Approve feedback"
                        icon={<CheckIcon />}
                        loading={busy}
                        onClick={() => decide(item, true)}
                      />
                      <IconButton
                        label="Reject feedback"
                        icon={<XIcon />}
                        variant="danger"
                        loading={busy}
                        onClick={() => decide(item, false)}
                      />
                    </div>
                  </div>
                  <p className="mt-3 whitespace-pre-wrap text-sm text-foreground">{item.comment}</p>
                  {item.moderation_reason && (
                    <div className="mt-3 rounded-md bg-warning-soft px-3 py-2 text-xs text-warning">
                      {item.moderation_reason}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function TrashTab({
  loading,
  recipes,
  totalRecipes,
  onChanged,
}: {
  loading: boolean;
  recipes: TrashedRecipeSummary[];
  totalRecipes: number;
  onChanged: () => void;
}) {
  if (loading) {
    return (
      <Card>
        <CardBody>
          <PageSpinner label="Loading trash..." />
        </CardBody>
      </Card>
    );
  }
  return (
    <div className="space-y-3">
      <div className="rounded-md border border-border bg-white px-3 py-2 text-sm text-muted shadow-sm">
        Showing {recipes.length} of {totalRecipes} trashed recipes.
      </div>
      <TrashPanel recipes={recipes} onChanged={onChanged} />
    </div>
  );
}

function AnalyticsTab({
  topRecipes,
  totalViews,
  totalDownloads,
  loadingAnalytics,
  llmUsage,
  siteAnalytics,
  auditLog,
}: {
  topRecipes: AdminRecipeSummary[];
  totalViews: number;
  totalDownloads: number;
  loadingAnalytics: boolean;
  llmUsage: LLMUsageResponse | null;
  siteAnalytics: SiteAnalytics | null;
  auditLog: AdminAuditLog[];
}) {
  const totalModelCalls = llmUsage?.summary.reduce((sum, row) => sum + row.call_count, 0) ?? 0;
  const totalTokens = llmUsage?.summary.reduce((sum, row) => sum + row.total_tokens, 0) ?? 0;
  const maxModelCalls = Math.max(1, ...(llmUsage?.summary ?? []).map((row) => row.call_count));

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="bg-white xl:col-span-3">
        <CardBody>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="font-semibold">Public traffic · last 30 days</div>
              <div className="mt-1 text-sm text-muted">Admin sessions and private workspace routes are excluded.</div>
            </div>
            <div className="flex gap-6 text-right">
              <div><div className="text-2xl font-semibold text-ink">{siteAnalytics?.page_views_30d ?? 0}</div><div className="text-xs text-muted">Page views</div></div>
              <div><div className="text-2xl font-semibold text-ink">{siteAnalytics?.unique_visitors_30d ?? 0}</div><div className="text-xs text-muted">Visitors</div></div>
            </div>
          </div>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <div><div className="mb-2 text-xs font-semibold uppercase text-muted">Top pages</div>{(siteAnalytics?.top_pages ?? []).slice(0, 5).map((row) => <div key={row.path} className="flex justify-between border-b border-border py-2 text-sm last:border-0"><span className="truncate text-foreground">{row.path}</span><span className="text-muted">{row.views}</span></div>)}</div>
            <div><div className="mb-2 text-xs font-semibold uppercase text-muted">Traffic sources</div>{(siteAnalytics?.top_sources ?? []).slice(0, 5).map((row) => <div key={row.source} className="flex justify-between border-b border-border py-2 text-sm last:border-0"><span className="truncate text-foreground">{row.source}</span><span className="text-muted">{row.views}</span></div>)}</div>
          </div>
        </CardBody>
      </Card>
      <Card className="bg-white xl:col-span-2">
        <CardBody>
          <div className="font-semibold">Recipe engagement</div>
          <div className="mt-3 flex gap-6">
            <DashboardFact label="Views" value={totalViews} />
            <DashboardFact label="Downloads" value={totalDownloads} />
          </div>
          <div className="mt-4 space-y-3">
            {topRecipes.length > 0 ? (
              topRecipes.map((recipe) => (
                <div
                  key={recipe.recipe_id}
                  className="flex items-center justify-between gap-4 border-b border-border pb-2 last:border-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">{recipe.name}</div>
                    <div className="text-xs text-muted">{recipe.status}</div>
                  </div>
                  <div className="shrink-0 text-right text-xs text-muted">
                    <div>{recipe.view_count} views</div>
                    <div>{recipe.download_count} downloads</div>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-sm text-muted">No engagement data yet.</div>
            )}
          </div>
        </CardBody>
      </Card>

      <Card className="bg-white">
        <CardBody>
          <div className="font-semibold">Users</div>
          <p className="mt-2 text-sm text-muted">
            Single-admin auth today — no guest accounts or sessions to report yet.
          </p>
        </CardBody>
      </Card>

      <Card className="bg-white xl:col-span-3">
        <CardBody>
          <div className="font-semibold">Model usage</div>
          {loadingAnalytics ? (
            <PageSpinner label="Loading model usage..." />
          ) : (
            <>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-md border border-border bg-surface p-3">
                  <div className="text-xs uppercase text-muted">Logged calls</div>
                  <div className="mt-1 text-lg font-semibold text-ink">{totalModelCalls}</div>
                </div>
                <div className="rounded-md border border-border bg-surface p-3">
                  <div className="text-xs uppercase text-muted">Tokens</div>
                  <div className="mt-1 text-lg font-semibold text-ink">{totalTokens || "Partial"}</div>
                </div>
              </div>
              <div className="mt-3 space-y-2">
                {(llmUsage?.summary ?? []).slice(0, 6).map((row) => (
                  <div
                    key={`${row.task}-${row.model}`}
                    className="grid gap-2 rounded-md border border-border bg-surface p-3 text-sm md:grid-cols-[1fr_160px]"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-foreground">{row.task}</div>
                      <div className="truncate text-xs text-muted">{row.model || "unknown model"}</div>
                    </div>
                    <div className="text-xs text-muted">
                      <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className="h-full rounded-full bg-accent"
                          style={{ width: `${Math.max(8, (row.call_count / maxModelCalls) * 100)}%` }}
                        />
                      </div>
                      <div>{row.call_count} calls</div>
                      <div>{row.total_tokens || "no token data"}</div>
                    </div>
                  </div>
                ))}
                {(llmUsage?.summary ?? []).length === 0 && (
                  <div className="text-sm text-muted">No model calls logged yet.</div>
                )}
              </div>
            </>
          )}
        </CardBody>
      </Card>

      <Card className="bg-white xl:col-span-3">
        <CardBody>
          <div className="font-semibold">Recent admin activity</div>
          {loadingAnalytics ? (
            <PageSpinner label="Loading audit log..." />
          ) : auditLog.length > 0 ? (
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {auditLog.slice(0, 8).map((row) => (
                <div
                  key={row.log_id}
                  className="border-l-2 border-accent/60 bg-surface py-2 pl-3 pr-2 text-sm"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-foreground">{row.action.replaceAll("_", " ")}</div>
                    <div className="truncate text-xs text-muted">
                      {[row.target_type, row.target_id].filter(Boolean).join(" · ") || "workspace"}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-xs text-muted">{formatDate(row.created_at)}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-3 text-sm text-muted">No admin actions logged yet.</div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function formatDate(value: string | null) {
  if (!value) return "";
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function DashboardFact({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-border bg-surface p-3">
      <div className="text-2xl font-bold text-ink">{value}</div>
      <div className="mt-1 text-xs font-medium uppercase tracking-wide text-muted">{label}</div>
    </div>
  );
}

function getSearchPlaceholder(tab: WorkspaceTab) {
  if (tab === "recipes") return "Search recipes and drafts";
  if (tab === "models") return "Search model workflows";
  if (tab === "analytics") return "Search activity and usage";
  if (tab === "research") return "Search or jump to actions";
  return "Search recipes, drafts, or actions";
}

function ModelsTab({
  loading,
  settings,
  searchQuery,
  onChanged,
}: {
  loading: boolean;
  settings: LLMSettingsResponse | null;
  searchQuery: string;
  onChanged: () => void;
}) {
  const { push } = useToast();
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  async function update(key: string, model: string) {
    setSavingKey(key);
    try {
      await api.updateLLMSetting(key, model);
      push("Model default updated", "success");
      onChanged();
    } catch (e) {
      push(e instanceof ApiError ? e.message : "Could not update model default", "error");
    } finally {
      setSavingKey(null);
    }
  }

  async function applyPreset(pick: (setting: LLMSettingsResponse["settings"][number]) => string) {
    if (!settings) return;
    setBulkBusy(true);
    try {
      const changes = settings.settings.filter((setting) => pick(setting) !== setting.model);
      for (const setting of changes) {
        await api.updateLLMSetting(setting.key, pick(setting));
      }
      push(
        changes.length ? `Updated ${changes.length} model setting${changes.length === 1 ? "" : "s"}` : "Already up to date",
        changes.length ? "success" : "info"
      );
      onChanged();
    } catch (e) {
      push(e instanceof ApiError ? e.message : "Bulk update failed", "error");
    } finally {
      setBulkBusy(false);
    }
  }

  if (loading || !settings) {
    return (
      <Card className="bg-white">
        <CardBody>
          <PageSpinner label="Loading model settings..." />
        </CardBody>
      </Card>
    );
  }

  const byKey = new Map(settings.settings.map((setting) => [setting.key, setting]));
  const groupedKeys = new Set(modelGroups.flatMap((group) => group.keys));
  const providerStatus = Array.from(new Set(settings.models.map((model) => model.provider ?? "Other"))).map(
    (provider) => ({
      provider,
      available: settings.models.some((model) => (model.provider ?? "Other") === provider && model.available !== false),
    })
  );
  const models = settings.models;
  function cheapestModelFor(key: string) {
    const pool = isAnthropicOnlyTask(key) ? models.filter((m) => m.id.startsWith("anthropic/")) : models;
    return (pool.find((m) => m.available !== false) ?? pool[0])?.id;
  }
  const q = searchQuery.trim().toLowerCase();
  const grouped = [
    ...modelGroups.map((group) => ({
      ...group,
      settings: group.keys.map((key) => byKey.get(key)).filter(Boolean) as LLMSettingsResponse["settings"],
    })),
    {
      title: "Other",
      description: "Additional configured workflow defaults.",
      settings: settings.settings.filter((setting) => !groupedKeys.has(setting.key)),
    },
  ]
    .map((group) => ({
      ...group,
      settings: q
        ? group.settings.filter((setting) =>
            [
              group.title,
              group.description,
              setting.key,
              setting.label,
              setting.description,
              setting.model,
              setting.default_model,
            ]
              .filter(Boolean)
              .join(" ")
              .toLowerCase()
              .includes(q)
          )
        : group.settings,
    }))
    .filter((group) => group.settings.length > 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-white px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span className="font-semibold uppercase tracking-wide text-muted">Providers</span>
          {providerStatus.map((p) => (
            <span key={p.provider} className={p.available ? "text-foreground" : "text-danger"}>
              {p.provider} {p.available ? "✓" : "✗ missing key"}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" loading={bulkBusy} onClick={() => applyPreset((setting) => setting.default_model)}>
            Reset all to recommended
          </Button>
          <Button size="sm" variant="secondary" loading={bulkBusy} onClick={() => applyPreset((setting) => cheapestModelFor(setting.key) ?? setting.model)}>
            Set all to cheapest available
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-md border border-border bg-white px-3 py-2.5 text-xs text-muted">
        <span className="font-semibold uppercase tracking-wide text-muted">Badges</span>
        <span><strong className="font-medium text-foreground">public-facing</strong> — guests can trigger this</span>
        <span><strong className="font-medium text-foreground">admin-only</strong> — internal moderation/cleanup</span>
        <span><strong className="font-medium text-foreground">Anthropic-only</strong> — model choice restricted</span>
        <span><strong className="font-medium text-foreground">import</strong> — spreadsheet mapping</span>
        <span><strong className="font-medium text-foreground">cheap</strong> — a lower-cost model is recommended</span>
      </div>
      {grouped.length ? grouped.map((group) => (
        <Card key={group.title} className="bg-white">
          <CardBody>
            <div>
              <div className="font-semibold text-ink">{group.title}</div>
              <p className="mt-1 text-sm text-muted">{group.description}</p>
            </div>
            <div className="mt-4 space-y-3">
              {group.settings.map((setting) => (
                <div
                  key={setting.key}
                  className="grid gap-3 rounded-md border border-border bg-surface p-3 lg:grid-cols-[1fr_320px]"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="text-sm font-semibold text-foreground">{setting.label}</div>
                      {modelBadges(setting.key).map((badge) => (
                        <span key={badge} className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-muted">
                          {badge}
                        </span>
                      ))}
                    </div>
                    <div className="mt-1 text-xs text-muted">{setting.description}</div>
                    <div className="mt-2 text-xs text-muted">
                      Recommended: <span className="font-medium text-foreground">{modelLabel(settings, setting.default_model)}</span>
                    </div>
                    <div className="mt-1 text-xs text-muted">
                      Current: <span className="font-medium text-foreground">{modelLabel(settings, setting.model)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={setting.model}
                      onChange={(e) => update(setting.key, e.target.value)}
                      disabled={savingKey === setting.key}
                      className="w-full rounded-md border border-border bg-white px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/40 disabled:opacity-60"
                      aria-label={`Model for ${setting.label}`}
                    >
                      {settings.models.map((model) => (
                        <option
                          key={model.id}
                          value={model.id}
                          disabled={isAnthropicOnlyTask(setting.key) && !model.id.startsWith("anthropic/")}
                        >
                          {model.label}
                          {model.available === false ? " (key missing)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )) : (
        <Card className="bg-white">
          <CardBody>
            <EmptyState icon={<SearchIcon />} title="No model settings found" body="Try a different model, provider, or workflow search." />
          </CardBody>
        </Card>
      )}
    </div>
  );
}

function modelLabel(settings: LLMSettingsResponse, modelId: string) {
  return settings.models.find((model) => model.id === modelId)?.label ?? modelId;
}

function isAnthropicOnlyTask(key: string) {
  return key === "recipe_customize" || key === "recipe_draft" || key === "gap_generation";
}

function modelBadges(key: string) {
  const badges = [];
  if (key === "recipe_context_chat" || key === "recipe_customize") badges.push("public-facing");
  if (key.includes("import")) badges.push("import");
  if (isAnthropicOnlyTask(key)) badges.push("Anthropic-only");
  if (key.includes("moderation") || key.includes("rewrite") || key.includes("extraction") || key.includes("admin")) badges.push("admin-only");
  if (key.includes("plan") || key.includes("flash_lite")) badges.push("cheap");
  return badges;
}

"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/Button";

export function RecipeSearch({ initialQuery = "", className = "" }: { initialQuery?: string; className?: string }) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = query.trim();
    router.push(`/recipes?published=1${q ? `&q=${encodeURIComponent(q)}` : ""}`);
  }

  return (
    <form onSubmit={search} role="search" className={`flex gap-2 ${className}`}>
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label="Search recipes"
        placeholder="A dish or an ingredient"
        className="min-h-14 min-w-0 flex-1 rounded-xl border border-border bg-surface px-4 text-foreground placeholder:text-muted focus:border-brand focus:outline-none focus:ring-[3px] focus:ring-brand/25"
      />
      <Button type="submit" className="min-h-14">Find recipes</Button>
    </form>
  );
}

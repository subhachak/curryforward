export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-[family-name:var(--cf-font-display)] font-bold tracking-tight ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/cf/logos/symbol-light.svg" alt="" className="h-[1.6em] w-[1.6em] shrink-0" />
      <span>
        <span className="text-brand">curry</span>
        <span className="text-foreground">forward</span>
      </span>
    </span>
  );
}

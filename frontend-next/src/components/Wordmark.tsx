export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-[family-name:var(--cf-font-display)] font-bold tracking-tight ${className}`}>
      <span className="text-brand">curry</span>
      <span className="text-foreground">forward</span>
    </span>
  );
}

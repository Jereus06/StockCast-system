import { cn } from "@/lib/utils";

export function BrandLogo({
  compact = false,
  tagline = true,
  className,
}: {
  compact?: boolean;
  tagline?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("app-brand", compact && "app-brand--compact", className)}>
      <span className="app-brand-mark" aria-hidden="true">
        <img src="/brand/stockcast-sprocket.png" alt="" width={1254} height={1254} />
      </span>
      <span className="min-w-0">
        <span className="app-brand-wordmark">
          Stock<span>Cast</span>
        </span>
        {tagline && <span className="app-brand-tagline">Sales & inventory</span>}
      </span>
    </span>
  );
}

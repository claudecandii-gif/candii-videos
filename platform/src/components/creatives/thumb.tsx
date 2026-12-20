import { Film } from "lucide-react";
import { cn } from "../ui";

export function Thumb({ url, alt, className }: { url: string | null; alt: string; className?: string }) {
  return (
    <div className={cn("relative overflow-hidden bg-line-2", className)}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs; no image optimiser
        <img src={url} alt={alt} loading="lazy" className="absolute inset-0 size-full object-cover" />
      ) : (
        <div className="absolute inset-0 grid place-items-center text-ink-3">
          <Film className="size-6" aria-hidden />
        </div>
      )}
    </div>
  );
}

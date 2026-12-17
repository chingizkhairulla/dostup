import { cn } from "@/lib/utils";

/**
 * The dots under a day, one per lesson. Every dot is the same fixed square rounded into a
 * circle, and never shrinks, so the dots only differ in colour.
 */
export default function DayDots({ dots }: { dots: { id: string; className: string }[] }) {
  if (!dots.length) return null;
  return (
    <span className="flex max-w-full flex-wrap justify-center gap-0.5 px-0.5" aria-hidden="true">
      {dots.map(({ id, className }) => (
        <span key={id} data-dot className={cn("h-1.5 w-1.5 shrink-0 rounded-full", className)} />
      ))}
    </span>
  );
}

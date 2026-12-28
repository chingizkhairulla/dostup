import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type EmptyStateProps = {
  icon?: LucideIcon | null;
  title: string;
  hint?: string;
  className?: string;
};

const EmptyState = ({ icon: Icon, title, hint, className }: EmptyStateProps) => (
  <div className={cn("flex flex-col items-center px-3 py-8 text-center motion-safe:animate-fade-in", className)}>
    {Icon && (
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <Icon className="h-6 w-6 text-muted-foreground" strokeWidth={1.75} aria-hidden />
      </span>
    )}
    <p className="text-sm text-muted-foreground">{title}</p>
    {hint && <p className="public-meta mt-1">{hint}</p>}
  </div>
);

export default EmptyState;

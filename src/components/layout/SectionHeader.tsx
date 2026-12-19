import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type SectionHeaderProps = {
  title: ReactNode;
  actions?: ReactNode;
  className?: string;
};

/**
 * Shared page header for dashboard sections (Products, Materials, Schedule, Users, etc.).
 * Keeps the title on the left, optional action button(s) on the right, and a single
 * place to control top spacing across every section.
 */
const SectionHeader = ({ title, actions, className }: SectionHeaderProps) => (
  <div className={cn("flex items-center justify-between gap-3 pt-2 sm:pt-3", className)}>
    <h2 className="text-lg font-semibold leading-7 text-foreground">{title}</h2>
    {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
  </div>
);

export default SectionHeader;

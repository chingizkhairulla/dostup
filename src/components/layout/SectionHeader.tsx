import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type SectionHeaderProps = {
  title: ReactNode;
  actions?: ReactNode;
  className?: string;
};

/**
 * Shared page header for dashboard sections (Products, Materials, Schedule, Users, etc.).
 * Keeps the title fixed at the top-left, optional action button(s) stepped below on the right,
 * and a single place to control top spacing across every section.
 */
const SectionHeader = ({ title, actions, className }: SectionHeaderProps) => (
  <div className={cn("flex items-start justify-between gap-3 pt-2.5 sm:pt-3", className)}>
    <h2 className="text-lg font-semibold leading-7 text-foreground">{title}</h2>
    {actions ? (
      <div className="mt-4 flex shrink-0 flex-wrap items-center justify-end gap-2">{actions}</div>
    ) : null}
  </div>
);

export default SectionHeader;

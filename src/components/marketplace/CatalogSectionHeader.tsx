import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type CatalogSectionHeaderProps = {
  title: ReactNode;
  as?: "h1" | "h2";
  className?: string;
  titleClassName?: string;
  /** Shown at the right end of the row. */
  action?: ReactNode;
};

/**
 * Title row shared by the homepage rails and their full pages, so the title
 * keeps the same left edge and size when navigating between them.
 * The font shrinks on narrow phones so the title stays on one line.
 */
const CatalogSectionHeader = ({
  title,
  as: Heading = "h2",
  className,
  titleClassName,
  action,
}: CatalogSectionHeaderProps) => (
  <div className={cn("mb-6 flex items-center gap-2 sm:gap-4", className)}>
    <Heading
      className={cn(
        "min-w-0 font-bold tracking-tight text-[#1F2328]",
        titleClassName || "text-[clamp(20px,6vw,26px)]"
      )}
    >
      {title}
    </Heading>
    {action && <div className="ml-auto shrink-0">{action}</div>}
  </div>
);

export default CatalogSectionHeader;

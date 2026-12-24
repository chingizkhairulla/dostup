import { ReactNode } from "react";
import AppNavigationRail from "@/components/layout/AppNavigationRail";
import { useRailExpanded } from "@/hooks/useRailExpanded";
import type { RailSectionKey, SellerSectionKey } from "@/lib/navigation";

interface AppShellProps {
  children: ReactNode;
  activeSection?: RailSectionKey;
  sellerTab?: SellerSectionKey;
  mobileNav?: ReactNode;
  className?: string;
}

/** App chrome with navigation rail (desktop) and optional mobile nav. */
const AppShell = ({ children, activeSection, sellerTab, mobileNav, className }: AppShellProps) => {
  const { width } = useRailExpanded();

  return (
    <div className="min-h-screen bg-background">
      <AppNavigationRail activeSection={activeSection} sellerTab={sellerTab} />
      <div className={className}>
        <div
          className="md:pl-[var(--app-rail-width)] motion-safe:transition-[padding] motion-safe:duration-200 motion-safe:ease-out"
          style={{ ["--app-rail-width" as string]: `${width}px` }}
        >
          {children}
        </div>
      </div>
      {mobileNav}
    </div>
  );
};

export default AppShell;
export { AppShell as BuyerAppShell };

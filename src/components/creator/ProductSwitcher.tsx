import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronRight, Package, Check } from "lucide-react";
import { cn } from "@/lib/utils";

interface ProductOption { id: string; title: string; }

interface Props {
  products: ProductOption[];
  selectedId: string | null;
  onChange: (id: string) => void;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  hideIcon?: boolean;
  /** Dimmed while another filter ("all products") is on: a tap picks the shown product instead of opening the list. */
  inactive?: boolean;
  active?: boolean;
  fullTitleOnDesktop?: boolean;
  alwaysDropdown?: boolean;
}

const ProductSwitcher = ({ products, selectedId, onChange, className, placeholder, disabled, hideIcon, inactive = false, active = false, fullTitleOnDesktop = false, alwaysDropdown = false }: Props) => {
  const [open, setOpen] = useState(false);
  const selected = products.find((p) => p.id === selectedId);
  const displayTitle = selected ? selected.title : (placeholder || products[0]?.title || "");
  if (!selected && !placeholder && !products[0]) return null;

  const isSingle = products.length <= 1;
  const titleClass = cn("min-w-0 truncate text-left", fullTitleOnDesktop && "sm:whitespace-normal sm:break-words");

  if (isSingle && !alwaysDropdown) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        className={cn(
          "group gap-2 max-w-full font-medium cursor-default", fullTitleOnDesktop && "sm:h-auto sm:min-h-9 sm:py-2",
          active
            ? "border-primary/30 bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary hover:border-primary/40 font-semibold"
            : "border-input bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
          className
        )}
        title={displayTitle}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {!hideIcon && (
            <Package
              className={cn(
                "w-4 h-4 flex-shrink-0 transition-colors",
                active ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
              )}
            />
          )}
          <span className={titleClass}>{displayTitle}</span>
        </div>
      </Button>
    );
  }

  const shown = selected ?? products[0];
  const trigger = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled}
      className={cn(
        "group gap-2 max-w-full font-medium", fullTitleOnDesktop && "sm:h-auto sm:min-h-9 sm:py-2",
        active
          ? "border-primary/30 bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary hover:border-primary/40 font-semibold"
          : "border-input bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
        className
      )}
      title={displayTitle}
      onClick={inactive && shown ? () => onChange(shown.id) : undefined}
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        {!hideIcon && (
          <Package
            className={cn(
              "w-4 h-4 flex-shrink-0 transition-colors",
              active ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
            )}
          />
        )}
        <span className={titleClass}>{displayTitle}</span>
      </div>
      <ChevronRight
        className={cn(
          "w-4 h-4 flex-shrink-0 transition-transform duration-200 ml-auto",
          active ? "text-primary" : "text-muted-foreground group-hover:text-foreground",
          open && "rotate-90"
        )}
      />
    </Button>
  );

  if (inactive) return trigger;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-[200px] max-w-[90vw] sm:max-w-md">
        {products.map((p) => (
          <DropdownMenuItem
            key={p.id}
            onClick={() => {
              onChange(p.id);
              setOpen(false);
            }}
            className="group gap-2 cursor-pointer items-start py-2 focus:bg-primary focus:text-white"
          >
            <Check
              className={cn(
                "w-4 h-4 mt-0.5 flex-shrink-0 transition-colors",
                p.id === selectedId
                  ? "opacity-100 text-primary group-focus:text-white group-hover:text-white"
                  : "opacity-0"
              )}
            />
            <span className="truncate font-medium">{p.title}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default ProductSwitcher;

// Several products for the same time: every checked product gets its own slot.
// The list stays open while ticking; at least one product stays checked.
export const ProductMultiSwitcher = ({
  products,
  selectedIds,
  onChange,
  className,
  placeholder,
  disabled,
}: {
  products: ProductOption[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const chosen = products.filter((p) => selectedIds.includes(p.id));
  const label = chosen.length ? chosen.map((p) => p.title).join(", ") : placeholder || products[0]?.title || "";

  const toggle = (id: string) => {
    const has = selectedIds.includes(id);
    if (has && selectedIds.length === 1) return;
    // Keep the products' own order, so the first checked one stays the main one.
    const next = products.map((p) => p.id).filter((pid) => (pid === id ? !has : selectedIds.includes(pid)));
    onChange(next);
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          title={label}
          className={cn("group gap-2 max-w-full font-medium border-input bg-background text-muted-foreground hover:bg-muted hover:text-foreground", className)}
        >
          <span className="min-w-0 flex-1 truncate text-left">{label}</span>
          <ChevronRight className={cn("w-4 h-4 flex-shrink-0 ml-auto transition-transform duration-200", open && "rotate-90")} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-[200px] max-w-[90vw] sm:max-w-md">
        {products.map((p) => {
          const checked = selectedIds.includes(p.id);
          return (
            <DropdownMenuItem
              key={p.id}
              role="menuitemcheckbox"
              aria-checked={checked}
              onSelect={(event) => {
                event.preventDefault();
                toggle(p.id);
              }}
              className="gap-2 cursor-pointer items-start py-2 text-muted-foreground focus:bg-muted focus:text-foreground"
            >
              <Check className={cn("w-4 h-4 mt-0.5 flex-shrink-0 text-primary", checked ? "opacity-100" : "opacity-0")} />
              <span className="truncate font-medium">{p.title}</span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

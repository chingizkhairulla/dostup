import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

type ClassificationOption = {
  id: string;
  label: string;
  emoji?: string | null;
};

type ProductClassificationSelectProps = {
  id?: string;
  value: string;
  onValueChange: (value: string) => void;
  options: ClassificationOption[];
  placeholder: string;
  disabled?: boolean;
  className?: string;
};

const ProductClassificationSelect = ({
  id,
  value,
  onValueChange,
  options,
  placeholder,
  disabled,
  className,
}: ProductClassificationSelectProps) => {
  return (
    <Select
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
    >
      <SelectTrigger
        id={id}
        className={cn(
          "h-12 w-full rounded-xl px-3.5",
          "border border-[#D1D5DB] bg-white",
          "text-base font-normal text-[#111827]",
          "shadow-none transition-colors",
          "hover:border-[#9CA3AF]",
          "data-[state=open]:border-[#9CA3AF]",
          "focus:ring-0 focus:ring-offset-0",
          "focus-visible:ring-2 focus-visible:ring-primary/30",
          "[&>svg]:h-5 [&>svg]:w-5",
          "[&>svg]:text-[#6B7280] [&>svg]:opacity-100",
          "[&>svg]:transition-transform [&>svg]:duration-200",
          "data-[state=open]:[&>svg]:rotate-180",
          className,
        )}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>

      <SelectContent
        position="popper"
        side="bottom"
        align="start"
        sideOffset={5}
        collisionPadding={12}
        className={cn(
          "w-[var(--radix-select-trigger-width)]",
          "max-h-[min(240px,var(--radix-select-content-available-height))]",
          "rounded-xl border border-[#E5E7EB]",
          "bg-white p-0.5",
          "shadow-[0_8px_24px_rgba(0,0,0,0.12)]",
          "data-[side=bottom]:translate-y-0",
          "data-[side=top]:translate-y-0",
        )}
      >
        {options.map((option) => (
          <SelectItem
            key={option.id}
            value={option.id}
            className={cn(
              "min-h-11 sm:min-h-10",
              "cursor-pointer rounded-lg px-3 py-2",
              "text-base font-normal text-[#111827]",
              "transition-colors",
              "[&>span:first-child]:hidden",
              "focus:bg-muted focus:text-[#111827]",
              "data-[state=checked]:bg-[#FF6B00]/10",
              "data-[state=checked]:text-[#111827]",
              "data-[state=checked]:focus:bg-[#FF6B00]/10",
            )}
          >
            <span className="inline-flex items-center gap-2">
              {option.emoji && (
                <span aria-hidden="true" className="shrink-0">
                  {option.emoji}
                </span>
              )}

              <span>{option.label}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

export default ProductClassificationSelect;
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { useLanguage } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";

import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";

import {
  Drawer,
  DrawerContent,
  DrawerTitle,
} from "@/components/ui/drawer";

import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/components/ui/tabs";

import ProductClassificationSelect from "./ProductClassificationSelect";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import {
  categoryLabel,
  subcategoryLabel,
  type CatalogCategory,
} from "@/lib/catalog";

type SuggestionType = "topic" | "subcategory" | "category";

export type ProductSuggestion = {
  type: SuggestionType;
  name: string;
  categoryId: string;
  subcategoryId: string;
};

type ProductSuggestionDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: CatalogCategory[];
  categoryId: string;
  subcategoryId: string;
  onSubmit: (suggestion: ProductSuggestion) => Promise<boolean>;
};

const SUGGESTION_OPTIONS = [
  {
    value: "topic",
    tab: "тему",
    label: "Тема",
    placeholder: "Например: Немецкий язык",
  },
  {
    value: "subcategory",
    tab: "подкатегорию",
    label: "Подкатегория",
    placeholder: "Например: Для детей",
  },
  {
    value: "category",
    tab: "категорию",
    label: "Категория",
    placeholder: "Например: Услуги",
  },
] as const;

const ProductSuggestionDialog = ({
  open,
  onOpenChange,
  categories,
  categoryId,
  subcategoryId,
  onSubmit,
}: ProductSuggestionDialogProps) => {
  const isMobile = useIsMobile();
  const { language } = useLanguage();

  const [type, setType] = useState<SuggestionType>("topic");
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [selectedCategoryId, setSelectedCategoryId] =
    useState(categoryId);

  const [selectedSubcategoryId, setSelectedSubcategoryId] =
    useState(subcategoryId);

  const selectedCategory = categories.find(
    (category) => category.id === selectedCategoryId
  );

  const subcategories = selectedCategory?.subcategories ?? [];

  const showCategory = type !== "category";

  const showSubcategory =
    type === "topic" && subcategories.length > 0;

  const canSubmit =
    name.trim().length > 0 &&
    (!showCategory || Boolean(selectedCategory)) &&
    (!showSubcategory ||
      subcategories.some(
        (item) => item.id === selectedSubcategoryId
      )) &&
    !submitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;

    setSubmitting(true);

    try {
      const success = await onSubmit({
        type,
        name: name.trim(),
        categoryId: showCategory ? selectedCategoryId : "",
        subcategoryId: showSubcategory
          ? selectedSubcategoryId
          : "",
      });

      if (success) {
        onOpenChange(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const content = (
    <Tabs
      value={type}
      onValueChange={(value) => {
        setType(value as SuggestionType);
        setName("");
      }}
      className="w-full space-y-5"
    >
      <div className="flex justify-center">
        <TabsList
          className={cn(
            "inline-flex h-auto max-w-full items-center",
            "rounded-full border border-[#E5E7EB]",
            "bg-[#F3F4F6] p-1"
          )}
        >
          {SUGGESTION_OPTIONS.map((option) => (
            <TabsTrigger
              key={option.value}
              value={option.value}
              disabled={submitting}
              className={cn(
                "rounded-full border border-transparent",
                "px-3 py-1.5 sm:px-4",
                "text-sm sm:text-base font-medium",
                "text-[#6B7280] transition-colors",
                "data-[state=active]:bg-white",
                "data-[state=active]:text-[#111827]",
                "data-[state=active]:border-[#E5E7EB]",
                "data-[state=active]:shadow-sm"
              )}
            >
              <span className="relative -top-[2px]">
                {option.tab}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
      </div>

      {SUGGESTION_OPTIONS.map((option) => (
        <TabsContent
          key={option.value}
          value={option.value}
          className="space-y-4 mt-0"
        >
          {showCategory && (
            <div className="space-y-1.5">
              <Label
                htmlFor="suggestion-category"
                className="text-sm font-medium text-muted-foreground"
              >
                Категория
              </Label>

              <ProductClassificationSelect
                id="suggestion-category"
                value={selectedCategoryId}
                disabled={submitting}
                placeholder="Выберите категорию"
                onValueChange={(value) => {
                  setSelectedCategoryId(value);
                  setSelectedSubcategoryId("");
                }}
                options={categories.map((category) => ({
                  id: category.id,
                  emoji: category.emoji,
                  label: categoryLabel(category, language),
                }))}
              />
            </div>
          )}

          {showSubcategory && (
            <div className="space-y-1.5">
              <Label
                htmlFor="suggestion-subcategory"
                className="text-sm font-medium text-muted-foreground"
              >
                Подкатегория
              </Label>

              <ProductClassificationSelect
                id="suggestion-subcategory"
                value={selectedSubcategoryId}
                disabled={submitting}
                placeholder="Выберите подкатегорию"
                onValueChange={setSelectedSubcategoryId}
                options={subcategories.map((subcategory) => ({
                  id: subcategory.id,
                  emoji: subcategory.emoji,
                  label: subcategoryLabel(subcategory, language),
                }))}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label
              htmlFor="suggestion-name"
              className="text-sm font-medium text-muted-foreground"
            >
              {option.label}
            </Label>

            <div className="relative">
              <Input
                id="suggestion-name"
                value={name}
                disabled={submitting}
                onChange={(event) => setName(event.target.value)}
                placeholder={option.placeholder}
                className="h-12 rounded-xl border-[#D1D5DB] bg-white pl-3.5 pr-14 text-base font-normal shadow-none placeholder:text-[#9CA3AF]"
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    event.stopPropagation();
                    void handleSubmit();
                  }
                }}
              />

              <button
                type="button"
                aria-label="Отправить предложение"
                disabled={!canSubmit}
                onClick={() => void handleSubmit()}
                className={cn(
                  "absolute right-1.5 top-1/2 -translate-y-1/2",
                  "flex h-9 w-9 items-center justify-center",
                  "rounded-[10px] transition-colors focus-ring",
                  name.trim()
                    ? "bg-primary text-white"
                    : "bg-[#E5E7EB] text-[#9CA3AF]",
                  "disabled:cursor-not-allowed"
                )}
              >
                <ArrowRight className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>
          </div>
        </TabsContent>
      ))}
    </Tabs>
  );

  if (isMobile) {
    return (
      <Drawer
        open={open}
        onOpenChange={onOpenChange}
        shouldScaleBackground={false}
      >
        <DrawerContent
          aria-describedby={undefined}
          overlayClassName="bg-black/45"
          className={cn(
            "max-h-[90dvh] rounded-t-3xl border-0",
            "[&>div:first-child]:mt-2",
            "[&>div:first-child]:h-1",
            "[&>div:first-child]:w-11",
            "[&>div:first-child]:bg-gray-300"
          )}
        >
          <div className="overflow-y-auto px-5 pt-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
            <DrawerTitle className="mb-4 text-center text-xl font-semibold">
              Предложить
            </DrawerTitle>

            {content}
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
       hideCloseButton
       aria-describedby={undefined}
       overlayClassName="bg-black/45"
       onOpenAutoFocus={(event) => {
        event.preventDefault();
        document.getElementById("suggestion-title")?.focus();
       }}
       className="max-w-[520px] max-h-[90vh] overflow-y-auto rounded-[20px] sm:rounded-[20px] border-0 shadow-none p-7 gap-4"
     >
        <DialogTitle
         id="suggestion-title"
         tabIndex={-1}
         className="text-center text-2xl font-bold tracking-tight text-foreground outline-none"
        >
          Предложить
        </DialogTitle>

        {content}
      </DialogContent>
    </Dialog>
  );
};

export default ProductSuggestionDialog;
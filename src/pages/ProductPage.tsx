import { Link, useParams, useNavigate, useSearchParams, useLocation } from "react-router-dom";
import { useEffect, useState, useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import ContactSellerButton from "@/components/marketplace/ContactSellerButton";
import { productPricePeriod } from "@/lib/productPricePeriod";
import { marketplaceText } from "@/lib/marketplaceText";
import ShareProductButton from "@/components/share/ShareProductButton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ReportProductDialog } from "@/components/marketplace/ReportProductDialog";
import BackButton from "@/components/marketplace/BackButton";
import { isUuid } from "@/lib/productShare";
import MarketplaceHeader from "@/components/marketplace/MarketplaceHeader";
import ProductCover from "@/components/marketplace/ProductCover";
import PublicContainer from "@/components/marketplace/PublicContainer";
import ProductReviewsSection from "@/components/reviews/ProductReviewsSection";
import ProductVideoPlayer, { preloadVideoBlob } from "@/components/media/ProductVideoPlayer";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useProduct, useProductProgram, type Product, type ProductProgramItem, type ProductPricingOption } from "@/hooks/useProducts";
import { useAccessibleProducts } from "@/hooks/useAccessibleProducts";
import { useLanguage } from "@/contexts/LanguageContext";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { formatPriceTenge } from "@/lib/catalog";
import { touchRecentProduct } from "@/lib/buyerActivity";
import { sellerInitial } from "@/lib/productCover";
import { PRODUCT_TITLE_CLASS, productTitleSize } from "@/lib/productTitle";
import { invokeApi } from "@/lib/sessionApi";
import { rememberAuthNext } from "@/lib/creatorAuth";
import { loginPath, loginState } from "@/lib/loginModal";
import { ChevronLeft, ChevronRight, FileText, Folder, ImageIcon, Loader2, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import DOMPurify from "dompurify";
import { parseMarkdownToHtml } from "@/components/ui/RichTextEditor";

function sanitizeRichText(html: string | null | undefined): string {
  if (!html) return "";
  const hasHtml = /<[a-z][\s\S]*>/i.test(html);
  const formatted = hasHtml ? html : parseMarkdownToHtml(html);
  return DOMPurify.sanitize(formatted, {
    ADD_TAGS: [
      "b", "strong", "i", "em", "u", "s", "strike", "br", "p", "span",
      "ul", "ol", "li", "a", "h1", "h2", "h3", "h4", "code", "pre", "blockquote"
    ],
    ADD_ATTR: ["style", "href", "target", "class", "rel"],
  });
}

function renderSafeFormattedContent(text: string | null | undefined) {
  if (!text) return null;

  const lines = text.split("\n");
  return (
    <div className="whitespace-pre-wrap break-words space-y-1">
      {lines.map((line, idx) => {
        if (!line.trim() && line === "") {
          return <div key={idx} className="h-3" aria-hidden="true" />;
        }
        const parts = line.split(/(\*\*.*?\*\*)/g);
        return (
          <div key={idx} className="min-h-[1.4em]">
            {parts.map((part, pIdx) => {
              if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
                return (
                  <strong key={pIdx} className="font-bold text-foreground">
                    {part.slice(2, -2)}
                  </strong>
                );
              }
              return part;
            })}
          </div>
        );
      })}
    </div>
  );
}

const ProgramTree = ({ items, parentId }: { items: ProductProgramItem[]; parentId: string | null }) => {
  const children = items
    .filter((item) => (item.parent_id ?? null) === parentId)
    .sort((a, b) => a.order_index - b.order_index);
  if (children.length === 0) return null;

  return (
    <ul className="space-y-2">
      {children.map((item) => {
        const isFolder = item.type === "folder";
        return (
          <li key={item.id}>
            <div className="flex items-start gap-2 public-body text-foreground">
              {isFolder ? (
                <Folder className="mt-1 h-4 w-4 shrink-0 text-[#6B7280]" />
              ) : (
                <FileText className="mt-1 h-4 w-4 shrink-0 text-[#6B7280]" />
              )}
              <span>{item.title}</span>
            </div>
            {isFolder && (
              <div className="ml-6 mt-2">
                <ProgramTree items={items} parentId={item.id} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

const BuyButton = ({
  disabled,
  pausedMessage,
  onClick,
  label,
}: {
  disabled: boolean;
  pausedMessage: string;
  onClick: () => void;
  label: string;
}) => {
  if (disabled) {
    return (
      <div className="w-full rounded-2xl border border-border bg-muted/60 px-4 py-3 text-center text-sm text-foreground whitespace-pre-wrap">
        {pausedMessage}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-12 w-full rounded-2xl bg-[#FF6B00] px-6 text-base font-semibold text-white focus-ring hover:bg-[#E86000]"
    >
      {label}
    </button>
  );
};

type ProductPageProps = {
  isPreview?: boolean;
  previewProduct?: Product | null;
};

const ProductPage = ({ isPreview = false, previewProduct = null }: ProductPageProps) => {
  const { productId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t, language } = useLanguage();
  const { user, profileType, profiles, switchProfile } = useSimpleAuth();
  const { data: fetchedProduct, isLoading: fetchedLoading } = useProduct(isPreview ? undefined : productId);
  const product = isPreview ? previewProduct : fetchedProduct;
  const isLoading = isPreview ? false : fetchedLoading;
  const { data: program = [] } = useProductProgram(isPreview ? undefined : product?.id);
  const { productIds: accessibleProductIds } = useAccessibleProducts();
  const [switchBuyerOpen, setSwitchBuyerOpen] = useState(false);
  const [switchingBuyer, setSwitchingBuyer] = useState(false);

  const isSellerProfile = profileType === "creator" || profileType === "school";
  const isOwned = !isSellerProfile && Boolean(user && product?.id && accessibleProductIds.includes(product.id));

  const purchaseBarRef = useRef<HTMLDivElement | null>(null);
  const [purchaseBarHeight, setPurchaseBarHeight] = useState(112);
  useEffect(() => {
    const bar = purchaseBarRef.current;
    if (!bar) return;
    const measure = () => setPurchaseBarHeight(bar.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [product?.id]);

  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);

  const activeOption = useMemo(() => {
    if (!product?.pricing_options || product.pricing_options.length === 0) return null;
    if (selectedOptionId) {
      const found = product.pricing_options.find((o) => o.id === selectedOptionId);
      if (found) return found;
    }
    return product.pricing_options[0];
  }, [product?.pricing_options, selectedOptionId]);

  const effectivePrice = activeOption ? Number(activeOption.price) : Number(product?.price || 0);
  const effectiveHasTrial = activeOption ? Boolean(activeOption.has_free_trial) : Boolean(product?.has_free_trial);
  const effectiveTrialDays = activeOption ? activeOption.trial_days : product?.trial_days;

  const checkoutUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (searchParams.get("teacher")) {
      params.set("teacher", searchParams.get("teacher")!);
    }
    if (activeOption?.id) {
      params.set("option", activeOption.id);
    }
    const q = params.toString();
    return `/checkout/${product?.id || ""}${q ? `?${q}` : ""}`;
  }, [product?.id, searchParams, activeOption?.id]);

  const handleBuy = () => {
    if (isPreview) return;
    if (isSellerProfile) {
      setSwitchBuyerOpen(true);
      return;
    }
    navigate(checkoutUrl);
  };

  const switchToBuyerAndBuy = async () => {
    setSwitchingBuyer(true);
    const buyer = profiles.find((p) => p.type === "buyer");
    const result = buyer
      ? await switchProfile({ profileId: buyer.id })
      : await switchProfile({ createType: "buyer" });
    setSwitchingBuyer(false);
    if ("error" in result) {
      toast.error(t("switchProfileError"));
      return;
    }
    setSwitchBuyerOpen(false);
    navigate(checkoutUrl);
  };

  const [activatingTrial, setActivatingTrial] = useState(false);
  const queryClient = useQueryClient();
  const location = useLocation();

  const { data: trialInfo } = useQuery({
    queryKey: ["check-trial", product?.id, user?.id],
    queryFn: async () => {
      if (!user || !product?.id) return null;
      return invokeApi<{
        hasFreeTrial: boolean;
        hasUsedTrial: boolean;
        canUseTrial: boolean;
        trialDays: number | null;
        trialEndsAt: string | null;
      }>("checkout", {
        action: "check_trial",
        productId: product.id,
        sessionToken: localStorage.getItem("creator_token") || "",
      });
    },
    enabled: Boolean(!isPreview && user && product?.id && (effectiveHasTrial || product?.has_free_trial)),
  });

  const handleActivateTrial = async () => {
    if (isPreview) return;
    if (!user) {
      toast.error(t("loginRequiredCheckout") || "Для активации необходимо войти");
      const next = `/p/${product?.slug || product?.id}`;
      rememberAuthNext(next);
      navigate(loginPath(next), { state: loginState(location) });
      return;
    }
    if (isSellerProfile) {
      toast.info("Переключитесь на профиль покупателя");
      setSwitchBuyerOpen(true);
      return;
    }
    setActivatingTrial(true);
    try {
      const res = await invokeApi<{ ok: boolean; trialEndsAt: string; message?: string }>("checkout", {
        action: "activate_trial",
        productId: product?.id,
        sessionToken: localStorage.getItem("creator_token") || "",
      });
      if (res.ok) {
        toast.success(`Пробный период на ${effectiveTrialDays || product?.trial_days} дн. активирован!`);
        queryClient.invalidateQueries({ queryKey: ["simple-purchases"] });
        queryClient.invalidateQueries({ queryKey: ["check-trial", product?.id] });
        navigate("/dashboard");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Пробный период уже был использован");
    } finally {
      setActivatingTrial(false);
    }
  };

  useEffect(() => {
    if (isPreview) return;
    if (!product?.slug || !productId) return;
    if (isUuid(productId) && product.slug !== productId) {
      navigate(`/p/${encodeURIComponent(product.slug)}${window.location.search}`, { replace: true });
    }
  }, [product?.slug, productId, navigate, isPreview]);

  useEffect(() => {
    if (isPreview) return;
    if (!user?.id || !product?.id) return;
    touchRecentProduct(user.id, product.id);
  }, [user?.id, product?.id, isPreview]);

  const productMedia: Array<{ type: "image" | "video"; url: string }> = useMemo(() => {
    if (Array.isArray(product?.media) && product.media.length > 0) {
      return product.media;
    }
    const list: Array<{ type: "image" | "video"; url: string }> = [];
    if (product?.image_url) list.push({ type: "image", url: product.image_url });
    if (product?.video_url) list.push({ type: "video", url: product.video_url });
    return list;
  }, [product]);

  const [activeMediaIdx, setActiveMediaIdx] = useState(0);
  const touchStartXRef = useRef<number | null>(null);

  // Фоновая предзагрузка всех видео продукта для мгновенного старта
  useEffect(() => {
    productMedia.forEach((m) => {
      if (m.type === "video" && m.url) {
        preloadVideoBlob(m.url);
      }
    });
  }, [productMedia]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        {!isPreview && <MarketplaceHeader />}
        <div className="flex flex-1 justify-center py-24">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        {!isPreview && <MarketplaceHeader below={<div className="-ml-2 flex"><BackButton compactOnMobile /></div>} />}
        <PublicContainer className="flex-1 py-6">
          <p className="public-body text-[#6B7280]">
            {isPreview ? t("previewEmpty") : t("productNotFound")}
          </p>
        </PublicContainer>
      </div>
    );
  }

  const videoUrl = product.video_url;

  const handleMediaTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0].clientX;
  };

  const handleMediaTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const diff = e.changedTouches[0].clientX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(diff) > 40) {
      if (diff > 0) {
        setActiveMediaIdx((prev) => (prev > 0 ? prev - 1 : productMedia.length - 1));
      } else {
        setActiveMediaIdx((prev) => (prev < productMedia.length - 1 ? prev + 1 : 0));
      }
    }
  };
  const faq = Array.isArray(product.faq)
    ? product.faq.filter((it) => it && (it.question || it.answer))
    : [];
  const isPaused = Boolean(product.is_paused);
  const pausedMessage: string =
    (product.paused_message && String(product.paused_message).trim()) || t("productPausedDefault");
  const sellerName = product.author_name || t("author");
  const actions = marketplaceText(language);
  const freeLabel = actions.free;
  const isFree = effectivePrice === 0;
  const priceLabel = isFree ? freeLabel : formatPriceTenge(effectivePrice);
  const periodLabel = productPricePeriod(
    language,
    activeOption?.payment_type === "one_time" || (!activeOption && product.payment_type === "one_time")
      ? null
      : activeOption?.recurring_interval ?? product.recurring_interval ?? product.billing_period,
    activeOption?.access_duration_days ?? activeOption?.recurring_custom_days ?? product.access_duration_days ?? 30,
  );
  // Editor preview of an unfilled product: placeholder labels are shown muted.
  const placeheld = new Set(isPreview ? product.preview_placeholders ?? [] : []);
  const placeholderClass = (field: "title" | "headline" | "description", normal: string) =>
    placeheld.has(field) ? "text-muted-foreground" : normal;

  const sellerIdentity = (
    <>
      <Avatar className="h-10 w-10 shrink-0">
        {product.seller_avatar_url && (
          <AvatarImage src={product.seller_avatar_url} alt="" />
        )}
        <AvatarFallback>{sellerInitial(sellerName)}</AvatarFallback>
      </Avatar>
      <span className="min-w-0 break-words text-sm font-medium text-foreground">{sellerName}</span>
    </>
  );

  const sellerBlock = product.seller_handle && !isPreview ? (
    <Link
      to={`/s/${encodeURIComponent(product.seller_handle)}`}
      className="flex min-w-0 items-center gap-3 rounded-md focus-ring"
    >
      {sellerIdentity}
    </Link>
  ) : (
    <div className="flex min-w-0 items-center gap-2">{sellerIdentity}</div>
  );

  const hasMultipleOptions = (product.pricing_options?.length ?? 0) > 1;
  const trialButton = effectiveHasTrial && effectiveTrialDays && !isPaused && !trialInfo?.hasUsedTrial ? (
    <Button
      type="button"
      variant="outline"
      className="w-full rounded-xl border-primary/40 text-primary"
      disabled={activatingTrial}
      onClick={handleActivateTrial}
    >
      {activatingTrial && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
      {actions.trial(effectiveTrialDays)}
    </Button>
  ) : null;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* The back button rides in the sticky header bar, so it stays in view. */}
      {!isPreview && (
        <MarketplaceHeader below={
          <div data-testid="product-navigation" className="flex min-w-0 items-center gap-2">
            <div className="-ml-2 shrink-0"><BackButton compactOnMobile /></div>
            {sellerBlock}
          </div>
        } />
      )}
      <PublicContainer className={isPreview ? "!w-full !max-w-none !px-3 pb-8 pt-3" : cn("flex-1 pb-28 pt-4 lg:pb-16 lg:pt-6", trialButton && "pb-36")}>

        <div className={cn("grid grid-cols-1 items-start gap-8", !isPreview && "lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-10")}>
          <div>
            <div className="space-y-3">
              <div
                className="relative aspect-[16/9] max-h-[360px] w-full overflow-hidden rounded-2xl bg-black/5"
                onTouchStart={productMedia.length > 1 ? handleMediaTouchStart : undefined}
                onTouchEnd={productMedia.length > 1 ? handleMediaTouchEnd : undefined}
              >
                {productMedia.length === 0 && isPreview && !product.image_url ? (
                  // Editor preview of a product with no cover yet: an image icon
                  // marks where the cover will go.
                  <div
                    data-testid="preview-cover-placeholder"
                    className="flex h-full w-full items-center justify-center bg-muted"
                  >
                    <ImageIcon className="h-16 w-16 text-muted-foreground/60" aria-hidden />
                  </div>
                ) : productMedia.length === 0 ? (
                  <ProductCover
                    productId={product.id}
                    title={product.title}
                    imageUrl={product.image_url}
                    decorative={false}
                    className="rounded-2xl"
                  />
                ) : productMedia[activeMediaIdx]?.type === "video" ? (
                  <ProductVideoPlayer
                    key={productMedia[activeMediaIdx].url}
                    src={productMedia[activeMediaIdx].url}
                    controls
                    playsInline
                    objectFit="contain"
                    className="w-full h-full"
                  />
                ) : (
                  <img
                    key={productMedia[activeMediaIdx]?.url}
                    src={productMedia[activeMediaIdx]?.url}
                    alt={product.title}
                    className="w-full h-full object-cover"
                  />
                )}

                {/* Стрелки переключения */}
                {productMedia.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveMediaIdx((prev) => (prev > 0 ? prev - 1 : productMedia.length - 1))}
                      className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center transition-all z-10"
                      title="Предыдущее"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveMediaIdx((prev) => (prev < productMedia.length - 1 ? prev + 1 : 0))}
                      className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center transition-all z-10"
                      title="Следующее"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}
              </div>

              {/* Точки-индикаторы снизу (как карточки вопросов) */}
              {productMedia.length > 1 && (
                <div className="flex items-center justify-center gap-1.5 py-1">
                  {productMedia.map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setActiveMediaIdx(i)}
                      className={cn(
                        "h-1.5 rounded-full transition-all",
                        i === activeMediaIdx
                          ? "w-4 bg-primary"
                          : "w-1.5 bg-muted-foreground/30 hover:bg-muted-foreground/60"
                      )}
                      title={`Медиа ${i + 1}`}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="mt-6">
              <h1
                className={cn(
                  PRODUCT_TITLE_CLASS[productTitleSize(product.title)],
                  "text-balance min-w-0 whitespace-pre-wrap break-words",
                  placeholderClass("title", "text-foreground"),
                )}
              >
                {renderSafeFormattedContent(product.title)}
              </h1>
              {isPreview && isFree && product.preview_is_paid !== true && (
                <p className="mt-3 font-semibold text-foreground">{freeLabel}</p>
              )}
            </div>
            {product.headline && (
              <div className={cn("public-body mt-3 whitespace-pre-wrap break-words", placeholderClass("headline", "text-foreground"))}>
                {renderSafeFormattedContent(product.headline)}
              </div>
            )}
            {product.description && (
              <div
                data-placeholder={placeheld.has("description") || undefined}
                className="prose prose-base sm:prose-lg max-w-none text-foreground/90 break-words mt-4 data-[placeholder]:text-muted-foreground
                  [&_strong]:text-foreground [&_strong]:font-bold
                  [&_h1]:text-foreground [&_h1]:font-bold [&_h1]:text-2xl [&_h1]:mt-6 [&_h1]:mb-3
                  [&_h2]:text-foreground [&_h2]:font-bold [&_h2]:text-xl [&_h2]:mt-5 [&_h2]:mb-2.5
                  [&_h3]:text-foreground [&_h3]:font-semibold [&_h3]:text-lg [&_h3]:mt-4 [&_h3]:mb-2
                  [&_p]:mb-3 [&_p]:leading-relaxed
                  [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-3 [&_ul]:space-y-1
                  [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-3 [&_ol]:space-y-1
                  [&_li]:leading-relaxed
                  [&_a]:text-primary [&_a]:underline"
                dangerouslySetInnerHTML={{ __html: sanitizeRichText(product.description) }}
              />
            )}

            {program.length > 0 && (
              <div className="mt-8">
                <h2 className="mb-4 text-lg font-semibold text-foreground">
                  {t("courseProgram")}
                </h2>
                <ProgramTree items={program} parentId={null} />
              </div>
            )}

            {product.has_schedule && (
              <p className="public-meta mt-8 rounded-2xl bg-[#F3F4F6] px-4 py-3">
                {t("productScheduleNote")}
              </p>
            )}

            {faq.length > 0 && (
              <div className="mt-8">
                <h2 className="mb-2 text-lg font-semibold text-foreground">
                  {t("faqTitle")}
                </h2>
                <Accordion type="single" collapsible className="w-full">
                  {faq.map((item, idx) => (
                    <AccordionItem key={idx} value={`faq-${idx}`} className="border-border">
                      <AccordionTrigger className="text-left font-semibold text-foreground hover:no-underline whitespace-pre-wrap break-words text-base py-3.5">
                        {renderSafeFormattedContent(item.question)}
                      </AccordionTrigger>
                      <AccordionContent className="text-base text-foreground/85 leading-relaxed pt-1 pb-4">
                        {renderSafeFormattedContent(item.answer)}
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </div>
            )}

            {!isPreview && hasMultipleOptions && (
              <fieldset className="mt-8 flex flex-wrap gap-2">
                <legend className="mb-2 text-sm font-medium">{actions.pricingOption}</legend>
                {product.pricing_options?.map((option) => (
                  <label key={option.id} className="flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm">
                    <input type="radio" name="product-pricing-option" className="accent-primary"
                      checked={activeOption?.id === option.id} onChange={() => setSelectedOptionId(option.id)} />
                    {formatPriceTenge(Number(option.price))} · {productPricePeriod(
                      language, option.recurring_interval, option.access_duration_days ?? option.recurring_custom_days ?? 30,
                    )}
                  </label>
                ))}
              </fieldset>
            )}

            <ProductReviewsSection productId={product.id} preview={isPreview} />

            {!isPreview && (
              <div className="mt-10 grid grid-cols-[2.25rem_auto_2.25rem] items-center justify-center gap-2">
                <div aria-hidden="true" />
                <ShareProductButton
                  title={product.title}
                  id={product.id}
                  slug={product.slug}
                  sellerHandle={product.seller_handle}
                />
                <Popover>
                  <PopoverTrigger asChild>
                    <Button type="button" variant="outline" size="icon" className="h-9 w-9"
                      aria-label={actions.more}>
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-max p-1">
                    <ReportProductDialog productId={product.id} productTitle={product.title} className="w-full justify-start" />
                    {product.seller_handle && <ContactSellerButton handle={product.seller_handle} inMenu />}
                  </PopoverContent>
                </Popover>
              </div>
            )}
          </div>

          {!isPreview && <aside
            data-testid="purchase-aside"
            className="hidden lg:sticky lg:top-[var(--public-sticky-offset,6rem)] lg:block"
          >
            <div className={cn("rounded-2xl border border-border bg-card p-6 shadow-sm",
              !isPaused && "flex aspect-square flex-col justify-center")}>
              {!isFree && !isPaused && (
                <>
                  <p className="text-3xl font-bold tracking-tight text-foreground">{priceLabel}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{periodLabel}</p>
                </>
              )}
              <div className={cn(!isFree && !isPaused && "mt-6")}>
                {isOwned ? (
                  <button
                    type="button"
                    onClick={() => navigate("/dashboard/materials")}
                    className="h-12 w-full rounded-2xl bg-[#FF6B00] px-6 text-base font-semibold text-white focus-ring hover:bg-[#E86000]"
                  >
                    {t("goToMaterials")}
                  </button>
                ) : (
                  <BuyButton disabled={isPaused} pausedMessage={pausedMessage} onClick={handleBuy}
                    label={isFree ? freeLabel : t("buy")} />
                )}
              </div>
            </div>
            {trialButton && <div className="mt-3">{trialButton}</div>}
          </aside>}
        </div>

      </PublicContainer>


      {!isPreview && <div className="fixed bottom-0 left-0 right-0 z-20 border-t border-border bg-background/90 p-3 backdrop-blur-lg safe-area-inset lg:hidden">
        <PublicContainer className="flex flex-col gap-2">
          {isOwned ? (
            <button
              type="button"
              onClick={() => navigate("/dashboard/materials")}
              className="h-12 w-full rounded-2xl bg-[#FF6B00] px-6 text-base font-semibold text-white focus-ring hover:bg-[#E86000]"
            >
              {t("goToMaterials")}
            </button>
          ) : isPaused ? (
            <div className="w-full rounded-2xl border border-border bg-muted/60 px-4 py-3 text-center text-sm text-foreground whitespace-pre-wrap">
              {pausedMessage}
            </div>
          ) : (
            <>
              {trialButton}
              <div className="flex items-center gap-4">
                {!isFree && <p className="shrink-0 text-lg font-bold tabular-nums text-foreground">{priceLabel}</p>}
                <button
                  type="button"
                  onClick={handleBuy}
                  className="h-12 min-w-0 flex-1 rounded-2xl bg-[#FF6B00] px-6 text-base font-semibold text-white focus-ring hover:bg-[#E86000]"
                >
                  {isFree ? freeLabel : t("buy")}
                </button>
              </div>
            </>
          )}
        </PublicContainer>
      </div>}

      <AlertDialog open={switchBuyerOpen} onOpenChange={setSwitchBuyerOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("switchToBuyerTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("switchToBuyerDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={switchingBuyer}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction disabled={switchingBuyer} onClick={() => void switchToBuyerAndBuy()}>
              {switchingBuyer ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {t("switchToBuyerAction")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default ProductPage;

import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { enUS, kk, ru } from "date-fns/locale";
import ProductCover from "@/components/marketplace/ProductCover";
import StorefrontActions from "@/components/product/StorefrontActions";
import ReviewProductDialog from "@/components/reviews/ReviewProductDialog";
import { Stars } from "@/components/reviews/ReviewItem";
import { useLanguage } from "@/contexts/LanguageContext";
import { useProductReviews } from "@/hooks/useProductReviews";
import { productHref, type CatalogProduct } from "@/lib/catalog";
import { priceOrFree } from "@/lib/marketplaceText";
import type { AccessTerm, PurchaseRowData } from "@/lib/purchasePayment";
import type { TranslationKey } from "@/lib/translations";
import { cn } from "@/lib/utils";

// Desktop: one grid for the whole table. The header and every row span all six columns and
// reuse them through subgrid, so a column is as wide as its widest value in any row and every
// value sits right under its own title.
const TABLE_GRID = "xl:grid xl:grid-cols-[minmax(0,1fr)_repeat(5,max-content)] xl:gap-x-8";
const ROW_GRID = "xl:col-span-6 xl:grid xl:grid-cols-subgrid xl:items-center";

const PERIOD_KEYS: Record<string, TranslationKey> = {
  "1m": "accessMonth",
  "3m": "accessQuarter",
  "1y": "accessYear",
};

const pillBase =
  "inline-flex h-7 items-center whitespace-nowrap rounded-full border px-3 text-[13px] font-medium transition-colors focus-ring";

/** «Оставить отзыв» and «Оплатить»: white, light orange on hover. */
const pillButton = cn(
  pillBase,
  "border-[#E3E5E8] bg-white text-[#1F2328] hover:border-[#FF6B00]/30 hover:bg-[#FF6B00]/10 hover:text-[#FF6B00]",
);

/** The payment button takes the colour of how close the end of access is. */
const URGENCY_BUTTON = {
  far: cn(pillBase, "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"),
  soon: cn(pillBase, "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100"),
  expired: cn(pillBase, "border-red-200 bg-red-50 text-red-600 hover:bg-red-100"),
};

interface PurchasesListProps {
  rows: Array<{ data: PurchaseRowData; product: CatalogProduct }>;
}

const PurchasesList = ({ rows }: PurchasesListProps) => {
  const { t } = useLanguage();
  const titles: TranslationKey[] = [
    "purchasesColPrice",
    "purchasesColAccess",
    "purchasesColDate",
    "purchasesColPayment",
    "purchasesColReview",
  ];

  return (
    <div className={cn("w-full min-w-0", TABLE_GRID)}>
      <div
        className={cn(
          "hidden border-b border-border pb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground",
          ROW_GRID,
        )}
      >
        {/* The product column has no title; the others stand in the middle of their column. */}
        <span />
        {titles.map((key) => (
          <span key={key} className="text-center">
            {t(key)}
          </span>
        ))}
      </div>

      {rows.map(({ data, product }) => (
        <PurchaseRow key={product.id} data={data} product={product} />
      ))}
    </div>
  );
};

const PurchaseRow = ({ data, product }: { data: PurchaseRowData; product: CatalogProduct }) => {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const locale = { en: enUS, kk, ru }[language];
  const coverUrl = product.media?.find((m) => m.type === "image")?.url ?? product.image_url;
  const payNow = () => navigate(`/checkout/${product.id}${data.payment.kind === "renew" ? "?renew=1" : ""}`);

  return (
    <div className={cn("border-b border-border py-4", ROW_GRID)}>
      <Link
        to={productHref(product)}
        className="group flex min-w-0 items-center gap-4 rounded-lg focus-ring"
      >
        <div className="aspect-[16/10] w-24 shrink-0 overflow-hidden rounded-lg bg-muted">
          <ProductCover
            productId={product.id}
            title={product.title}
            imageUrl={coverUrl}
            emoji={product.category_emoji}
          />
        </div>
        <div className="min-w-0">
          <p className="line-clamp-2 font-medium text-foreground group-hover:underline">
            {product.title}
          </p>
          <p className="mt-1 truncate text-sm text-muted-foreground">
            {product.seller_display_name || t("author")}
          </p>
        </div>
      </Link>

      {/* Phone: label/value pairs under the product. Desktop: `md:contents` puts the cells in the row grid. */}
      <div className="mt-3 grid grid-cols-2 lg:grid-cols-[1fr_1.5fr_1.1fr_1.2fr_1.2fr] xl:mt-0 xl:contents">
        <Cell label={t("purchasesColPrice")} className="border-b border-r pb-3">
          <p className="whitespace-nowrap text-sm font-medium tabular-nums text-foreground">
            {priceOrFree(data.amount || product.price, language)}
          </p>
        </Cell>
        <Cell label={t("purchasesColAccess")} className="border-b pb-3">
          <p className="whitespace-nowrap text-sm text-foreground">
            {accessLabel(data.access, t, (d) => format(d, "d MMM", { locale }))}
          </p>
        </Cell>
        <Cell label={t("purchasesColDate")} className="border-b border-r py-3">
          <p className="whitespace-nowrap text-sm text-foreground">
            {format(data.purchasedAt, "d MMM yyyy", { locale })}
          </p>
        </Cell>
        <Cell label={t("purchasesColPayment")} className="border-b py-3">
          <PaymentCell data={data} product={product} onPay={payNow} />
        </Cell>
        <Cell label={t("purchasesColReview")} className="pt-3">
          <ReviewCell productId={product.id} productTitle={product.title} />
        </Cell>
      </div>
    </div>
  );
};

// The label (phone only) and the value stand in the middle of their column, under the centred title.
// Phone: every value sits in a box as tall as a button, so the fields line up in height.
// Phone: thin grey lines between the cells (`className`); the computer table has none.
const Cell = ({ label, className, children }: { label: string; className?: string; children: ReactNode }) => (
  <div
    className={cn(
      "flex min-w-0 flex-col items-center border-border px-2 text-center",
      className,
      "lg:border-0 lg:p-0",
    )}
  >
    <p className="mb-1 text-xs uppercase tracking-wide text-muted-foreground xl:hidden">{label}</p>
    <div className="flex min-h-7 items-center">{children}</div>
  </div>
);

function accessLabel(
  access: AccessTerm,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
  day: (date: Date) => string,
) {
  switch (access.kind) {
    case "pending":
      return t("waitingForConfirmation");
    case "period": {
      const key = PERIOD_KEYS[access.interval];
      return key ? t(key) : t("accessDaysShort", { days: access.days });
    }
    case "until":
      return t("accessUntilDate", { date: day(access.end) });
    case "trial":
      return t("accessTrial");
    case "trialEnded":
      return t("notif_trial_ended_title");
    default:
      return t("accessForever");
  }
}

const PaymentCell = ({
  data,
  product,
  onPay,
}: {
  data: PurchaseRowData;
  product: CatalogProduct;
  onPay: () => void;
}) => {
  const { t } = useLanguage();
  const { payment } = data;

  if (payment.kind === "paid") {
    return <p className="whitespace-nowrap text-sm text-foreground">{t("paymentPaid")}</p>;
  }

  if (payment.kind === "waitingReceipt" || payment.kind === "waitingAccess" || payment.kind === "problem") {
    const label = payment.kind === "waitingReceipt" ? t("storefrontSendReceipt")
      : payment.kind === "waitingAccess" ? t("storefrontWait") : t("storefrontPaymentProblem");
    return (
      <button type="button" onClick={onPay} className="h-7 whitespace-nowrap rounded-full bg-[#FF6B00] px-3 text-[13px] font-medium text-white transition-transform hover:scale-[1.03]">
        {label}
      </button>
    );
  }

  if (payment.kind === "trial") {
    return (
      <StorefrontActions
        product={product}
        onBuy={onPay}
        buyLabel={t("buy")}
        noSeatsLabel={t("productNoSeats")}
        compact
      />
    );
  }

  if (payment.kind !== "renew") return null;

  // The next period can be paid at any time; the label says how close the end is.
  const key = { far: "paymentFar", soon: "paymentSoon", expired: "paymentOverdue" }[payment.urgency] as TranslationKey;
  return (
    <button type="button" onClick={onPay} className={URGENCY_BUTTON[payment.urgency]}>
      {t(key)}
    </button>
  );
};

/** Loads the buyer's review for one product and opens the review dialog. */
const ReviewCell = ({ productId, productTitle }: { productId: string; productTitle: string }) => {
  const { t } = useLanguage();
  const { data } = useProductReviews(productId);
  const [open, setOpen] = useState(false);

  if (!data?.canReview) {
    return <span className="text-sm text-muted-foreground">—</span>;
  }

  return (
    <>
      {data.myReview ? (
        <button
          type="button"
          aria-label={t("reviewsUpdate")}
          onClick={() => setOpen(true)}
          className="inline-flex h-7 items-center rounded-full px-1 transition-colors hover:bg-[#FF6B00]/10 focus-ring"
        >
          <Stars rating={data.myReview.rating} />
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={pillButton}>
          {t("reviewsLeave")}
        </button>
      )}
      <ReviewProductDialog productId={productId} productTitle={productTitle} open={open} onOpenChange={setOpen} />
    </>
  );
};

export default PurchasesList;

import { useMemo, useState } from "react";
import { MessageSquareText, Star } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { ratingDistribution, topReviews, useProductReviews } from "@/hooks/useProductReviews";
import AllReviewsDialog, { type RatingFilter } from "@/components/reviews/AllReviewsDialog";
import EmptyState from "@/components/ui/empty-state";
import ReviewItem, { Stars } from "@/components/reviews/ReviewItem";
import { cn } from "@/lib/utils";

const NO_REVIEWS = { reviews: [], avgRating: 0, reviewCount: 0 };

/** `preview`: the editor's preview of a draft, which never calls the server and shows the empty state. */
export default function ProductReviewsSection({ productId, preview = false }: { productId: string; preview?: boolean }) {
  const { t } = useLanguage();
  const query = useProductReviews(preview ? undefined : productId);
  const data = preview ? NO_REVIEWS : query.data;
  /** null = dialog closed; otherwise the filter the dialog opens with. */
  const [dialogFilter, setDialogFilter] = useState<RatingFilter | null>(null);
  // Every opening mounts a fresh dialog, so the chosen chip is lit from the first frame
  // instead of switching over from the one picked last time.
  const [dialogKey, setDialogKey] = useState(0);
  const openDialog = (filter: RatingFilter) => {
    setDialogKey((k) => k + 1);
    setDialogFilter(filter);
  };

  const reviews = data?.reviews;
  const distribution = useMemo(() => ratingDistribution(reviews ?? []), [reviews]);
  const top = useMemo(() => topReviews(reviews ?? [], 4), [reviews]);

  if (!data) return null;

  const { avgRating, reviewCount } = data;

  return (
    <div className="mt-8">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-foreground">{t("reviewsTitle")}</h2>
        {reviewCount > 0 && (
          <button
            type="button"
            onClick={() => openDialog("all")}
            className="rounded-md text-sm text-muted-foreground transition-colors hover:text-[#FF6B00] focus-ring"
          >
            {t("reviewsSeeAll")}
          </button>
        )}
      </div>

      {reviewCount === 0 ? (
        <EmptyState icon={MessageSquareText} title={t("reviewsEmpty")} />
      ) : (
        <>
          <div className="flex flex-col gap-6 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:p-6">
            <div className="flex flex-col items-center text-center sm:w-40 sm:shrink-0 sm:border-r sm:border-border sm:pr-6">
              <span className="text-4xl font-bold tabular-nums text-foreground">{avgRating.toFixed(1)}</span>
              <Stars rating={avgRating} className="mt-2" iconClassName="h-5 w-5" />
              <p className="mt-2 text-sm text-muted-foreground">
                {t("reviewsRatingsCount", { count: reviewCount })}
              </p>
            </div>

            <div className="flex-1 space-y-0">
              {[5, 4, 3, 2, 1].map((star) => {
                const count = distribution[star - 1];
                const pct = reviewCount > 0 ? (count / reviewCount) * 100 : 0;
                return (
                  <button
                    key={star}
                    type="button"
                    aria-label={`${star} ★: ${count}`}
                    onClick={() => openDialog(star as RatingFilter)}
                    className="group -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-1 text-left transition-colors hover:bg-muted focus-ring"
                  >
                    <span className="w-3 text-sm tabular-nums text-muted-foreground">{star}</span>
                    <Star className="h-3.5 w-3.5 shrink-0 fill-[#FFB020] text-[#FFB020]" />
                    {/* On hover the row turns the track's grey, so the track goes a shade darker to stay visible. */}
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted transition-colors group-hover:bg-[#DCDFE4]">
                      <div className="h-full rounded-full bg-[#FFB020]" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="w-20 whitespace-nowrap text-right text-sm tabular-nums text-muted-foreground">
                      {`${Math.round(pct)}% (${count})`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <h3 className="mb-4 mt-8 text-base font-semibold text-foreground">{t("reviewsTop")}</h3>
          {/* Four on a computer, the first two on a phone. */}
          <div className="grid gap-4 sm:grid-cols-2">
            {top.map((review, index) => (
              <div
                key={review.id}
                className={cn("rounded-2xl border border-border bg-card p-4", index >= 2 && "hidden md:block")}
              >
                <ReviewItem review={review} clamp />
              </div>
            ))}
          </div>

          <AllReviewsDialog
            key={dialogKey}
            open={dialogFilter !== null}
            onOpenChange={(open) => {
              if (!open) setDialogFilter(null);
            }}
            reviews={reviews ?? []}
            avgRating={avgRating}
            reviewCount={reviewCount}
            initialFilter={dialogFilter ?? "all"}
          />
        </>
      )}
    </div>
  );
}

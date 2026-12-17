import ReportProductDialog from "@/components/marketplace/ReportProductDialog";
import CatalogGrid from "@/components/marketplace/CatalogGrid";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useLanguage } from "@/contexts/LanguageContext";
import { sellerInitial } from "@/lib/productCover";
import type { SellerStorefront } from "@/lib/catalog";

export default function StorefrontContent({ seller, onPreview }: {
  seller: SellerStorefront;
  onPreview?: (id: string) => void;
}) {
  const { t } = useLanguage();
  return (
    <>
      <section className="flex items-start gap-5">
        <Avatar className="h-20 w-20">
          {seller.avatar_url && (
            <AvatarImage src={seller.avatar_url} alt={seller.display_name || seller.handle} />
          )}
          <AvatarFallback className="text-2xl">
            {sellerInitial(seller.display_name || seller.handle)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {seller.display_name || seller.handle}
          </h1>
          <p className="public-meta">
            {seller.type === "school" ? t("sellerRoleSchool") : t("sellerRoleCreator")}
          </p>
          {seller.bio && (
            <p className="public-body max-w-2xl whitespace-pre-wrap text-[#6B7280]">
              {seller.bio}
            </p>
          )}
        </div>
      </section>
      {!onPreview && <ReportProductDialog sellerHandle={seller.handle} productTitle={seller.display_name || seller.handle} className="mt-4" />}
      <section className="mt-10 w-full">
        <div className="mb-6">
          <h2 className="text-[26px] font-bold tracking-tight text-[#1F2328]">
            {t("allCatalogProducts")}
          </h2>
        </div>
        {seller.products.length === 0 ? (
          <p className="py-10 public-body text-[#6B7280]">{t("catalogEmpty")}</p>
        ) : (
          <CatalogGrid products={seller.products} onPreview={onPreview} />
        )}
      </section>
    </>
  );
}

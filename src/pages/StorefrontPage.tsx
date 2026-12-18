import StorefrontContent from "@/components/marketplace/StorefrontContent";
import { Loader2 } from "lucide-react";
import { useParams } from "react-router-dom";
import MarketplaceHeader from "@/components/marketplace/MarketplaceHeader";
import BackButton from "@/components/marketplace/BackButton";
import PublicContainer from "@/components/marketplace/PublicContainer";
import PublicFooter from "@/components/layout/PublicFooter";
import { useLanguage } from "@/contexts/LanguageContext";
import { useSellerStorefront } from "@/hooks/useSellerStorefront";

const StorefrontPage = () => {
  const { handle } = useParams();
  const { t } = useLanguage();
  const { data: seller, isLoading } = useSellerStorefront(handle);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <MarketplaceHeader below={<BackButton />} />
      <PublicContainer as="main" className="flex-1 pb-16 pt-8">
        {isLoading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        ) : !seller ? (
          <p className="py-16 public-body text-muted-foreground">{t("storefrontNotFound")}</p>
        ) : (
          <StorefrontContent seller={seller} />
        )}
      </PublicContainer>
      <PublicFooter />
    </div>
  );
};
export default StorefrontPage;

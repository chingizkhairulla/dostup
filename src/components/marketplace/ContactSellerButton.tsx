import { MessageCircle } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { loginPath, loginState } from "@/lib/loginModal";
import { marketplaceText } from "@/lib/marketplaceText";

export default function ContactSellerButton({ handle, productId, inMenu = false }: { handle: string; productId?: string; inMenu?: boolean }) {
  const { language } = useLanguage();
  const { status } = useSimpleAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const contact = () => {
    const next = `/contact/${encodeURIComponent(handle)}?request=${crypto.randomUUID()}${productId ? `&product=${encodeURIComponent(productId)}` : ""}`;
    if (status === "authenticated") navigate(next, { state: loginState(location) });
    else navigate(loginPath(next), { state: loginState(location) });
  };

  return (
    <Button type="button" size="sm" variant={inMenu ? "ghost" : "default"}
      className={inMenu ? "w-full justify-start gap-2" : "shrink-0 gap-2"} onClick={contact}>
      <MessageCircle className="h-4 w-4" aria-hidden />
      {marketplaceText(language).write}
    </Button>
  );
}

import { useEffect } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import AuthSplash from "@/components/auth/AuthSplash";
import { loginPath, loginState, readLoginBackground } from "@/lib/loginModal";
import { marketplaceText } from "@/lib/marketplaceText";
import { invokeApi } from "@/lib/sessionApi";

export default function ContactSellerPage() {
  const { handle } = useParams();
  const [params] = useSearchParams();
  const requestId = params.get("request");
  const productId = params.get("product") ?? "";
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { status, needsOnboarding, profileType, profiles, switchProfile, sessionToken } = useSimpleAuth();
  const { language } = useLanguage();

  useEffect(() => {
    if (status === "loading" || needsOnboarding || !handle || !requestId) return;
    const background = readLoginBackground(location.state);
    const storefront = `/s/${encodeURIComponent(handle)}`;
    if (status !== "authenticated") {
      navigate(loginPath(location.pathname + location.search), {
        replace: true,
        state: loginState(background ?? { ...location, pathname: storefront, search: "" }),
      });
      return;
    }
    if (!sessionToken) return;

    let active = true;
    const openChat = async () => {
      let token = sessionToken;
      if (profileType !== "buyer") {
        const buyer = profiles.find((profile) => profile.type === "buyer");
        const result = await switchProfile(buyer ? { profileId: buyer.id } : { createType: "buyer" });
        if ("error" in result) throw new Error(String(result.error));
        token = localStorage.getItem("creator_token") || token;
      }
      if (!active) return;
      const { peerId } = await invokeApi<{ peerId: string }>("direct-messages", {
        action: "contact_seller", handle, requestId, productId, sessionToken: token,
      });
      if (!active) return;
      void queryClient.invalidateQueries({ queryKey: ["direct-contacts"] });
      void queryClient.invalidateQueries({ queryKey: ["direct-thread"] });
      navigate(`/dashboard/announcements?chat=${encodeURIComponent(peerId)}&hello=1`, { replace: true });
    };
    openChat().catch((error: unknown) => {
      if (!active) return;
      const own = error instanceof Error && error.message === "own_storefront";
      toast.error(own ? marketplaceText(language).ownStorefront : marketplaceText(language).contactError);
      navigate(background ?? storefront, { replace: true });
    });
    return () => { active = false; };
  }, [handle, requestId, productId, status, needsOnboarding, profileType, profiles, switchProfile, sessionToken, location, navigate, queryClient, language]);

  return <AuthSplash />;
}

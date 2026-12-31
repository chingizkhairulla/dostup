import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import CreatorProductsTab from "@/components/creator/CreatorProductsTab";
import CreatorUsersTab from "@/components/creator/CreatorUsersTab";
import CreatorScheduleTab from "@/components/creator/CreatorScheduleTab";
import CreatorNotificationsTab from "@/components/creator/CreatorNotificationsTab";
import CreatorAccountTab from "@/components/creator/CreatorAccountTab";
import CreatorMessagesTab from "@/components/creator/CreatorMessagesTab";
import CreatorMobileNav from "@/components/layout/CreatorMobileNav";
import PushPermissionCard from "@/components/notifications/PushPermissionCard";
import NotificationsDialog from "@/components/dashboard/NotificationsDialog";
import CreatorMaterialsTab from "@/components/creator/CreatorMaterialsTab";
import { useCreatorPendingPurchases } from "@/components/creator/CreatorPendingPayments";
import { useCreatorUnifiedNotifications } from "@/hooks/useUnifiedNotifications";
import { defaultCompareDate, isNotificationNew, type UnifiedNotification } from "@/lib/notifications";
import { useLanguage } from "@/contexts/LanguageContext";
import AppHeader from "@/components/layout/AppHeader";
import AppShell from "@/components/layout/BuyerAppShell";
import {
  HeaderAccountControl,
  HeaderNotificationsButton,
  HeaderSupportButton,
} from "@/components/layout/HeaderControls";
import DisplayNameSetupDialog from "@/components/account/DisplayNameSetupDialog";
import { creatorTabFromPath, SELLER_NAV_ITEMS } from "@/lib/navigation";

import { useCreatorProducts } from "@/hooks/useProducts";
import { useRealtimeBookingNotifications } from "@/hooks/useRealtimeBookings";
import { useNewBuyerAlerts } from "@/hooks/useNewBuyerAlerts";
import { useFCMRegistration } from "@/hooks/useFCMRegistration";
import { useIsMobile } from "@/hooks/use-mobile";
import { supabase } from "@/integrations/supabase/client";
import { setAppBadge, clearAppBadge } from "@/lib/appBadge";
import { useAppResume } from "@/hooks/useAppResume";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { readAuthEmail } from "@/lib/creatorAuth";
import { needsDisplayNamePrompt } from "@/lib/displayName";
import { cn } from "@/lib/utils";
import TrialLessonCheckDialog from "@/components/creator/TrialLessonCheckDialog";

const CreatorDashboard = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = creatorTabFromPath("/creator", `?${searchParams.toString()}`);
  const activeTab = urlTab;
  // Notifications open over the current tab and close back onto it, like account settings.
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [creatorName, setCreatorName] = useState<string | null>(null);
  const [profileId, setProfileId] = useState<string | null>(() => localStorage.getItem("profile_id"));
  const [needsDisplayName, setNeedsDisplayName] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [lastViewedAt, setLastViewedAt] = useState<Date | null>(null);
  const [seenSnapshot, setSeenSnapshot] = useState<Date | null>(null);
  const { t } = useLanguage();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  useAppResume();
  
  // Per-user localStorage key for last viewed notifications
  const lastViewedKey = creatorName ? `creator_notifications_last_viewed_${creatorName}` : null;

  // Load last viewed timestamp from localStorage
  useEffect(() => {
    if (!lastViewedKey) return;
    const stored = localStorage.getItem(lastViewedKey);
    if (stored) {
      setLastViewedAt(new Date(stored));
    }
  }, [lastViewedKey]);

  const handleTabChange = useCallback((value: string) => {
    setSearchParams({ tab: value });
  }, [setSearchParams]);

  // Opening the notifications overlay snapshots the previous view time so items
  // counted on the badge stay highlighted while the user reads them, then turn gray next time.
  const openNotifications = useCallback(() => {
    const stored = lastViewedKey ? localStorage.getItem(lastViewedKey) : null;
    const prev = stored ? new Date(stored) : lastViewedAt;
    setSeenSnapshot(defaultCompareDate(prev));
    setNotificationsOpen(true);
    if (!lastViewedKey) return;
    const now = new Date();
    localStorage.setItem(lastViewedKey, now.toISOString());
    setLastViewedAt(now);
    clearAppBadge();
  }, [lastViewedAt, lastViewedKey]);

  const handleSelectNotification = useCallback((item: UnifiedNotification) => {
    setNotificationsOpen(false);
    navigate(item.url || "/creator?tab=schedule");
  }, [navigate]);

  // A push or an old link may still point at ?tab=notifications — show it as the overlay.
  const rawTab = searchParams.get("tab");
  useEffect(() => {
    if (rawTab !== "notifications") return;
    openNotifications();
    setSearchParams({ tab: "products" }, { replace: true });
  }, [rawTab, openNotifications, setSearchParams]);
  
  // Получаем продукты и единый список уведомлений (бейдж и окно используют один и тот же массив).
  const { data: products } = useCreatorProducts();
  const productIds = useMemo(() => products?.map(p => p.id) || [], [products]);
  const { data: pendingPurchases = [], isFetched: pendingFetched } = useCreatorPendingPurchases(creatorName);
  const { notifications: unifiedNotifications, isLoading: notificationsLoading } = useCreatorUnifiedNotifications(creatorName, productIds);

  const badgeCompareDate = useMemo(() => defaultCompareDate(lastViewedAt), [lastViewedAt]);
  const newNotificationsCount = useMemo(
    () => unifiedNotifications.filter((item) => isNotificationNew(item.createdAt, badgeCompareDate)).length,
    [unifiedNotifications, badgeCompareDate],
  );

  // Set initial app badge based on notification count
  useEffect(() => {
    if (!notificationsOpen) {
      // Set badge to current unread count
      setAppBadge(newNotificationsCount);
    }
  }, [newNotificationsCount, notificationsOpen]);

  // Enable real-time notifications for new bookings and purchases (with badge count)
  useRealtimeBookingNotifications(productIds, productIds.length > 0, newNotificationsCount);
  useNewBuyerAlerts(pendingPurchases, pendingFetched);

  const { profileType: activeProfileType } = useSimpleAuth();

  // Register FCM token for push notifications
  useFCMRegistration({
    userId: creatorName || undefined,
    userRole: "creator",
    enabled: !!creatorName
  });

  useEffect(() => {
    const validateSession = async () => {
      const name = localStorage.getItem("creator_name");
      const token = localStorage.getItem("creator_token");
      const profileType = localStorage.getItem("profile_type");
      if (profileType === "buyer") {
        navigate("/dashboard");
        return;
      }
      if (profileType === "school") {
        navigate("/school");
        return;
      }

      if (!name || !token) {
        navigate("/");
        return;
      }

      try {
        const { data, error } = await supabase.functions.invoke('validate-creator-session', {
          body: { token, creatorName: name }
        });

        if (error) {
          // Network/transport error — keep session, continue with cached name
          console.warn('Session validation network error, using cached session:', error);
          setCreatorName(name);
          setIsLoading(false);
          return;
        }

        if (!data?.valid) {
          console.log('Invalid creator session, redirecting to login');
          localStorage.removeItem("creator_token");
          localStorage.removeItem("creator_name");
          navigate("/");
          return;
        }

        setCreatorName(name);
        if (typeof data.profileId === "string" && data.profileId) {
          setProfileId(data.profileId);
          localStorage.setItem("profile_id", data.profileId);
        }
        const displayName =
          typeof data.displayName === "string" ? data.displayName.trim() : localStorage.getItem("profile_display_name") || "";
        if (displayName) localStorage.setItem("profile_display_name", displayName);
        const email = typeof data.email === "string" ? data.email : readAuthEmail();
        setNeedsDisplayName(needsDisplayNamePrompt(displayName, email));
        setIsLoading(false);
      } catch (err) {
        console.error('Session validation error:', err);
        // Network error — don't remove session, use cached name
        setCreatorName(name);
        setIsLoading(false);
      }
    };

    validateSession();
  }, [navigate, activeProfileType]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!creatorName) return null;

  const isMessages = activeTab === "announcements";

  if (needsDisplayName) {
    return (
      <div className="min-h-screen bg-background">
        <DisplayNameSetupDialog
          open
          onSaved={() => setNeedsDisplayName(false)}
        />
      </div>
    );
  }

  return (
    <AppShell sellerTab={urlTab}>
    <div
      className={cn(
        "bg-background",
        isMessages ? "flex h-[100dvh] flex-col overflow-hidden" : "min-h-screen",
        isMobile && (isMessages ? (mobileChatOpen ? "pb-0" : "pb-[calc(4rem+env(safe-area-inset-bottom))]") : "pb-[calc(4rem+env(safe-area-inset-bottom))]"),
      )}
    >
      {/* "Пробный урок прошёл?" pops up wherever the seller is once a trial lesson is over. */}
      <TrialLessonCheckDialog />
      <AppHeader>
        <HeaderSupportButton />
        <HeaderNotificationsButton
          active={notificationsOpen}
          count={newNotificationsCount}
          onClick={openNotifications}
        />
        <HeaderAccountControl mobileNav />
      </AppHeader>

      {/* The messenger runs edge to edge and owns its own scrolling. */}
      <main
        className={
          isMessages ? "min-h-0 flex-1" : isMobile ? "px-4 pt-0 pb-6" : "mx-auto w-full max-w-5xl px-6 pt-0 pb-6"
        }
      >
          {activeTab === "products" && (
            <div className="animate-fade-in">
              <CreatorProductsTab creatorName={creatorName} onOpenUsers={() => handleTabChange("users")} />
            </div>
          )}
          {isMessages && (
            <div className="h-full animate-fade-in">
              <CreatorMessagesTab onMobileChatOpenChange={setMobileChatOpen} />
            </div>
          )}
          {activeTab === "materials" && (
            <div className="animate-fade-in">
              <CreatorMaterialsTab creatorName={creatorName} onGoToProducts={() => handleTabChange("products")} />
            </div>
          )}
          {activeTab === "schedule" && (
            <div className="animate-fade-in">
              <CreatorScheduleTab creatorName={creatorName} onGoToProducts={() => handleTabChange("products")} />
            </div>
          )}
          {activeTab === "users" && (
            <div className="animate-fade-in">
              <CreatorUsersTab creatorName={creatorName} />
            </div>
          )}
          {activeTab === "account" && (
            <div className="animate-fade-in">
              <CreatorAccountTab creatorName={creatorName} />
            </div>
          )}
        </main>

      <NotificationsDialog
        open={notificationsOpen}
        onOpenChange={setNotificationsOpen}
        mobileNav
      >
        <PushPermissionCard userId={creatorName || undefined} role="creator" />
        <CreatorNotificationsTab
          notifications={unifiedNotifications}
          isLoading={notificationsLoading}
          compareDate={seenSnapshot ?? badgeCompareDate}
          onSelect={handleSelectNotification}
        />
      </NotificationsDialog>

      {/* Bottom Navigation - Mobile Only (stays mounted above Notifications & Settings to prevent blinking) */}
      {isMobile && !(isMessages && mobileChatOpen) && (
        <CreatorMobileNav
          activeTab={notificationsOpen ? "notifications" : activeTab}
          onTabChange={(tab) => {
            setNotificationsOpen(false);
            window.dispatchEvent(new Event("close-account-settings"));
            handleTabChange(tab);
          }}
        />
      )}
    </div>
    </AppShell>
  );
};

export default CreatorDashboard;

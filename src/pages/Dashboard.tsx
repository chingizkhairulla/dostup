import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import AuthSplash from "@/components/auth/AuthSplash";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { studentCreds, invokeApi } from "@/lib/sessionApi";
import AppHeader from "@/components/layout/AppHeader";
import BuyerAppShell from "@/components/layout/BuyerAppShell";
import BuyerMobileNav from "@/components/layout/BuyerMobileNav";
import { HeaderAccountControl, HeaderNotificationsButton, HeaderSupportButton } from "@/components/layout/HeaderControls";
import NotificationsTab from "@/components/dashboard/NotificationsTab";
import PushPermissionCard from "@/components/notifications/PushPermissionCard";
import NotificationsDialog from "@/components/dashboard/NotificationsDialog";
import HomeTab from "@/components/dashboard/HomeTab";
import MessagesTab from "@/components/dashboard/MessagesTab";
import AccountTab from "@/components/dashboard/AccountTab";
import MaterialsTab from "@/components/dashboard/MaterialsTab";
import ScheduleTab from "@/components/dashboard/ScheduleTab";
import MaterialsProtectionNotice from "@/components/materials/MaterialsProtectionNotice";
import { useAccessibleProducts } from "@/hooks/useAccessibleProducts";
import { useRealtimeStudentNotifications } from "@/hooks/useRealtimeStudentNotifications";
import { useBuyerUnifiedNotifications } from "@/hooks/useUnifiedNotifications";
import { defaultCompareDate, isNotificationNew, type UnifiedNotification } from "@/lib/notifications";
import { useFCMRegistration } from "@/hooks/useFCMRegistration";
import { setAppBadge, clearAppBadge } from "@/lib/appBadge";
import { useAppResume } from "@/hooks/useAppResume";
import { useQuery } from "@tanstack/react-query";
import { buyerSectionFromPath } from "@/lib/navigation";
import { cn } from "@/lib/utils";

const Dashboard = () => {
  const [lastViewedAt, setLastViewedAt] = useState<Date | null>(null);
  const [seenSnapshot, setSeenSnapshot] = useState<Date | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const { user, status, profileType, isLoggingOut } = useSimpleAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isAccountView = location.pathname === "/dashboard/account";
  const routeSection = buyerSectionFromPath(location.pathname) ?? "home";
  // Notifications are an overlay, not a destination: the section underneath stays put.
  const lastSectionPath = useRef("/dashboard");
  const buyerSection =
    routeSection === "notifications"
      ? buyerSectionFromPath(lastSectionPath.current) ?? "home"
      : routeSection;
  useAppResume();

  const lastViewedKey = user?.id ? `student_notifications_last_viewed_${user.id}` : null;

  useEffect(() => {
    if (!lastViewedKey) return;
    const saved = localStorage.getItem(lastViewedKey);
    if (saved) setLastViewedAt(new Date(saved));
  }, [lastViewedKey]);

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
    navigate(item.url || "/dashboard");
  }, [navigate]);

  useEffect(() => {
    if (routeSection === "notifications") {
      openNotifications();
      navigate(lastSectionPath.current, { replace: true });
    } else if (!isAccountView) {
      lastSectionPath.current = location.pathname;
    }
  }, [routeSection, isAccountView, location.pathname, navigate, openNotifications]);

  const { data: purchasedProductIds = [] } = useQuery({
    queryKey: ["student-purchased-product-ids", user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const data = await invokeApi<{ purchases: { product_id: string }[] }>("checkout", {
        action: "list_my_purchases",
        ...studentCreds(),
        status: "completed",
      });
      return [...new Set((data.purchases ?? []).map((p) => p.product_id))];
    },
    enabled: !!user?.id,
  });

  const { notifications: unifiedNotifications, isLoading: notificationsLoading } = useBuyerUnifiedNotifications(user?.id, purchasedProductIds);

  const badgeCompareDate = useMemo(() => defaultCompareDate(lastViewedAt), [lastViewedAt]);
  const newNotificationsCount = useMemo(
    () => unifiedNotifications.filter((item) => isNotificationNew(item.createdAt, badgeCompareDate)).length,
    [unifiedNotifications, badgeCompareDate],
  );

  useRealtimeStudentNotifications(user?.id, !!user, newNotificationsCount, purchasedProductIds);

  useFCMRegistration({
    userId: user?.id,
    userRole: "student",
    enabled: !!user?.id,
  });

  useEffect(() => {
    if (!notificationsOpen) {
      setAppBadge(newNotificationsCount);
    }
  }, [newNotificationsCount, notificationsOpen]);

  useEffect(() => {
    if (status === "loading") return;
    if (profileType === "creator") {
      navigate("/creator");
      return;
    }
    if (profileType === "school") {
      navigate("/school");
      return;
    }
    if (!user) {
      navigate(isLoggingOut() ? "/" : "/login?next=/dashboard", { replace: true });
    }
  }, [isLoggingOut, user, status, profileType, navigate]);

  if (status === "loading") {
    return <AuthSplash />;
  }

  if (!user) return null;

  const isMessages = !isAccountView && buyerSection === "announcements";
  // A section tapped inside a full-screen overlay navigates and drops the overlay.
  const closeOverlays = () => setNotificationsOpen(false);

  return (
    <BuyerAppShell
      activeSection={isAccountView ? undefined : buyerSection}
      mobileNav={
        isMessages && mobileChatOpen ? undefined : (
          <BuyerMobileNav
            activeTab={isAccountView ? "account" : notificationsOpen ? "notifications" : buyerSection}
            onNavigate={closeOverlays}
          />
        )
      }
    >
      <div
        className={cn(
          isMessages
            ? cn(
                "flex h-[100dvh] flex-col overflow-hidden md:pb-0",
                mobileChatOpen ? "pb-0" : "pb-[calc(4rem+env(safe-area-inset-bottom))]",
              )
            : "min-h-screen pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-6",
        )}
      >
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
        <main className={isMessages ? "min-h-0 flex-1" : "mx-auto w-full max-w-5xl px-4 pt-0 pb-6 md:px-6"}>
          {isAccountView ? (
            <div className="mx-auto max-w-5xl">
              <AccountTab />
            </div>
          ) : isMessages ? (
            <MessagesTab onBrowseCourses={() => navigate("/")} onMobileChatOpenChange={setMobileChatOpen} />
          ) : buyerSection === "schedule" ? (
            <ScheduleTab />
          ) : buyerSection === "materials" ? (
            <MaterialsTab />
          ) : (
            <HomeTab />
          )}
        </main>
      </div>

      <NotificationsDialog
        open={notificationsOpen}
        onOpenChange={setNotificationsOpen}
        mobileNav
      >
        <PushPermissionCard userId={user.id || undefined} role="student" />
        <NotificationsTab
          notifications={unifiedNotifications}
          isLoading={notificationsLoading}
          compareDate={seenSnapshot ?? badgeCompareDate}
          onSelect={handleSelectNotification}
        />
      </NotificationsDialog>

      {/* Shown once for each product the buyer gets access to, when they open «Материалы». */}
      {!isAccountView && buyerSection === "materials" && (
        <MaterialsProtectionNotice buyerId={user.id} />
      )}
    </BuyerAppShell>
  );
};

export default Dashboard;

import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Calendar, FileText, Loader2 } from "lucide-react";
import SupportChat from "@/components/SupportChat";
import { useSupportUnread } from "@/hooks/useSupportUnread";
import { useLanguage } from "@/contexts/LanguageContext";
import AppHeader from "@/components/layout/AppHeader";
import {
  HeaderChatsButton,
  HeaderNotificationsButton,
  TeacherHeaderAccount,
} from "@/components/layout/HeaderControls";

import { useIsMobile } from "@/hooks/use-mobile";
import { useAppResume } from "@/hooks/useAppResume";
import TeacherScheduleTab from "@/components/teacher/TeacherScheduleTab";
import TeacherMaterialsTab from "@/components/teacher/TeacherMaterialsTab";
import TeacherNotificationsTab from "@/components/teacher/TeacherNotificationsTab";
import TeacherAccountTab from "@/components/teacher/TeacherAccountTab";
import { useQuery } from "@tanstack/react-query";
import { sessionCreds, studentCreds, invokeApi } from "@/lib/sessionApi";
import { useFCMRegistration } from "@/hooks/useFCMRegistration";
import { useRealtimeTeacherNotifications } from "@/hooks/useRealtimeTeacherNotifications";
import { useTeacherUnifiedNotifications } from "@/hooks/useUnifiedNotifications";
import { defaultCompareDate, isNotificationNew, type UnifiedNotification } from "@/lib/notifications";
import { setAppBadge, clearAppBadge } from "@/lib/appBadge";
import { unregisterPushToken } from "@/lib/firebase";

const TeacherDashboard = () => {
  const [activeTab, setActiveTab] = useState("schedule");
  const [teacherName, setTeacherName] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [lastViewedAt, setLastViewedAt] = useState<Date | null>(null);
  const [seenSnapshot, setSeenSnapshot] = useState<Date | null>(null);
  const { t } = useLanguage();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  useAppResume();

  // Load teacher data from localStorage
  useEffect(() => {
    const teacherDataStr = localStorage.getItem("teacher_data");
    if (!teacherDataStr) {
      navigate("/");
    } else {
      try {
        const teacherData = JSON.parse(teacherDataStr);
        setTeacherName(teacherData.name);
      } catch {
        navigate("/");
      }
      setIsLoading(false);
    }
  }, [navigate]);

  // Per-user localStorage key for last viewed notifications
  const lastViewedKey = teacherName ? `teacher_notifications_last_viewed_${teacherName}` : null;

  // Load last viewed timestamp
  useEffect(() => {
    if (!lastViewedKey) return;
    const stored = localStorage.getItem(lastViewedKey);
    if (stored) {
      setLastViewedAt(new Date(stored));
    }
  }, [lastViewedKey]);

  // Get products where this teacher has access
  const { data: teacherProducts = [], isLoading: productsLoading } = useQuery({
    queryKey: ["teacher-products", teacherName],
    queryFn: async () => {
      const data = await invokeApi<{ products: { id: string }[] }>("manage-products", {
        action: "list",
        ...sessionCreds(),
      });
      return data.products ?? [];
    },
    enabled: !!teacherName,
  });
  const productIds = useMemo(() => teacherProducts.map(p => p.id), [teacherProducts]);

  // Get teacher user record
  const { data: teacherUser } = useQuery({
    queryKey: ["teacher-user", teacherName],
    queryFn: async () => {
      const data = await invokeApi<{ userId: string | null; name?: string; role?: string }>("manage-schedules", {
        action: "me",
        ...studentCreds(),
      });
      return data.userId ? { id: data.userId } : null;
    },
    enabled: !!teacherName,
  });
  const supportUnread = useSupportUnread("teacher", teacherUser?.id || teacherName || "");

  // Get teacher's schedule IDs for notifications
  const { data: teacherSchedules = [] } = useQuery({
    queryKey: ["teacher-schedules", teacherName],
    queryFn: async () => {
      if (!productIds.length) return [];
      const data = await invokeApi<{ schedules: { id: string; product_id: string; title: string; product?: { title: string } | null }[] }>("manage-schedules", {
        action: "list_schedules",
        ...studentCreds(),
        productIds,
      });
      return data.schedules ?? [];
    },
    enabled: !!teacherName && productIds.length > 0,
  });

  const scheduleIds = useMemo(() => teacherSchedules.map(s => s.id), [teacherSchedules]);

  // Register FCM for teacher push notifications
  useFCMRegistration({
    userId: teacherUser?.id,
    userRole: "teacher",
    enabled: !!teacherUser?.id,
  });

  const { notifications: unifiedNotifications, isLoading: notificationsLoading } = useTeacherUnifiedNotifications(
    teacherName,
    productIds,
    scheduleIds,
    teacherSchedules,
  );

  const badgeCompareDate = useMemo(() => defaultCompareDate(lastViewedAt), [lastViewedAt]);
  const newNotificationsCount = useMemo(
    () => unifiedNotifications.filter((item) => isNotificationNew(item.createdAt, badgeCompareDate)).length,
    [unifiedNotifications, badgeCompareDate],
  );

  // Real-time notifications for teacher bookings/cancellations (with badge count)
  useRealtimeTeacherNotifications(
    teacherName,
    scheduleIds,
    scheduleIds.length > 0,
    newNotificationsCount
  );
  
  // Set initial app badge based on notification count
  useEffect(() => {
    if (activeTab !== "notifications") {
      setAppBadge(newNotificationsCount);
    }
  }, [newNotificationsCount, activeTab]);

  // Handle tab change - snapshot previous view time when opening notifications
  const handleTabChange = useCallback((value: string) => {
    if (lastViewedKey && value === "notifications") {
      const stored = localStorage.getItem(lastViewedKey);
      const prev = stored ? new Date(stored) : lastViewedAt;
      setSeenSnapshot(defaultCompareDate(prev));
      const now = new Date();
      localStorage.setItem(lastViewedKey, now.toISOString());
      setLastViewedAt(now);
      clearAppBadge();
    } else if (lastViewedKey && activeTab === "notifications" && value !== "notifications") {
      const now = new Date();
      localStorage.setItem(lastViewedKey, now.toISOString());
      setLastViewedAt(now);
      clearAppBadge();
    }
    setActiveTab(value);
  }, [activeTab, lastViewedAt, lastViewedKey]);

  const handleSelectNotification = useCallback((item: UnifiedNotification) => {
    if (item.url.includes("support")) {
      handleTabChange("support");
      return;
    }
    handleTabChange("schedule");
  }, [handleTabChange]);

  const handleTeacherSignOut = useCallback(async () => {
    if (teacherUser?.id) {
      await unregisterPushToken(teacherUser.id).catch(console.error);
    }
    localStorage.removeItem("teacher_data");
    localStorage.removeItem("teacher_notifications_last_viewed");
    localStorage.removeItem("simple_session_token");
    localStorage.removeItem("simple_user_id");
    navigate("/");
  }, [navigate, teacherUser?.id]);

  if (isLoading || productsLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!teacherName) return null;

  return (
    <div className={`min-h-screen bg-background ${isMobile ? "pb-[calc(4rem+env(safe-area-inset-bottom))]" : ""}`}>
      {/* Header */}
      <AppHeader>
        <HeaderChatsButton
          active={activeTab === "support"}
          unread={supportUnread}
          onClick={() => handleTabChange("support")}
        />
        <HeaderNotificationsButton
          active={activeTab === "notifications"}
          count={newNotificationsCount}
          onClick={() => handleTabChange("notifications")}
        />
        <TeacherHeaderAccount
          displayName={teacherName}
          onAccount={() => handleTabChange("account")}
          onSignOut={() => void handleTeacherSignOut()}
        />
      </AppHeader>

      {/* Content */}
      <main className="max-w-4xl mx-auto px-4 pt-0 pb-6">
        <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
          {/* Desktop Top Tabs */}
          {!isMobile && (
            <TabsList className="mb-4 mt-4 grid h-12 w-full grid-cols-2">
              <TabsTrigger value="schedule" className="gap-2">
                <Calendar className="w-4 h-4" />
                {t("schedule")}
              </TabsTrigger>
              <TabsTrigger value="materials" className="gap-2">
                <FileText className="w-4 h-4" />
                {t("materials")}
              </TabsTrigger>
            </TabsList>
          )}

          <TabsContent value="schedule" className="mt-0 animate-fade-in">
            <TeacherScheduleTab teacherName={teacherName} productIds={productIds} />
          </TabsContent>
          <TabsContent value="materials" className="mt-0 animate-fade-in">
            <TeacherMaterialsTab productIds={productIds} teacherName={teacherName} />
          </TabsContent>
          <TabsContent value="notifications" className="mt-0 animate-fade-in">
            <TeacherNotificationsTab
              notifications={unifiedNotifications}
              isLoading={notificationsLoading}
              compareDate={seenSnapshot ?? badgeCompareDate}
              onSelect={handleSelectNotification}
            />
          </TabsContent>
          <TabsContent value="account" className="mt-0 animate-fade-in">
            <TeacherAccountTab teacherName={teacherName} teacherId={teacherUser?.id} />
          </TabsContent>
          <TabsContent value="support" className="mt-0 animate-fade-in">
            <SupportChat userType="teacher" userRef={teacherUser?.id || teacherName} displayName={teacherName} />
          </TabsContent>
        </Tabs>
      </main>

      {/* Bottom Navigation - Mobile Only */}
      {isMobile && (
        <nav className="fixed bottom-0 left-0 right-0 border-t border-border bg-background/80 backdrop-blur-lg safe-area-inset">
          <div className="mx-auto max-w-2xl">
            <Tabs value={activeTab} onValueChange={handleTabChange}>
              <TabsList className="grid h-16 w-full grid-cols-2 gap-1 rounded-none bg-transparent">
                <TabsTrigger
                  value="schedule"
                  className="h-full flex-col gap-1 rounded-none data-[state=active]:bg-transparent data-[state=active]:text-primary"
                >
                  <Calendar className="h-5 w-5" />
                  <span className="text-xs">{t("schedule")}</span>
                </TabsTrigger>
                <TabsTrigger
                  value="materials"
                  className="h-full flex-col gap-1 rounded-none data-[state=active]:bg-transparent data-[state=active]:text-primary"
                >
                  <FileText className="h-5 w-5" />
                  <span className="text-xs">{t("materials")}</span>
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </nav>
      )}
    </div>
  );
};

export default TeacherDashboard;

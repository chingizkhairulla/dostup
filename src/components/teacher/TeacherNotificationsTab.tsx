import { Loader2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import SectionHeader from "@/components/layout/SectionHeader";
import NotificationCard from "@/components/notifications/NotificationCard";
import { isNotificationNew, type UnifiedNotification } from "@/lib/notifications";

interface TeacherNotificationsTabProps {
  notifications: UnifiedNotification[];
  isLoading?: boolean;
  compareDate: Date;
  onSelect: (item: UnifiedNotification) => void;
}

const TeacherNotificationsTab = ({
  notifications,
  isLoading = false,
  compareDate,
  onSelect,
}: TeacherNotificationsTabProps) => {
  const { t } = useLanguage();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SectionHeader title={t("notifications")} />

      {notifications.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-sm text-muted-foreground">{t("noNotifications")}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((item) => (
            <NotificationCard
              key={item.id}
              item={item}
              isNew={isNotificationNew(item.createdAt, compareDate)}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default TeacherNotificationsTab;

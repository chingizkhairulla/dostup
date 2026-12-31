import { Loader2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import NotificationCard from "@/components/notifications/NotificationCard";
import { isNotificationNew, type UnifiedNotification } from "@/lib/notifications";

interface CreatorNotificationsTabProps {
  notifications: UnifiedNotification[];
  isLoading?: boolean;
  compareDate: Date;
  onSelect: (item: UnifiedNotification) => void;
}

const CreatorNotificationsTab = ({
  notifications,
  isLoading = false,
  compareDate,
  onSelect,
}: CreatorNotificationsTabProps) => {
  const { t } = useLanguage();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (notifications.length === 0) {
    return (
      <div className="py-12 text-center">
        <p className="text-sm text-muted-foreground">{t("noNotifications")}</p>
      </div>
    );
  }

  return (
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
  );
};

export default CreatorNotificationsTab;

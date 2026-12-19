import { useQuery } from "@tanstack/react-query";
import { invokeApi, studentCreds } from "@/lib/sessionApi";

type PriceNotification = {
  id: string;
  product_id: string;
  product_title: string;
  price: number;
  created_at: string;
};

export function usePriceNotifications(buyerId?: string) {
  return useQuery({
    queryKey: ["subscription-price-notifications", buyerId],
    enabled: !!buyerId,
    queryFn: async () => {
      const { notifications } = await invokeApi<{ notifications: PriceNotification[] }>("checkout", {
        action: "list_price_notifications",
        ...studentCreds(),
      });
      return notifications ?? [];
    },
    refetchInterval: 60_000,
  });
}

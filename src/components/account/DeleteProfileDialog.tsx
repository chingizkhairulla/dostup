import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useLanguage } from "@/contexts/LanguageContext";
import { localizeServerMessage } from "@/lib/serverMessages";
import { creatorCreds, invokeApi } from "@/lib/sessionApi";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  profileId: string | null;
  deleting: boolean;
  onClose: () => void;
  onConfirmDelete: () => Promise<boolean>;
}

type DeleteProfileStatus = { activeBuyers: number; salesClosed: boolean };

function isLegacyProfileActionError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return msg.includes("invalid_handle") || msg.includes("unknown_action");
}

async function fetchStatusViaProducts(): Promise<DeleteProfileStatus> {
  const res = await invokeApi<{ products?: Array<{ id: string }> }>("manage-products", {
    action: "list",
    ...creatorCreds(),
  });
  const products = res.products ?? [];
  if (!products.length) return { activeBuyers: 0, salesClosed: false };
  const statuses = await Promise.all(
    products.map((product) =>
      invokeApi<DeleteProfileStatus>("manage-products", {
        action: "delete_status",
        ...creatorCreds(),
        id: product.id,
      }),
    ),
  );
  return {
    activeBuyers: statuses.reduce((sum, item) => sum + item.activeBuyers, 0),
    salesClosed: statuses.every((item) => item.salesClosed),
  };
}

async function setSalesClosedViaProducts(closed: boolean): Promise<void> {
  const res = await invokeApi<{ products?: Array<{ id: string }> }>("manage-products", {
    action: "list",
    ...creatorCreds(),
  });
  const products = res.products ?? [];
  await Promise.all(
    products.map((product) =>
      invokeApi("manage-products", {
        action: "set_sales_closed",
        ...creatorCreds(),
        id: product.id,
        closed,
      }),
    ),
  );
}

const DeleteProfileDialog = ({
  open,
  profileId,
  deleting,
  onClose,
  onConfirmDelete,
}: Props) => {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [salesClosed, setSalesClosed] = useState(false);
  const [savingSales, setSavingSales] = useState(false);

  const status = useQuery({
    queryKey: ["profile-delete-status", profileId],
    queryFn: async () => {
      try {
        return await invokeApi<DeleteProfileStatus>("manage-profile", {
          action: "delete_profile_status",
          token: localStorage.getItem("creator_token") || "",
          profileId,
        });
      } catch (err) {
        if (isLegacyProfileActionError(err)) {
          return fetchStatusViaProducts();
        }
        throw err;
      }
    },
    enabled: open && Boolean(profileId),
    staleTime: 0,
    gcTime: 0,
    refetchInterval: (query) => {
      const current = query.state.data;
      return current?.salesClosed && current.activeBuyers > 0 ? 8000 : false;
    },
  });

  useEffect(() => {
    if (status.data) setSalesClosed(status.data.salesClosed);
  }, [status.data]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  const canDelete = status.data?.activeBuyers === 0;

  const toggleSales = async (closed: boolean) => {
    if (!profileId) return;
    setSalesClosed(closed);
    setSavingSales(true);
    try {
      try {
        await invokeApi("manage-profile", {
          action: "set_profile_sales_closed",
          token: localStorage.getItem("creator_token") || "",
          profileId,
          closed,
        });
      } catch (err) {
        if (isLegacyProfileActionError(err)) {
          await setSalesClosedViaProducts(closed);
        } else {
          throw err;
        }
      }
      void queryClient.invalidateQueries({ queryKey: ["profile-delete-status", profileId] });
      queryClient.invalidateQueries({ queryKey: ["creator-products"] });
      queryClient.invalidateQueries({ queryKey: ["product"] });
      queryClient.invalidateQueries({ queryKey: ["catalog"] });
    } catch (e) {
      setSalesClosed(!closed);
      toast.error(e instanceof Error ? localizeServerMessage(e.message, t) : t("saveFailed"));
    } finally {
      setSavingSales(false);
    }
  };

  const handleDelete = async () => {
    const deleted = await onConfirmDelete();
    if (!deleted) {
      void status.refetch();
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !deleting && onClose()}>
      <DialogContent
        hideCloseButton
        overlayClassName="z-[95] bg-black/50"
        className={cn(
          "z-[95] w-[calc(100vw-2rem)] rounded-2xl border border-[#E3E5E8] bg-white p-6 shadow-xl sm:rounded-2xl",
          canDelete ? "max-w-[340px]" : "max-w-md",
        )}
        onEscapeKeyDown={(e) => {
          if (deleting) e.preventDefault();
        }}
        onInteractOutside={(e) => deleting && e.preventDefault()}
      >
        {status.isLoading ? (
          <>
            <DialogTitle className="sr-only">{t("deleteProfile")}</DialogTitle>
            <DialogDescription className="sr-only">{t("deleteProfile")}</DialogDescription>
            <div className="flex justify-center py-6">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          </>
        ) : status.isError || !status.data ? (
          <div className="space-y-4 text-center">
            <DialogTitle className="text-lg font-semibold tracking-tight text-[#1F2328]">
              {t("deleteProfile")}
            </DialogTitle>
            <DialogDescription className="text-sm text-[#6B7280]">
              {status.error instanceof Error ? localizeServerMessage(status.error.message, t) : t("saveFailed")}
            </DialogDescription>
            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => void status.refetch()}
                className="h-10 rounded-xl border-[#E3E5E8] bg-white px-5 text-sm font-medium text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]"
              >
                {t("authRetryExchange")}
              </Button>
            </div>
          </div>
        ) : canDelete ? (
          <div className="space-y-5">
            <DialogTitle className="text-center text-lg font-semibold tracking-tight text-[#1F2328]">
              {t("deleteProfileSure")}
            </DialogTitle>
            <DialogDescription className="sr-only">{t("deleteProfileSure")}</DialogDescription>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={deleting}
                className="inline-flex h-10 items-center justify-center rounded-xl border border-[#E3E5E8] bg-white px-4 text-sm font-medium text-[#6B7280] transition-colors hover:bg-[#F3F4F6] hover:text-[#1F2328] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0 disabled:opacity-60"
              >
                {t("no")}
              </button>
              <button
                type="button"
                onClick={() => void handleDelete()}
                disabled={deleting}
                className="inline-flex h-10 items-center justify-center rounded-xl bg-destructive px-4 text-sm font-medium text-white transition-colors hover:bg-destructive/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0 disabled:opacity-60"
              >
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : t("yes")}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <DialogTitle className="text-center text-lg font-semibold leading-snug tracking-tight text-[#1F2328]">
              {t("deleteProfileBlocked")}
            </DialogTitle>
            <DialogDescription className="sr-only">{t("endSales")}</DialogDescription>
            <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-[#E3E5E8] bg-[#FAFAFA] p-4 transition-colors hover:bg-[#F6F7F8]">
              <span className="space-y-1">
                <span className="block text-sm font-semibold text-[#1F2328]">{t("endSales")}</span>
                <span className="block text-sm leading-relaxed text-[#6B7280]">{t("endProfileSalesNote")}</span>
              </span>
              <Switch
                checked={salesClosed}
                disabled={savingSales}
                onCheckedChange={(v) => void toggleSales(v)}
                className="mt-0.5 shrink-0"
              />
            </label>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default DeleteProfileDialog;

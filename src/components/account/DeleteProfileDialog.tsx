import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLanguage } from "@/contexts/LanguageContext";
import { localizeServerMessage } from "@/lib/serverMessages";
import { invokeApi } from "@/lib/sessionApi";

interface Props {
  open: boolean;
  profileId: string | null;
  deleting: boolean;
  warningText: string;
  onClose: () => void;
  onConfirmDelete: () => Promise<boolean>;
}

type DeleteProfileStatus = { activeBuyers: number; salesClosed: boolean };

const DeleteProfileDialog = ({
  open,
  profileId,
  deleting,
  warningText,
  onClose,
  onConfirmDelete,
}: Props) => {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [salesClosed, setSalesClosed] = useState(false);
  const [savingSales, setSavingSales] = useState(false);

  const status = useQuery({
    queryKey: ["profile-delete-status", profileId],
    queryFn: () =>
      invokeApi<DeleteProfileStatus>("manage-profile", {
        action: "delete_profile_status",
        token: localStorage.getItem("creator_token") || "",
        profileId,
      }),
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

  const canDelete = status.data?.activeBuyers === 0;

  const toggleSales = async (closed: boolean) => {
    if (!profileId) return;
    setSalesClosed(closed);
    setSavingSales(true);
    try {
      await invokeApi("manage-profile", {
        action: "set_profile_sales_closed",
        token: localStorage.getItem("creator_token") || "",
        profileId,
        closed,
      });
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
        className="z-[95] max-w-md rounded-2xl"
        onInteractOutside={(e) => (canDelete || deleting) && e.preventDefault()}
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
          <>
            <DialogTitle className="text-lg">{t("deleteProfile")}</DialogTitle>
            <DialogDescription>
              {status.error instanceof Error ? localizeServerMessage(status.error.message, t) : t("saveFailed")}
            </DialogDescription>
            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => void status.refetch()}
                className="rounded-xl"
              >
                {t("authRetryExchange")}
              </Button>
            </div>
          </>
        ) : canDelete ? (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <DialogClose
                  disabled={deleting}
                  className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-ring disabled:opacity-50"
                  aria-label={t("close")}
                >
                  <X className="h-4 w-4" />
                </DialogClose>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="border-destructive bg-white text-destructive">
                {t("changesNotSaved")}
              </TooltipContent>
            </Tooltip>
            <div className="space-y-2 pr-8">
              <DialogTitle className="text-lg">{t("deleteProfileConfirmTitle")}</DialogTitle>
              <DialogDescription>{warningText}</DialogDescription>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void handleDelete()}
                disabled={deleting}
                className="flex h-10 min-w-24 items-center justify-center rounded-xl border border-border bg-white px-5 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/10 focus-ring disabled:opacity-60"
              >
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : t("delete")}
              </button>
            </div>
          </>
        ) : (
          <>
            <DialogTitle className="text-lg">{t("deleteProfileBlocked")}</DialogTitle>
            <DialogDescription className="sr-only">{t("endSales")}</DialogDescription>
            <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border p-4">
              <span className="space-y-1">
                <span className="block text-sm font-semibold text-foreground">{t("endSales")}</span>
                <span className="block text-sm text-muted-foreground">{t("endProfileSalesNote")}</span>
              </span>
              <Switch
                checked={salesClosed}
                disabled={savingSales}
                onCheckedChange={(v) => void toggleSales(v)}
                className="mt-0.5 shrink-0"
              />
            </label>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default DeleteProfileDialog;

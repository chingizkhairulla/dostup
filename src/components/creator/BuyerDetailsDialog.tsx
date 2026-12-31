import { useEffect, useMemo, useState } from "react";
import BuyerName from "@/components/creator/BuyerName";
import { buyerInitial } from "@/lib/nickname";
import { format } from "date-fns";
import { enUS, kk, ru } from "date-fns/locale";
import { CalendarClock, ChevronDown, Download, FileText, Loader2, Package, Receipt, Timer, Users, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import MediaViewer from "@/components/media/MediaViewer";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatPriceTenge } from "@/lib/catalog";
import { fetchCreatorReceiptBlob } from "@/lib/sessionApi";
import { cn } from "@/lib/utils";
import { accessEnd, accessUrgency, getGrantedAccessPeriod, URGENCY_CLASSES, type AccessSource } from "./buyerAccess";

export interface BuyerReceipt {
  id: string;
  verification_status: string;
  detected_amount: number | null;
  receipt_mime_type: string | null;
  created_at: string;
}

export interface BuyerPurchase extends AccessSource {
  id: string;
  amount: number;
  product_id: string;
  assigned_teacher_id: string | null;
  can_choose_teacher: boolean | null;
  buyer_deleted?: boolean;
  buyer_deleted_at?: string | null;
  simple_user: {
    id: string;
    name: string;
    first_name?: string | null;
    last_name?: string | null;
    phone: string;
    nickname?: string | null;
  };
  product: { title: string; billing_period?: string | null };
  receipts: BuyerReceipt[];
}

interface Props {
  purchase: BuyerPurchase | null;
  onOpenChange: (open: boolean) => void;
  /** "forever" opens access again with no end date. */
  onSetAccess: (purchaseId: string, mode: "revoke" | "forever") => Promise<void>;
  teachers: { id: string; name: string }[];
  teacherValue: string;
  onTeacherChange: (value: string) => void;
}

export const UrgencyBadge = ({ purchase, className }: { purchase: AccessSource; className?: string }) => {
  const { t } = useLanguage();
  const { urgency, daysLeft } = accessUrgency(purchase);
  const label =
    urgency === "forever"
      ? t("buyerAccessForever")
      : urgency === "closed"
        ? t("buyerAccessClosed")
        : urgency === "expired"
          ? t("buyerAccessExpired")
          : `${t(urgency === "far" ? "buyerUrgencyFar" : urgency === "soon" ? "buyerUrgencySoon" : "buyerUrgencyVerySoon")} · ${t("buyerDaysLeft", { count: daysLeft ?? 0 })}`;
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium", URGENCY_CLASSES[urgency], className)}>
      {label}
    </span>
  );
};

/** Seller's card for one buyer: last payment, access status, receipts and a button to close or reopen access. */
const BuyerDetailsDialog = ({ purchase, onOpenChange, onSetAccess, teachers, teacherValue, onTeacherChange }: Props) => {
  const { t, language } = useLanguage();
  const locale = language === "en" ? enUS : language === "kk" ? kk : ru;
  const [saving, setSaving] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [receiptsOpen, setReceiptsOpen] = useState(false);
  const [receiptView, setReceiptView] = useState<{ url: string; kind: "image" | "pdf"; name: string } | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState<string | null>(null);

  useEffect(() => {
    setConfirmRevoke(false);
    setReceiptsOpen(false);
  }, [purchase?.id]);

  useEffect(() => () => {
    if (receiptView) URL.revokeObjectURL(receiptView.url);
  }, [receiptView]);

  if (!purchase) return null;

  const isDeletedBuyer = Boolean(purchase.buyer_deleted || purchase.buyer_deleted_at);
  const visibleReceipts = isDeletedBuyer ? purchase.receipts.slice(0, 1) : purchase.receipts;
  const end = accessEnd(purchase);
  const { urgency } = accessUrgency(purchase);
  const fmt = (d: Date) => format(d, "d MMMM yyyy", { locale });

  const isForever = urgency === "forever" || !end;
  const isClosed = purchase.status === "revoked" || urgency === "closed";
  const isExpired = urgency === "expired" || purchase.status === "expired";
  const accessLabel = isDeletedBuyer || isForever || isClosed || isExpired ? t("buyerAccessLabel") : t("buyerAccessDuration");

  const setAccess = async (mode: "revoke" | "forever") => {
    setSaving(true);
    try {
      await onSetAccess(purchase.id, mode);
      toast.success(t(mode === "revoke" ? "buyerAccessClosed" : "buyerAccessOpened"));
    } catch {
      toast.error(t("buyerAccessSaveError"));
    } finally {
      setSaving(false);
    }
  };

  const openReceipt = async (receipt: BuyerReceipt) => {
    setLoadingReceipt(receipt.id);
    try {
      const blob = await fetchCreatorReceiptBlob(receipt.id);
      const mime = receipt.receipt_mime_type || blob.type;
      setReceiptView({
        url: URL.createObjectURL(blob),
        kind: mime.includes("pdf") ? "pdf" : "image",
        name: `${t("buyerReceipt")} ${format(new Date(receipt.created_at), "dd.MM.yyyy")}`,
      });
    } catch {
      toast.error(t("buyerReceiptError"));
    } finally {
      setLoadingReceipt(null);
    }
  };

  const downloadReceipt = () => {
    if (!receiptView) return;
    const a = document.createElement("a");
    a.href = receiptView.url;
    a.download = `${receiptView.name.replace(/\s+/g, "_")}.${receiptView.kind === "pdf" ? "pdf" : "jpg"}`;
    a.click();
  };

  return (
    <>
      <Dialog open={!!purchase && !receiptView} onOpenChange={onOpenChange}>
        <DialogContent
          hideCloseButton
          className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl sm:rounded-2xl"
        >
          <DialogHeader className="text-left">
            <DialogTitle className="flex items-center gap-3 pr-6 md:pr-0">
              <span
                className={cn(
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                  isDeletedBuyer ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary",
                )}
              >
                {buyerInitial(purchase.simple_user.name, purchase.simple_user.nickname)}
              </span>
              <BuyerName name={purchase.simple_user.name} nickname={purchase.simple_user.nickname} />
            </DialogTitle>
          </DialogHeader>

          <dl className="space-y-3 text-sm">
            <Row icon={Package} label={t("buyerProduct")}>
              {purchase.product.title}
            </Row>
            {/* Receipts open right under the payment they belong to. */}
            <Row
              icon={Wallet}
              label={t("buyerPaid")}
              aside={
                visibleReceipts.length === 0 ? (
                  <span className="text-xs text-muted-foreground">{t("buyerNoReceipts")}</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setReceiptsOpen((v) => !v)}
                    aria-expanded={receiptsOpen}
                    className="flex items-center gap-1.5 rounded-sm text-sm font-medium focus-ring"
                  >
                    <Receipt className="h-4 w-4 text-muted-foreground" />
                    {t("buyerReceipts")}
                    <span className="text-muted-foreground">{visibleReceipts.length}</span>
                    <ChevronDown
                      className={cn("h-4 w-4 text-muted-foreground transition-transform", receiptsOpen && "rotate-180")}
                    />
                  </button>
                )
              }
              below={
                receiptsOpen &&
                visibleReceipts.length > 0 && (
                  <ul className="space-y-1.5">
                    {visibleReceipts.map((receipt) => (
                      <li key={receipt.id}>
                        <button
                          type="button"
                          onClick={() => void openReceipt(receipt)}
                          disabled={loadingReceipt === receipt.id}
                          className="flex w-full items-center gap-3 rounded-xl bg-muted/60 px-3 py-2 text-left transition-colors hover:bg-muted focus-ring"
                        >
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                            {loadingReceipt === receipt.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <FileText className="h-4 w-4" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium">
                              {format(new Date(receipt.created_at), "d MMMM yyyy, HH:mm", { locale })}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {receipt.detected_amount != null ? `${formatPriceTenge(Number(receipt.detected_amount))} · ` : ""}
                              {t(`buyerReceiptStatus_${receipt.verification_status}` as "buyerReceiptStatus_confirmed")}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )
              }
            >
              <span className="font-semibold text-foreground">{formatPriceTenge(Number(purchase.amount))}</span>
            </Row>

            {/* Row "Доступ:" / "Доступ на:" */}
            <Row icon={Timer} label={accessLabel}>
              {isDeletedBuyer ? (
                <span className="font-medium text-muted-foreground">
                  {t("buyerProfileDeleted")}
                </span>
              ) : (
                <span className={cn("font-semibold", (isClosed || urgency === "expired") ? "text-destructive" : "text-foreground")}>
                  {getGrantedAccessPeriod(purchase, language, { includeExpiredPeriod: true })}
                </span>
              )}
            </Row>

            {/* Row "Следующая оплата" — only for non-forever and non-closed */}
            {!isDeletedBuyer && !isForever && !isClosed && (
              <Row
                icon={CalendarClock}
                label={t("buyerNextPayment")}
                aside={<UrgencyBadge purchase={purchase} />}
              >
                {end && <span>{fmt(end)}</span>}
              </Row>
            )}
          </dl>

          {!isDeletedBuyer && (
            urgency === "closed" || urgency === "expired" ? (
              <Button className="h-10 w-full" disabled={saving} onClick={() => void setAccess("forever")}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {t("buyerOpenAccess")}
              </Button>
            ) : (
              <Button
                variant="destructive"
                className="h-10 w-full"
                disabled={saving}
                onClick={() => setConfirmRevoke(true)}
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {t("revokeAccess")}
              </Button>
            )
          )}

          {!isDeletedBuyer && teachers.length > 0 && (
            <div className="space-y-2">
              <p className="flex items-center gap-2 text-sm font-medium">
                <Users className="h-4 w-4 text-muted-foreground" />
                {t("buyerTeacher")}
              </p>
              <Select value={teacherValue} onValueChange={onTeacherChange}>
                <SelectTrigger className="h-10">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="author">{t("buyerTeacherAuthor")}</SelectItem>
                  {teachers.map((teacher) => (
                    <SelectItem key={teacher.id} value={teacher.id}>
                      {teacher.name}
                    </SelectItem>
                  ))}
                  <SelectItem value="choose">{t("buyerTeacherChoose")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

        </DialogContent>
      </Dialog>

      <MediaViewer
        align="center"
        isReceipt
        items={receiptView ? [{ kind: receiptView.kind, url: receiptView.url, name: receiptView.name }] : []}
        index={receiptView ? 0 : null}
        onIndexChange={(i) => i === null && setReceiptView(null)}
        light
        actions={
          <Button variant="outline" className="h-10 gap-2 rounded-full px-4" onClick={downloadReceipt}>
            <Download className="h-4 w-4" />
            {t("download")}
          </Button>
        }
      />

      <AlertDialog open={confirmRevoke} onOpenChange={setConfirmRevoke}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("buyerRevokeConfirm")}</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{purchase.simple_user.name.trim() || (purchase.simple_user.nickname ? `@${purchase.simple_user.nickname}` : t("student"))}</strong> · {purchase.product.title}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => void setAccess("revoke")}
            >
              {t("revokeAccess")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

const Row = ({
  icon: Icon,
  label,
  aside,
  below,
  children,
}: {
  icon: typeof Package;
  label: string;
  /** Shown on the right of the row, e.g. the receipts toggle. */
  aside?: React.ReactNode;
  /** Shown under the value, e.g. the opened receipts. */
  below?: React.ReactNode;
  children: React.ReactNode;
}) => (
  <div className="flex flex-col gap-2">
    <div className="flex items-start gap-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="break-words font-medium text-foreground">{children}</dd>
          </div>
          {aside && <div className="shrink-0">{aside}</div>}
        </div>
      </div>
    </div>
    {below && <div className="w-full">{below}</div>}
  </div>
);

export default BuyerDetailsDialog;

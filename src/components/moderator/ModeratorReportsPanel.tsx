import { incomingReport, type ProductReport } from "@/lib/moderationTypes";
import type { ModeratorCall, ModeratorThread } from "@/lib/moderationTypes";
import { useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Badge } from "@/components/ui/badge";
import { Loader2, MessageSquare, Search } from "lucide-react";
import { toast } from "sonner";
import ModerationCountdown from "./ModerationCountdown";
import ModeratorProductPreview from "./ModeratorProductPreview";
export default function ModeratorReportsPanel({
  reports,
  loading,
  failed,
  call,
  onChange,
  onThread,
}: {
  reports: ProductReport[];
  loading: boolean;
  failed: boolean;
  call: ModeratorCall;
  onChange: () => Promise<void>;
  onThread: (thread: ModeratorThread) => void;
}) {
  const { language } = useLanguage();
  const tr = (ru: string, en: string, kk: string) =>
    language === "ru" ? ru : language === "kk" ? kk : en;
  const labels = {
    pending: tr("Поступившая", "New", "Жаңа"),
    correction_requested: tr("Ожидает исправления", "Awaiting correction", "Түзету күтілуде"),
    dismissed: tr("Отклонена", "Dismissed", "Қабылданбады"),
    blocked: tr("Аккаунт заблокирован", "Account blocked", "Аккаунт бұғатталды"),
    resolved: tr("Рассмотрена ранее", "Previously reviewed", "Бұрын қаралған"),
  };
  const [filter, setFilter] = useState("pending");
  const [search, setSearch] = useState("");
  const [discardArmed, setDiscardArmed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [correction, setCorrection] = useState<ProductReport | null>(null);
  const [text, setText] = useState("");
  const [block, setBlock] = useState<ProductReport | null>(null);
  const [preview, setPreview] = useState<ProductReport | null>(null);
  async function decide(report: ProductReport, status: string) {
    setBusy(report.id);
    try {
      const r = await call({
        action: "update_report_status",
        report_id: report.id,
        status,
        correction_text: text.trim(),
      });
      if (!r.success) throw new Error(r.error);
      setCorrection(null);
      setBlock(null);
      setText("");
      await onChange();
      toast.success(
        status === "dismissed"
          ? tr("Жалоба отклонена", "Report dismissed", "Шағым қабылданбады")
          : status === "blocked"
          ? labels.blocked
          : tr("Запрос отправлен на 72 часа", "Correction requested within 72 hours", "Түзетуге 72 сағат берілді"),
      );
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : tr("Не удалось принять решение", "Could not save the decision", "Шешімді сақтау мүмкін болмады"),
      );
    } finally {
      setBusy(null);
    }
  }
  async function message(r: ProductReport) {
    setBusy(r.id);
    try {
      const data = await call({ action: "reporter_thread", report_id: r.id });
      if (!data.success || !data.thread) {
        throw new Error(data.error || tr("Диалог не найден", "Conversation not found", "Әңгіме табылмады"));
      }
      onThread(data.thread);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr("Не удалось открыть диалог", "Could not open the conversation", "Әңгімені ашу мүмкін болмады"));
    } finally {
      setBusy(null);
    }
  }
  const tabs = [
    ["pending", tr("Поступившие", "Incoming", "Келіп түскен")],
    ["correction_requested", tr("На исправлении", "Awaiting correction", "Түзетілуде")],
    ["dismissed", tr("Отклонённые", "Dismissed", "Қабылданбаған")],
    ["blocked", tr("Заблокированные", "Blocked", "Бұғатталған")],
    ["all", tr("Все", "All", "Барлығы")],
  ];
  const query = search.trim().toLocaleLowerCase();
  const visible = reports.filter((report) =>
    (filter === "all" || report.status === filter) &&
    [report.product_title, report.seller_name, report.reporter_name, report.reason, report.description]
      .some((value) => (value || "").toLocaleLowerCase().includes(query))
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {tabs.map(([id, label]) => (
          <Button
            key={id}
            size="sm"
            variant="outline"
            aria-pressed={filter === id}
            className={filter === id
              ? "border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100 hover:text-orange-800"
              : "bg-background text-muted-foreground hover:bg-muted hover:text-foreground"}
            onClick={() => setFilter(id)}
          >
            {label}
            <span className="ml-1.5 tabular-nums">
              {reports.filter((report) => id === "all" || report.status === id).length}
            </span>
          </Button>
        ))}
      </div>
      <div className="relative max-w-sm">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
        <Input
          type="search"
          aria-label={tr("Поиск по жалобам", "Search reports", "Шағымдарды іздеу")}
          placeholder={tr("Поиск по жалобам", "Search reports", "Шағымдарды іздеу")}
          className="pl-9"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          {tr("Не удалось загрузить жалобы", "Could not load reports", "Шағымдарды жүктеу мүмкін болмады")}
          <Button size="sm" variant="outline" disabled={loading} onClick={() => void onChange()}>
            {tr("Повторить", "Retry", "Қайталау")}
          </Button>
        </div>
      )}
      {failed && !reports.length ? null : loading && !reports.length
        ? <Loader2 className="animate-spin" />
        : !visible.length
        ? (
          <p className="py-12 text-center text-muted-foreground">
            {query ? tr("Ничего не найдено", "No matching reports", "Ештеңе табылмады") : tr("В этом разделе нет жалоб", "No reports in this section", "Бұл бөлімде шағым жоқ")}
          </p>
        )
        : (
          <div className="grid gap-4 xl:grid-cols-2">
            {visible.map((r) => (
              <Card
                key={r.id}
                className="min-w-0 rounded-xl"
              >
                <CardContent className="min-w-0 space-y-4 break-words p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {new Date(r.created_at).toLocaleString(language, { hourCycle: "h23" })}
                    </span>
                    <Badge variant="outline">{labels[r.status]}</Badge>
                  </div>
                  <div>
                    <h3 className="font-semibold">
                      {r.target_type === "account"
                        ? tr("Жалоба на профиль", "Report about a profile", "Профильге қатысты шағым")
                        : r.product_title || tr("Продукт удалён", "Product deleted", "Өнім жойылған")}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {tr("Продавец", "Seller", "Сатушы")}: {r.seller_name || tr("Удалён", "Deleted", "Жойылған")}{" "}
                      · {tr("Жалоба на продавца", "Seller report", "Сатушыға қатысты шағым")} №{r.report_number}
                      {r.target_type === "product" && (
                        <> · {tr("Жалоба на продукт", "Product report", "Өнімге қатысты шағым")} №{r.product_report_number || 1}</>
                      )}
                    </p>
                  </div>
                  <div className="rounded-xl bg-amber-500/10 p-3">
                    <p className="text-sm font-semibold">{tr("Причина", "Reason", "Себеп")}: {r.reason}</p>
                    {r.description && (
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                        {tr("Комментарии", "Comment", "Пікір")}: {r.description}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>
                      {tr("Пожаловался", "Reported by", "Шағымданушы")}:{" "}
                      {r.reporter_name || tr("Пользователь старой жалобы", "Earlier reporter", "Бұрын шағымданған пайдаланушы")}
                    </span>
                    {r.reporter_user_ref && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy === r.id}
                        onClick={() => void message(r)}
                      >
                        <MessageSquare className="mr-2 h-4 w-4" />{tr("Написать", "Message", "Жазу")}
                      </Button>
                    )}
                  </div>
                  {r.correction_deadline && (
                    <div className="space-y-2 rounded-xl border p-3 text-sm">
                      <p className="whitespace-pre-wrap">
                        {tr("Исправить", "Correction", "Түзету")}: {r.correction_text}
                      </p>
                      {incomingReport(r)
                        ? (
                          <ModerationCountdown
                            deadline={r.correction_deadline}
                          />
                        )
                        : (
                          <p className="text-muted-foreground">
                            {tr("Срок исправления", "Correction deadline", "Түзету мерзімі")}:{" "}
                            {new Date(r.correction_deadline).toLocaleString(
                              language, { hourCycle: "h23" },
                            )}
                          </p>
                        )}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 border-t pt-3">
                    {r.creator_account_id && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setPreview(r)}
                      >
                        {tr("Перейти к продукту", "View product", "Өнімді ашу")}
                      </Button>
                    )}
                    {incomingReport(r) && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy === r.id}
                          onClick={() => void decide(r, "dismissed")}
                        >
                          {tr("Отклонить жалобу", "Dismiss report", "Шағымды қабылдамау")}
                        </Button>
                        {r.status === "pending" && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy === r.id}
                            onClick={() => {
                              setText("");
                              setDiscardArmed(false);
                              setCorrection(r);
                            }}
                          >
                            {tr("Запросить исправление (72 часа)", "Request correction (72 hours)", "Түзетуді сұрау (72 сағат)")}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                          disabled={busy === r.id}
                          onClick={() => setBlock(r)}
                        >
                          {tr("Заблокировать аккаунт", "Block account", "Аккаунтты бұғаттау")}
                        </Button>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      <Dialog
        open={!!correction}
        onOpenChange={(open) => {
          if (open || busy) return;
          if (discardArmed) setCorrection(null);
          else setDiscardArmed(true);
        }}
      >
        <DialogContent
          className="max-h-[90dvh] overflow-y-auto rounded-xl"
          onInteractOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>{tr("Запросить исправление (72 часа)", "Request correction (72 hours)", "Түзетуді сұрау (72 сағат)")}</DialogTitle>
            <DialogDescription>
              {tr(
                "Опишите, что продавцу нужно исправить.",
                "Describe what the seller needs to fix.",
                "Сатушы нені түзетуі керегін жазыңыз.",
              )}
            </DialogDescription>
          </DialogHeader>
          {discardArmed && (
            <p role="status" className="text-sm text-amber-700">
              {tr("Изменения не сохранятся", "Changes will be lost", "Өзгерістер сақталмайды")}
            </p>
          )}
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (correction) void decide(correction, "correction_requested");
            }}
          >
            <Textarea
              autoFocus
              required
              maxLength={4000}
              rows={7}
              value={text}
              onChange={(e) => { setDiscardArmed(false); setText(e.target.value); }}
              placeholder={tr("Что нужно исправить?", "What needs fixing?", "Нені түзету керек?")}
            />
            <Button disabled={!!busy || !text.trim()}>{tr("Отправить запрос", "Send request", "Сұрауды жіберу")}</Button>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={!!block}
        onOpenChange={(open) => {
          if (!open && !busy) setBlock(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {tr("Заблокировать аккаунт", "Block account", "Аккаунтты бұғаттау")} {block?.seller_name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {tr(
                "Связанные профили потеряют доступ к аккаунту, продажам и покупкам.",
                "Linked profiles will lose access to the account, sales, and purchases.",
                "Байланысқан профильдер аккаунтқа, сатылым мен сатып алуға қол жеткізе алмайды.",
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!busy}>{tr("Отмена", "Cancel", "Бас тарту")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={!!busy}
              onClick={(e) => {
                e.preventDefault();
                if (block) void decide(block, "blocked");
              }}
            >
              {tr("Заблокировать", "Block", "Бұғаттау")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {preview && (
        <ModeratorProductPreview
          reportId={preview.id}
          initialProductId={preview.product_id}
          call={call}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
}

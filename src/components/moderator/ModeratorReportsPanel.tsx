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
import { Loader2, Search } from "lucide-react";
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
  const date = new Intl.DateTimeFormat(language, { day: "numeric", month: "long" });
  const time = new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const [filter, setFilter] = useState("pending");
  const [search, setSearch] = useState("");
  const [discardArmed, setDiscardArmed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [correction, setCorrection] = useState<ProductReport | null>(null);
  const [text, setText] = useState("");
  const [block, setBlock] = useState<ProductReport | null>(null);
  const [preview, setPreview] = useState<{ reportId: string; productId?: string } | null>(null);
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
          ? tr("Аккаунт заблокирован", "Account blocked", "Аккаунт бұғатталды")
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
    ["dismissed", tr("Отклонённые", "Dismissed", "Қабылданбаған")],
    ["blocked", tr("Заблокированные", "Blocked", "Бұғатталған")],
  ];
  const query = search.trim().toLocaleLowerCase();
  const visible = reports.filter((report) =>
    (filter === "pending" ? incomingReport(report) : report.status === filter) &&
    [report.product_title, report.seller_name, report.reporter_name, report.reason, report.description]
      .some((value) => (value || "").toLocaleLowerCase().includes(query))
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1 sm:gap-2">
        {tabs.map(([id, label]) => (
          <Button
            key={id}
            size="sm"
            variant="outline"
            aria-pressed={filter === id}
            className={"min-w-0 px-1 text-[10px] min-[375px]:text-xs sm:px-3 sm:text-sm " + (filter === id
              ? "border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100 hover:text-orange-800"
              : "bg-background text-muted-foreground hover:bg-muted hover:text-foreground")}
            onClick={() => setFilter(id)}
          >
            {label}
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
          <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
            {visible.map((r) => (
              <Card
                key={r.id}
                className="min-w-0 rounded-xl"
              >
                <CardContent className="flex h-full min-w-0 flex-col gap-4 p-3 sm:p-5">
                  <dl className="space-y-3 text-sm [overflow-wrap:anywhere]">
                    <ReportField label={tr("Кто пожаловался", "Reported by", "Шағымданушы")}
                      value={r.reporter_name || "—"}>
                      {r.reporter_user_ref && (
                        <Button size="sm" variant="toggle" disabled={busy === r.id} onClick={() => void message(r)}>
                          {tr("Написать", "Message", "Жазу")}
                        </Button>
                      )}
                    </ReportField>
                    <ReportField label={tr("На кого пожаловались", "Reported seller", "Шағым түскен сатушы")}
                      value={r.seller_name || "—"}>
                      {r.creator_account_id && (
                        <Button size="sm" variant="toggle" onClick={() => setPreview({ reportId: r.id })}>
                          {tr("К продавцу", "View seller", "Сатушыға")}
                        </Button>
                      )}
                    </ReportField>
                    <ReportField label={tr("На какой продукт", "Reported product", "Шағым түскен өнім")}
                      value={r.target_type === "account"
                        ? tr("Пожаловались только на профиль", "Profile only", "Тек профильге шағым түсті")
                        : r.product_title || tr("Продукт удалён", "Product deleted", "Өнім жойылған")}>
                      {r.target_type === "product" && r.creator_account_id && r.product_id && (
                        <Button size="sm" variant="toggle" onClick={() => setPreview({ reportId: r.id, productId: r.product_id! })}>
                          {tr("К продукту", "View product", "Өнімге")}
                        </Button>
                      )}
                    </ReportField>
                    <ReportField label={tr("Причина", "Reason", "Себеп")}
                      value={[r.reason, r.description].filter(Boolean).join(" — ")} />
                    <ReportField label={tr("Дата и время", "Date and time", "Күні мен уақыты")}
                      value={date.format(new Date(r.created_at)) + ", " + time.format(new Date(r.created_at))} />
                  </dl>
                  {r.status === "correction_requested" && r.correction_deadline && (
                    <div className="rounded-lg bg-amber-500/10 p-3 text-sm">
                      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{r.correction_text}</p>
                      <ModerationCountdown deadline={r.correction_deadline} />
                    </div>
                  )}
                  {incomingReport(r) && (
                    <div className="mt-auto grid grid-flow-col auto-cols-fr gap-1 border-t pt-3 sm:gap-2 max-[360px]:-mx-1 max-[360px]:[&>button]:px-0.5 [&>button]:h-auto [&>button]:min-w-0 [&>button]:whitespace-normal [&>button]:px-1 [&>button]:py-2 [&>button]:text-[clamp(10px,2.8vw,14px)] [&>button]:leading-tight [&>button]:[overflow-wrap:anywhere]">
                      <Button variant="toggle" disabled={busy === r.id} onClick={() => void decide(r, "dismissed")}>
                        {tr("Отклонить жалобу", "Dismiss report", "Шағымды қабылдамау")}
                      </Button>
                      {r.status === "pending" && (
                        <Button variant="toggle" disabled={busy === r.id} onClick={() => {
                          setText("");
                          setDiscardArmed(false);
                          setCorrection(r);
                        }}>
                          {tr("Запросить исправление", "Request correction", "Түзетуді сұрау")}
                        </Button>
                      )}
                      <Button variant="outline" className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        disabled={busy === r.id} onClick={() => setBlock(r)}>
                        {tr("Заблокировать аккаунт", "Block account", "Аккаунтты бұғаттау")}
                      </Button>
                    </div>
                  )}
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
          reportId={preview.reportId}
          initialProductId={preview.productId}
          call={call}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
}

function ReportField({ label, value, children }: {
  label: string;
  value: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2">
      <dt className="text-xs text-muted-foreground">{label}:</dt>
      <dd className="col-start-1 whitespace-pre-wrap font-medium">{value}</dd>
      {children && <dd className="col-start-2 row-start-1 row-span-2">{children}</dd>}
    </div>
  );
}

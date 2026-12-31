import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSimplePurchases, useSimpleSchedules, useCreateSimpleBooking, useCancelSimpleBooking, PENDING_BOOKING_ID, type SimpleTimeSlot } from "@/hooks/useSimplePurchases";
import { useScheduleNow } from "@/hooks/useScheduleNow";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTimezone } from "@/contexts/TimezoneContext";
import { Calendar, Check, ChevronRight, Loader2, X } from "lucide-react";
import { format, parseISO } from "date-fns";
import { enUS, kk, ru } from "date-fns/locale";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import ProductSwitcher from "@/components/creator/ProductSwitcher";
import { studentCreds, invokeApi } from "@/lib/sessionApi";
import { safeHref } from "@/lib/safeLink";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { supabase } from "@/integrations/supabase/client";
import CancellationReasonDialog from "@/components/CancellationReasonDialog";
import MoveLessonDialog, { type MoveLessonTarget } from "@/components/schedule/MoveLessonDialog";
import LessonCard from "@/components/schedule/LessonCard";
import BuyerScheduleCalendar from "@/components/schedule/BuyerScheduleCalendar";
import { lessonTone } from "@/components/schedule/lessonTone";
import { BuyerSlotDetailsDialog } from "@/components/schedule/SlotDetailsDialog";
import { fromInstant, overlaps, slotInterval } from "../../../supabase/functions/_shared/lessonMove";
import RejectRescheduleDialog from "@/components/RejectRescheduleDialog";
import SectionHeader from "@/components/layout/SectionHeader";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const ScheduleTab = () => {
  const { data: purchases = [], isLoading: purchasesLoading } = useSimplePurchases();
  const { data: schedules = [], isLoading: schedulesLoading } = useSimpleSchedules();
  const { t, language } = useLanguage();
  const tr = (ruText: string, kkText: string, enText: string) =>
    language === "kk" ? kkText : language === "en" ? enText : ruText;
  const { timezone, formatSlotTime } = useTimezone();
  const { user } = useSimpleAuth();
  const now = useScheduleNow();
  const createBooking = useCreateSimpleBooking();
  const cancelBooking = useCancelSimpleBooking();
  const queryClient = useQueryClient();
  const bookInProgress = useRef(false);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [teacherId, setTeacherId] = useState<string | null>(null);
  const [openedGroup, setOpenedGroup] = useState<{ date: string; key: string } | null>(null);
  const [details, setDetails] = useState<SimpleTimeSlot | null>(null);
  const [bookingToCancel, setBookingToCancel] = useState<string | null>(null);
  const [rejectingRequestId, setRejectingRequestId] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState<MoveLessonTarget | null>(null);
  // On a "period" trial: the product to pay for to book a slot after the trial ends.
  const [trialEndsProductId, setTrialEndsProductId] = useState<string | null>(null);
  const navigate = useNavigate();

  const cancelRescheduleRequest = useMutation({
    mutationFn: async (requestId: string) => {
      await invokeApi("manage-bookings", {
        action: "cancel_reschedule_request",
        ...studentCreds(),
        requestId,
      });
    },
    onSuccess: () => {
      toast.success(tr("Запрос отменён", "Сұраныс болдырмалды", "Request cancelled"));
      queryClient.invalidateQueries({ queryKey: ["student-pending-reschedules"] });
    },
  });

  const { data: pendingReschedules = [] } = useQuery({
    queryKey: ["student-pending-reschedules", user?.id],
    queryFn: async () => {
      const data = await invokeApi<{ requests: any[] }>("manage-bookings", {
        action: "list_reschedule_requests",
        ...studentCreds(),
        status: "pending",
      });
      return data.requests ?? [];
    },
    enabled: !!user?.id,
  });
  
  // Approve reschedule request from creator/teacher
  const approveIncomingReschedule = useMutation({
    mutationFn: async (request: any) => {
      await invokeApi("manage-bookings", {
        action: "approve_reschedule",
        ...studentCreds(),
        requestId: request.id,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["student-pending-reschedules"] });
      queryClient.invalidateQueries({ queryKey: ["simple-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["simple-time-slots"] });
      queryClient.invalidateQueries({ queryKey: ["buyer-calendar-slots"] });
      toast.success(tr("Перенос подтверждён", "Ауыстыру расталды", "Move confirmed"));
    },
    onError: () => {
      toast.error(tr("Ошибка при подтверждении", "Растау қатесі", "Failed to confirm"));
    },
  });

  // Reject reschedule request from creator/teacher
  const rejectIncomingReschedule = useMutation({
    mutationFn: async ({ requestId, comment }: { requestId: string; comment: string }) => {
      await invokeApi("manage-bookings", {
        action: "reject_reschedule",
        ...studentCreds(),
        requestId,
        comment,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["student-pending-reschedules"] });
      setRejectingRequestId(null);
      toast.success(tr("Запрос отклонён", "Сұраныс қабылданбады", "Request declined"));
    },
    onError: () => {
      toast.error(tr("Ошибка", "Қате", "Error"));
    },
  });


  const scheduleIds = schedules.map(({ id }) => id).sort();
  const slotsQuery = useQuery({
    queryKey: ["buyer-calendar-slots", user?.id, scheduleIds],
    enabled: !!user?.id && scheduleIds.length > 0,
    queryFn: async () => {
      const data = await invokeApi<{ slots: SimpleTimeSlot[] }>("manage-schedules", {
        action: "student_list_slots", ...studentCreds(), scheduleIds, withBookingCounts: true,
      });
      const slots = data.slots ?? [];
      if (!slots.some((slot) => slot.booked_count === undefined)) return slots;

      // A frontend preview can be deployed before its Edge Function is updated.
      const counts = new Map<string, number>();
      const own = new Map<string, string>();
      for (let start = 0; start < slots.length; start += 100) {
        const slotIds = slots.slice(start, start + 100).map(({ id }) => id);
        const { bookings } = await invokeApi<{ bookings: { id: string; time_slot_id: string; simple_user_id: string | null; status: string }[] }>(
          "manage-schedules", { action: "list_bookings_for_slots", ...studentCreds(), slotIds },
        );
        for (const booking of bookings ?? []) {
          if (booking.status !== "confirmed") continue;
          const id = booking.time_slot_id;
          counts.set(id, (counts.get(id) ?? 0) + 1);
          if (booking.simple_user_id === user?.id) own.set(id, booking.id);
        }
      }
      return slots.map((slot) => ({ ...slot, booked_count: counts.get(slot.id) ?? 0, booking_id: own.get(slot.id) ?? null }));
    },
  });
  useEffect(() => {
    if (!user?.id) return;
    const invalidate = () => { void queryClient.invalidateQueries({ queryKey: ["buyer-calendar-slots", user.id] }); };
    const channel = supabase.channel(`buyer-calendar-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "time_slots" }, invalidate)
      .on("postgres_changes", { event: "*", schema: "public", table: "simple_bookings" }, invalidate)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [queryClient, user?.id]);

  const purchased = [...new Map(purchases.flatMap(({ product }) => product ? [[product.id, product] as const] : [])).values()];
  // Only products the seller gave a schedule to: another product here would show an empty calendar.
  const withSlots = new Set(slotsQuery.data?.map((slot) => slot.schedule_id));
  const productsOf = (list: typeof schedules) => {
    const ids = new Set(list.flatMap((schedule) => schedule.accessible_product_ids ?? [schedule.product_id]));
    return purchased.filter(({ id }) => ids.has(id));
  };
  const scheduled = productsOf(schedules);
  const filled = productsOf(schedules.filter(({ id }) => withSlots.has(id)));
  const products = filled.length ? filled : scheduled;
  const product = products.find(({ id }) => id === selectedProductId) ?? products[0];
  const allProducts = showAll && products.length > 1;
  const locale = { en: enUS, kk: kk, ru: ru }[language];
  const today = parseISO(fromInstant(now, Math.round(timezone.offset * 60)).date);
  const slots = slotsQuery.data ?? [];
  const ownIntervals = slots.filter((slot) => slot.booking_id).map((slot) => slotInterval(slot.date, slot.start_time, slot.end_time));
  const scheduleById = new Map(schedules.map((schedule) => [schedule.id, schedule]));
  const productById = new Map(products.map((item) => [item.id, item]));
  const teachers = new Map<string, string>();
  if (purchases.some((purchase) => purchase.can_choose_teacher && (allProducts || purchase.product_id === product?.id))) {
    for (const schedule of schedules) {
      const linked = schedule.accessible_product_ids ?? [schedule.product_id];
      if (schedule.teacher_id && schedule.teacher_name && (allProducts || linked.includes(product?.id ?? ""))) {
        teachers.set(schedule.teacher_id, schedule.teacher_name);
      }
    }
  }
  const visibleTeacherId = teacherId && teachers.has(teacherId) ? teacherId : null;
  // On a trial only one time: once it is booked, the other slots of that product cannot be taken
  // (the server refuses them too). Another time only after cancelling this one.
  const onTrial = new Set(purchases
    .filter((p) => p.is_trial && (!p.trial_ends_at || Date.parse(p.trial_ends_at) > now * 60000)
      && !purchases.some((other) => other.product_id === p.product_id && !other.is_trial))
    .map((p) => p.product_id));
  const trialBooked = new Set(slots.flatMap((slot) => {
    const productId = scheduleById.get(slot.schedule_id)?.product_id;
    return productId && onTrial.has(productId) && slot.booking_id
      && slotInterval(slot.date, slot.start_time, slot.end_time).end > now ? [productId] : [];
  }));
  const entries = slots.flatMap((slot) => {
    const schedule = scheduleById.get(slot.schedule_id);
    if (!schedule) return [];
    if (visibleTeacherId && !slot.booking_id && schedule.teacher_id !== visibleTeacherId) return [];
    const visibleProducts = (schedule.accessible_product_ids ?? [schedule.product_id]).filter((id) => {
      if (!productById.has(id)) return false;
      const purchase = purchases.find((item) => item.product_id === id);
      return !!slot.booking_id || !purchase?.assigned_teacher_id || purchase.can_choose_teacher || schedule.teacher_id === purchase.assigned_teacher_id;
    });
    if (allProducts ? !visibleProducts.length : !product || !visibleProducts.includes(product.id)) return [];
    const productName = productById.get(visibleProducts.includes(schedule.product_id) ? schedule.product_id : visibleProducts[0])?.title;
    const formatted = formatSlotTime(slot.date, slot.start_time, slot.end_time);
    const interval = slotInterval(slot.date, slot.start_time, slot.end_time);
    const capacity = slot.max_participants ?? (schedule.event_type === "group" ? (schedule.max_participants ?? 1) : 1);
    const booked = slot.booked_count ?? 0;
    const isMine = !!slot.booking_id;
    const past = interval.end <= now;
    const conflicting = !isMine && ownIntervals.some((other) => overlaps(interval, other));
    const trialTaken = !isMine && trialBooked.has(schedule.product_id);
    return [{ slot, formatted, interval, capacity, booked, isMine, past, conflicting,
      available: !isMine && !conflicting && !trialTaken && interval.start > now && slot.is_available === true && booked < capacity,
      isGroup: schedule.event_type === "group" || capacity > 1,
      title: allProducts ? productName : schedule.seller_name || t("author"),
      tone: lessonTone(booked, capacity),
    }];
  });
  type Entry = (typeof entries)[number];
  const entriesByDate = new Map<string, { id: string; tone: Entry["tone"]; entry: Entry }[]>();
  for (const entry of entries) {
    const list = entriesByDate.get(entry.formatted.date) ?? [];
    list.push({ id: entry.slot.id, tone: entry.tone, entry });
    entriesByDate.set(entry.formatted.date, list);
  }
  function groupsFor(date: string) {
    const groups = new Map<string, Entry[]>();
    for (const { entry } of entriesByDate.get(date) ?? []) {
      const key = `${entry.interval.start}:${entry.interval.end}`;
      const group = groups.get(key) ?? [];
      group.push(entry);
      groups.set(key, group);
    }
    return groups;
  }

  async function book(entry: Entry) {
    if (!entry.available || bookInProgress.current) return;
    bookInProgress.current = true;
    try {
      const result = await createBooking.mutateAsync({ timeSlotId: entry.slot.id, scheduleId: entry.slot.schedule_id });
      toast.success(t(result.moved ? "trialBookingMoved" : "bookingConfirmed"));
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      // On a "period" trial a slot after the trial ends needs the product paid first.
      if (/пробный доступ закончится/i.test(message)) {
        setTrialEndsProductId((!allProducts && product?.id) || scheduleById.get(entry.slot.schedule_id)?.product_id || null);
        return;
      }
      if (/только на один слот/i.test(message)) {
        toast.error(t("trialOneSlot"));
        return;
      }
      toast.error(t("bookingFailed"));
    } finally {
      bookInProgress.current = false;
    }
  }

  async function handleCancelBooking(reasons: string[], comment: string) {
    if (!bookingToCancel) return;
    try {
      await cancelBooking.mutateAsync({ bookingId: bookingToCancel, reasons, comment });
      toast.success(t("bookingCancelled"));
    } catch {
      toast.error(t("cancelFailed"));
    } finally {
      setBookingToCancel(null);
    }
  }

  function renderSlot(entry: Entry) {
    const { slot } = entry;
    const bookingId = slot.booking_id === PENDING_BOOKING_ID ? null : slot.booking_id;
    const future = entry.interval.start > now;
    return (
      <div key={slot.id}>
        <LessonCard
          timeLabel={entry.formatted.timeRange}
          title={entry.title}
          isGroup={entry.isGroup}
          capacity={entry.capacity}
          bookedCount={entry.booked}
          past={entry.past}
          unavailable={entry.conflicting || (!entry.isMine && !entry.available)}
          openLabel={entry.isMine ? t("scheduleLessonDetails") : t("scheduleBook")}
          onOpen={entry.isMine ? (bookingId ? () => setDetails(slot) : undefined) : entry.available ? () => void book(entry) : undefined}
          hasLink={!!slot.lesson_link}
          linkHref={bookingId ? safeHref(slot.lesson_link) : undefined}
          onLink={bookingId ? () => toast(t("lessonLinkMissing")) : undefined}
          onMove={bookingId && !entry.isGroup && future ? () => setMoveTarget({ bookingId, date: slot.date, startTime: slot.start_time, endTime: slot.end_time }) : undefined}
          onDelete={bookingId && future ? () => setBookingToCancel(bookingId) : undefined}
          deleteLabel={t("scheduleCancelBooking")}
        />
        {entry.conflicting && !entry.past && <p className="mt-1 px-3 text-xs text-muted-foreground">{t("scheduleTimeOccupied")}</p>}
        {bookingId && !entry.past && (() => {
            const pendingReq = pendingReschedules.find(r => r.booking_id === entry.slot.booking_id);
            if (!pendingReq) return null;

            const moveTo = formatSlotTime(pendingReq.new_date, pendingReq.new_time ?? "");
            const moveToDay = moveTo.date ? format(parseISO(moveTo.date), "d MMM", { locale }) : "";
            const isFromTeacherOrCreator = pendingReq.requested_by === "creator" || pendingReq.requested_by === "teacher";

            if (isFromTeacherOrCreator) {
              // Incoming request from creator/teacher — show approve/reject
              return (
                <div className="mt-2 p-3 rounded-lg border border-orange-300 bg-orange-50 dark:bg-orange-950/30 dark:border-orange-700 space-y-2">
                  <div className="text-orange-600 dark:text-orange-400 text-sm font-medium">
                    {language === "en"
                      ? `The teacher asks to move it to ${moveToDay} ${moveTo.startTime}`
                      : language === "ru"
                      ? `Преподаватель просит перенести на ${moveToDay} ${moveTo.startTime}`
                      : `Мұғалім ${moveToDay} ${moveTo.startTime} уақытына ауыстыруды сұрайды`}
                  </div>
                  {((pendingReq.reasons?.length > 0) || pendingReq.comment) && (
                    <div className="text-xs text-muted-foreground italic">
                      {pendingReq.comment || pendingReq.reasons?.join(", ")}
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => approveIncomingReschedule.mutate(pendingReq)}
                      disabled={approveIncomingReschedule.isPending || rejectIncomingReschedule.isPending}
                      className="h-7 text-xs px-3"
                    >
                      {approveIncomingReschedule.isPending ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <><Check className="w-3.5 h-3.5 mr-1" />{tr("Подтвердить", "Растау", "Confirm")}</>
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setRejectingRequestId(pendingReq.id)}
                      disabled={approveIncomingReschedule.isPending || rejectIncomingReschedule.isPending}
                      className="h-7 text-xs px-3 text-destructive border-destructive/30"
                    >
                      <X className="w-3.5 h-3.5 mr-1" />{tr("Отклонить", "Қабылдамау", "Decline")}
                    </Button>
                  </div>
                </div>
              );
            }

            // Student's own outgoing request — show pending status
            return (
              <div className="mt-2 flex items-center gap-2">
                <span className="text-orange-500 text-sm font-medium">
                  {language === "en"
                    ? `Waiting for the move to ${moveTo.startTime} to be confirmed`
                    : language === "ru"
                    ? `Ожидание подтверждения переноса на ${moveTo.startTime}`
                    : `Ауыстыруды растауды күтуде: ${moveTo.startTime}`}
                </span>
                <button
                  onClick={() => cancelRescheduleRequest.mutate(pendingReq.id)}
                  disabled={cancelRescheduleRequest.isPending}
                  className="text-orange-500 hover:text-destructive transition-colors p-0.5 rounded-full hover:bg-muted"
                  title={tr("Отменить запрос", "Сұранысты болдырмау", "Cancel request")}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
        })()}
      </div>
    );
  }

  const groupEntries = openedGroup ? groupsFor(openedGroup.date).get(openedGroup.key) ?? [] : [];
  const groupTime = groupEntries[0]?.formatted.timeRange;
  if (purchasesLoading || schedulesLoading) {
    return <Loader2 aria-label={t("loading")} className="mx-auto my-12 h-8 w-8 animate-spin text-primary" />;
  }

  return (
    <div className="space-y-6">
      <SectionHeader title={t("schedule")} />
      {product && (
        <div className="flex min-w-0 items-center gap-2">
          <ProductSwitcher products={products} selectedId={product.id} className="min-w-0 max-w-full" alwaysDropdown
            onChange={(id) => { setSelectedProductId(id); setTeacherId(null); setShowAll(false); setOpenedGroup(null); }} />
          {products.length > 1 && (
            <Button type="button" size="sm" variant="outline" aria-pressed={allProducts}
              className={allProducts ? "shrink-0 border-primary/40 bg-primary/10 text-primary" : "shrink-0"}
              onClick={() => { setShowAll((value) => !value); setTeacherId(null); setOpenedGroup(null); }}>
              {t("scheduleAllProducts")}
            </Button>
          )}
        </div>
      )}
      {teachers.size > 0 && (
        <Select value={visibleTeacherId ?? "all"} onValueChange={(id) => setTeacherId(id === "all" ? null : id)}>
          <SelectTrigger aria-label={t("selectTeacher")} className="w-full sm:max-w-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("allTeachers")}</SelectItem>
            {[...teachers].map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
      {!products.length ? (
        <div className="py-10 text-center text-muted-foreground">
          <Calendar className="mx-auto mb-3 h-10 w-10" />
          <p>{t(purchased.length ? "noSchedules" : "noPurchasedProducts")}</p>
        </div>
      ) : (
        <BuyerScheduleCalendar today={today} entriesByDate={entriesByDate}>
          {(date) => {
            const dayEntries = [...(entriesByDate.get(date) ?? [])].sort((a, b) => a.entry.interval.start - b.entry.interval.start);
            if (slotsQuery.isLoading) return <Loader2 aria-label={t("loading")} className="mx-auto my-4 h-6 w-6 animate-spin text-primary" />;
            if (slotsQuery.isError) return <button type="button" className="text-primary hover:underline" onClick={() => void slotsQuery.refetch()}>{t("moveRetry")}</button>;
            if (!dayEntries.length) return <p className="py-4 text-center text-sm text-muted-foreground">{t("noSlotsAvailable")}</p>;
            if (!allProducts) return <div className="grid gap-2 xl:grid-cols-2">{dayEntries.map(({ entry }) => renderSlot(entry))}</div>;
            return (
              <div className="space-y-2">
                {[...groupsFor(date)].sort(([, a], [, b]) => a[0].interval.start - b[0].interval.start).map(([key, group]) => {
                  // A single slot at this time is shown as is: one tap books it.
                  if (group.length === 1) return renderSlot(group[0]);
                  const booked = group.some((entry) => entry.isMine);
                  const freeEntries = group.filter((entry) => entry.available);
                  const free = freeEntries.length;
                  // One tap books: with a single free slot there is nothing to choose, so the list
                  // opens only when there is a choice or a booking to look at.
                  const onlyFree = !booked && free === 1 ? freeEntries[0] : null;
                  const plural = new Intl.PluralRules(language).select(free);
                  const description = booked ? t("scheduleRecordedOnOne") : group.every((entry) => entry.past) ? t("schedulePast")
                    : t(plural === "one" ? "scheduleSlotsOne" : plural === "few" ? "scheduleSlotsFew" : "scheduleSlotsMany").replace("{count}", String(free));
                  return (
                    <button key={key} type="button" className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-border px-3 py-3 text-left text-sm transition-colors hover:bg-primary/10"
                      onClick={() => (onlyFree ? void book(onlyFree) : setOpenedGroup({ date, key }))}>
                      <span className="font-semibold tabular-nums">{group[0].formatted.timeRange}</span>
                      <span aria-hidden="true">·</span>
                      <span className={booked ? "text-green-700 dark:text-green-400" : "text-muted-foreground"}>{description}</span>
                      <ChevronRight className="ml-auto h-4 w-4" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            );
          }}
        </BuyerScheduleCalendar>
      )}
      <Dialog open={!!openedGroup && !!groupTime} onOpenChange={(open) => !open && setOpenedGroup(null)}>
        <DialogContent hideCloseButton className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl" aria-describedby={undefined}
          onOpenAutoFocus={(event) => event.preventDefault()}>
          <DialogTitle>{groupTime}</DialogTitle>
          <div className="space-y-2">{groupEntries.map(renderSlot)}</div>
        </DialogContent>
      </Dialog>
      <Dialog open={!!trialEndsProductId} onOpenChange={(open) => !open && setTrialEndsProductId(null)}>
        <DialogContent hideCloseButton className="w-[calc(100%-2rem)] max-w-sm gap-4 rounded-2xl">
          <DialogTitle className="sr-only">{t("trialAccessTitle")}</DialogTitle>
          <DialogDescription className="text-sm text-foreground">{t("trialEndsBeforeSlot")}</DialogDescription>
          <button
            type="button"
            onClick={() => {
              const productId = trialEndsProductId;
              setTrialEndsProductId(null);
              if (productId) navigate(`/checkout/${productId}`);
            }}
            className="h-11 w-full rounded-xl bg-[#FF6B00] text-sm font-semibold text-white transition-transform hover:scale-[1.02]"
          >
            {t("buy")}
          </button>
        </DialogContent>
      </Dialog>
      <BuyerSlotDetailsDialog slot={details} onClose={() => setDetails(null)} />
      <CancellationReasonDialog isOpen={!!bookingToCancel} onClose={() => setBookingToCancel(null)} onConfirm={handleCancelBooking} isPending={cancelBooking.isPending} />
      <MoveLessonDialog target={moveTarget} creds={studentCreds()} onClose={() => setMoveTarget(null)} onMoved={() => Promise.all([
        queryClient.invalidateQueries({ queryKey: ["simple-bookings"] }),
        queryClient.invalidateQueries({ queryKey: ["buyer-calendar-slots"] }),
      ])} />
      <RejectRescheduleDialog isOpen={!!rejectingRequestId} onClose={() => setRejectingRequestId(null)} onConfirm={(comment) => {
        if (rejectingRequestId) rejectIncomingReschedule.mutate({ requestId: rejectingRequestId, comment });
      }} isPending={rejectIncomingReschedule.isPending} />
    </div>
  );
};

export default ScheduleTab;

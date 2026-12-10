import { useState, useMemo, useEffect } from "react";
import { useSimplePurchases, useSimpleSchedules, useSimpleTimeSlots, useSimpleBookings, useCreateSimpleBooking, useCancelSimpleBooking, useAllBookingsForSchedule } from "@/hooks/useSimplePurchases";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTimezone } from "@/contexts/TimezoneContext";
import { Calendar, Check, Loader2, X, GraduationCap } from "lucide-react";
import { format, parseISO } from "date-fns";
import { enUS, kk, ru } from "date-fns/locale";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { studentCreds, invokeApi } from "@/lib/sessionApi";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import CancellationReasonDialog from "@/components/CancellationReasonDialog";
import MoveLessonDialog, { type MoveLessonTarget } from "@/components/schedule/MoveLessonDialog";
import LessonCard from "@/components/schedule/LessonCard";
import BuyerScheduleCalendar from "@/components/schedule/BuyerScheduleCalendar";
import { fromInstant, slotInterval } from "../../../supabase/functions/_shared/lessonMove";
import RejectRescheduleDialog from "@/components/RejectRescheduleDialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface Teacher {
  id: string;
  name: string;
}

type LessonBooking = {
  booked_count?: number;
  time_slot?: { max_participants?: number | null } | null;
  schedule?: { event_type?: string | null; max_participants?: number | null } | null;
};

function lessonCapacity(booking: LessonBooking): number {
  const slotMax = booking.time_slot?.max_participants;
  if (slotMax != null) return slotMax;
  return booking.schedule?.event_type === "group" ? (booking.schedule.max_participants ?? 1) : 1;
}

const ScheduleTab = () => {
  const { data: purchases, isLoading: purchasesLoading } = useSimplePurchases();
  const { data: schedules, isLoading: schedulesLoading } = useSimpleSchedules();
  const { data: bookings, isLoading: bookingsLoading } = useSimpleBookings();
  const { t, language } = useLanguage();
  const { timezone, formatSlotTime, convertSlotToUser } = useTimezone();
  const { user } = useSimpleAuth();
  const createBooking = useCreateSimpleBooking();
  const cancelBooking = useCancelSimpleBooking();
  const queryClient = useQueryClient();

  const cancelRescheduleRequest = useMutation({
    mutationFn: async (requestId: string) => {
      await invokeApi("manage-bookings", {
        action: "cancel_reschedule_request",
        ...studentCreds(),
        requestId,
      });
    },
    onSuccess: () => {
      toast.success(language === "ru" ? "Запрос отменён" : "Сұраныс болдырмалды");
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
  
  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(null);
  const [bookingToCancel, setBookingToCancel] = useState<string | null>(null);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [selectedTeacherId, setSelectedTeacherId] = useState<string | null>(null);
  const [canChooseTeacher, setCanChooseTeacher] = useState(false);
  const [rejectingRequestId, setRejectingRequestId] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState<MoveLessonTarget | null>(null);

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
      toast.success(language === "ru" ? "Перенос подтверждён" : "Ауыстыру расталды");
    },
    onError: () => {
      toast.error(language === "ru" ? "Ошибка при подтверждении" : "Растау қатесі");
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
      toast.success(language === "ru" ? "Запрос отклонён" : "Сұраныс қабылданбады");
    },
    onError: () => {
      toast.error(language === "ru" ? "Ошибка" : "Қате");
    },
  });


  const { data: rawTimeSlots, isLoading: timeSlotsLoading } = useSimpleTimeSlots(selectedScheduleId || undefined);

  const timeSlots = useMemo(() => {
    if (!rawTimeSlots) return [];
    if (timezone.offset === 5) return rawTimeSlots;
    return rawTimeSlots.map((slot) => {
      const startConv = convertSlotToUser(slot.date, slot.start_time);
      const endConv = convertSlotToUser(slot.date, slot.end_time);
      return {
        ...slot,
        date: startConv.date,
        start_time: `${startConv.time}:00`,
        end_time: `${endConv.time}:00`,
      };
    });
  }, [rawTimeSlots, timezone.offset, convertSlotToUser]);
  const { data: allBookingsForSchedule } = useAllBookingsForSchedule(selectedScheduleId || undefined);
  
  // Получить текущий выбранный schedule для проверки event_type
  const selectedSchedule = schedules?.find(s => s.id === selectedScheduleId);

  // Загрузить учителей для продуктов с can_choose_teacher
  useEffect(() => {
    const loadTeachers = async () => {
      if (!purchases || purchases.length === 0) return;
      
      console.log("ScheduleTab: Loading teachers for purchases:", purchases);
      
      // Проверяем, есть ли покупки с can_choose_teacher
      const purchaseWithChoice = purchases.find(p => p.can_choose_teacher);
      setCanChooseTeacher(!!purchaseWithChoice);
      
      if (!purchaseWithChoice) {
        // Если нельзя выбирать учителя, используем assigned_teacher_id
        const assignedTeacherId = purchases.find(p => p.assigned_teacher_id)?.assigned_teacher_id;
        console.log("ScheduleTab: No choice mode, assigned_teacher_id:", assignedTeacherId);
        if (assignedTeacherId) {
          setSelectedTeacherId(assignedTeacherId);
        }
        return;
      }
      
      // Загружаем всех учителей для продуктов
      const productIds = [...new Set(purchases.map(p => p.product_id))];
      const teacherRecords: { teacher_name: string }[] = [];
      for (const productId of productIds) {
        const data = await invokeApi<{ teachers: { teacher_name: string }[] }>("catalog", {
          action: "list_teachers",
          productId,
        });
        teacherRecords.push(...(data.teachers ?? []));
      }
      
      if (teacherRecords.length > 0) {
        const teacherNames = new Set(teacherRecords.map(t => t.teacher_name));
        const teacherIds = [...new Set((schedules || []).map(s => s.teacher_id).filter(Boolean))] as string[];
        if (teacherIds.length) {
          const usersData = await invokeApi<{ users: { id: string; name: string }[] }>("manage-products", {
            action: "list_users_by_ids",
            ...studentCreds(),
            ids: teacherIds,
          });
          const teacherUsers = (usersData.users ?? []).filter((u) => teacherNames.has(u.name));
          console.log("ScheduleTab: Found teachers:", teacherUsers);
          setTeachers(teacherUsers.map(u => ({ id: u.id, name: u.name })));
        }
      }
    };
    
    loadTeachers();
  }, [purchases, schedules]);

  // Фильтруем schedules по выбранному учителю
  const filteredSchedules = useMemo(() => {
    if (!schedules) return [];
    
    console.log("ScheduleTab: Filtering schedules. selectedTeacherId:", selectedTeacherId, "canChooseTeacher:", canChooseTeacher);
    console.log("ScheduleTab: All schedules:", schedules);
    
    // Если назначен конкретный учитель - показываем только его расписания
    if (selectedTeacherId) {
      const filtered = schedules.filter(s => s.teacher_id === selectedTeacherId);
      console.log("ScheduleTab: Filtered by assigned teacher:", filtered);
      return filtered;
    }
    
    // Если можно выбирать учителя - показываем ВСЕ расписания (всех учителей)
    if (canChooseTeacher) {
      console.log("ScheduleTab: canChooseTeacher=true, showing all teacher schedules:", schedules);
      return schedules;
    }
    
    // Если нельзя выбирать и нет назначенного учителя - сначала ищем расписания автора (без teacher_id)
    const authorSchedules = schedules.filter(s => !s.teacher_id);
    console.log("ScheduleTab: Author schedules (no teacher_id):", authorSchedules);
    
    // Если расписаний автора нет, но есть расписания учителей — показываем ВСЕ расписания
    // (это случай когда автор создал ссылку без параметра учителя, но расписания ведут учителя)
    if (authorSchedules.length === 0 && schedules.length > 0) {
      console.log("ScheduleTab: No author schedules found, showing all schedules as fallback");
      return schedules;
    }
    
    return authorSchedules;
  }, [schedules, selectedTeacherId, canChooseTeacher]);

  useEffect(() => {
    if (filteredSchedules.length > 0) {
      if (!selectedScheduleId || !filteredSchedules.some(s => s.id === selectedScheduleId)) {
        setSelectedScheduleId(filteredSchedules[0].id);
      }
    }
  }, [filteredSchedules, selectedScheduleId]);

  const handleBookSlot = async (slotId: string) => {
    if (!selectedScheduleId) return;
    
    try {
      await createBooking.mutateAsync({
        timeSlotId: slotId,
        scheduleId: selectedScheduleId,
      });
      toast.success(t("bookingConfirmed"));
    } catch (error) {
      toast.error(t("bookingFailed"));
    }
  };

  const handleCancelBooking = async (reasons: string[], comment: string) => {
    if (!bookingToCancel) return;
    try {
      await cancelBooking.mutateAsync({ 
        bookingId: bookingToCancel,
        reasons,
        comment 
      });
      toast.success(t("bookingCancelled"));
    } catch (error) {
      toast.error(t("cancelFailed"));
    } finally {
      setBookingToCancel(null);
    }
  };

  const isLoading = purchasesLoading || schedulesLoading || bookingsLoading;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!purchases || purchases.length === 0) {
    return (
      <div className="space-y-6">
        <h2 className="text-lg font-semibold text-foreground">{t("schedule")}</h2>
        <div className="text-center py-12">
          <Calendar className="w-12 h-12 text-muted-foreground/50 mx-auto mb-3" />
          <p className="text-muted-foreground">{t("noPurchasedProducts")}</p>
        </div>
      </div>
    );
  }

  const showScheduleId = selectedScheduleId && filteredSchedules.some((schedule) => schedule.id === selectedScheduleId);
  const locale = { en: enUS, kk, ru }[language];
  const now = Math.floor(Date.now() / 60000);
  const today = parseISO(fromInstant(now, Math.round(timezone.offset * 60)).date);
  const mySlotIds = new Set(bookings?.map((booking) => booking.time_slot_id));
  const slotFill = new Map<string, number>();
  for (const booking of allBookingsForSchedule ?? []) {
    slotFill.set(booking.time_slot_id, (slotFill.get(booking.time_slot_id) ?? 0) + 1);
  }

  type CalendarEntry = {
    id: string;
    start: string;
    booked: number;
    capacity: number;
    tone: "free" | "partial" | "full";
    card: JSX.Element;
  };
  const entriesByDate = new Map<string, CalendarEntry[]>();
  function addEntry(date: string, entry: Omit<CalendarEntry, "tone">) {
    const tone = entry.booked === 0 ? "free" : entry.booked >= entry.capacity ? "full" : "partial";
    const entries = entriesByDate.get(date) ?? [];
    entries.push({ ...entry, tone });
    entriesByDate.set(date, entries);
  }

  for (const booking of bookings ?? []) {
    const slot = booking.time_slot;
    if (!slot) continue;
    const capacity = lessonCapacity(booking);
    const booked = Math.max(booking.booked_count ?? 1, 1);
    const formatted = formatSlotTime(slot.date, slot.start_time, slot.end_time);
    const future = slotInterval(slot.date, slot.start_time, slot.end_time).start > now;
    addEntry(formatted.date, {
      id: slot.id,
      start: formatted.startTime,
      booked,
      capacity,
      card: (
        <div>
          <LessonCard
            timeLabel={formatted.timeRange}
            title={booking.product?.title || booking.schedule?.title}
            isGroup={capacity > 1}
            capacity={capacity}
            bookedCount={booked}
            hasLink={!!slot.lesson_link}
            linkDisabled={!slot.lesson_link}
            onLink={() => {
              if (slot.lesson_link) window.open(slot.lesson_link, "_blank", "noopener,noreferrer");
            }}
            onMove={capacity <= 1 && future ? () => setMoveTarget({
              bookingId: booking.id,
              date: slot.date,
              startTime: slot.start_time,
              endTime: slot.end_time,
            }) : undefined}
            onDelete={future ? () => setBookingToCancel(booking.id) : undefined}
            deleteLabel={t("scheduleCancelBooking")}
          />
          {(() => {
            const pendingReq = pendingReschedules.find(r => r.booking_id === booking.id);
            if (!pendingReq) return null;

            const isFromTeacherOrCreator = pendingReq.requested_by === "creator" || pendingReq.requested_by === "teacher";

            if (isFromTeacherOrCreator) {
              // Incoming request from creator/teacher — show approve/reject
              return (
                <div className="mt-2 p-3 rounded-lg border border-orange-300 bg-orange-50 dark:bg-orange-950/30 dark:border-orange-700 space-y-2">
                  <div className="text-orange-600 dark:text-orange-400 text-sm font-medium">
                    {language === "ru"
                      ? `Преподаватель просит перенести на ${format(parseISO(pendingReq.new_date), "d MMM", { locale })} ${pendingReq.new_time?.slice(0, 5)}`
                      : `Мұғалім ${format(parseISO(pendingReq.new_date), "d MMM", { locale })} ${pendingReq.new_time?.slice(0, 5)} уақытына ауыстыруды сұрайды`}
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
                        <><Check className="w-3.5 h-3.5 mr-1" />{language === "ru" ? "Подтвердить" : "Растау"}</>
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setRejectingRequestId(pendingReq.id)}
                      disabled={approveIncomingReschedule.isPending || rejectIncomingReschedule.isPending}
                      className="h-7 text-xs px-3 text-destructive border-destructive/30"
                    >
                      <X className="w-3.5 h-3.5 mr-1" />{language === "ru" ? "Отклонить" : "Қабылдамау"}
                    </Button>
                  </div>
                </div>
              );
            }

            // Student's own outgoing request — show pending status
            return (
              <div className="mt-2 flex items-center gap-2">
                <span className="text-orange-500 text-sm font-medium">
                  {language === "ru"
                    ? `Ожидание подтверждения переноса на ${pendingReq.new_time?.slice(0, 5)}`
                    : `Ауыстыруды растауды күтуде: ${pendingReq.new_time?.slice(0, 5)}`}
                </span>
                <button
                  onClick={() => cancelRescheduleRequest.mutate(pendingReq.id)}
                  disabled={cancelRescheduleRequest.isPending}
                  className="text-orange-500 hover:text-destructive transition-colors p-0.5 rounded-full hover:bg-muted"
                  title={language === "ru" ? "Отменить запрос" : "Сұранысты болдырмау"}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })()}
        </div>
      ),
    });
  }

  if (showScheduleId) {
    for (const slot of timeSlots) {
      if (mySlotIds.has(slot.id)) continue;
      const capacity = slot.max_participants ?? (selectedSchedule?.event_type === "group" ? selectedSchedule.max_participants || 1 : 1);
      const booked = slotFill.get(slot.id) ?? 0;
      const start = slot.start_time.slice(0, 5);
      const end = slot.end_time.slice(0, 5);
      const available = !!slot.is_available && booked < capacity &&
        slotInterval(slot.date, start, end, Math.round(timezone.offset * 60)).start > now &&
        !!allBookingsForSchedule;
      addEntry(slot.date, {
        id: slot.id,
        start,
        booked,
        capacity,
        card: (
          <LessonCard
            timeLabel={`${start} – ${end}`}
            isGroup={capacity > 1}
            capacity={capacity}
            bookedCount={booked}
            action={available ? (
              <Button type="button" size="sm" variant="outline" disabled={createBooking.isPending} onClick={() => void handleBookSlot(slot.id)}>
                {t("scheduleBook")}
              </Button>
            ) : undefined}
          />
        ),
      });
    }
  }

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold text-foreground">{t("schedule")}</h2>

      {/* Выбор учителя - если можно выбирать */}
      {canChooseTeacher && teachers.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <GraduationCap className="w-4 h-4" />
            <span>{t("selectTeacher")}</span>
          </div>
          <Select
            value={selectedTeacherId || "all"}
            onValueChange={(value) => setSelectedTeacherId(value === "all" ? null : value)}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder={t("selectTeacher")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("allTeachers")}</SelectItem>
              {teachers.map((teacher) => (
                <SelectItem key={teacher.id} value={teacher.id}>
                  {teacher.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {filteredSchedules.length === 0 && !bookings?.length ? (
        <div className="text-center py-8">
          <Calendar className="w-12 h-12 text-muted-foreground/50 mx-auto mb-3" />
          <p className="text-muted-foreground">{t("noSchedules")}</p>
          <p className="text-sm text-muted-foreground mt-1">{t("noSchedulesEnabled")}</p>
        </div>
      ) : (
        <>
          {/* Schedule Selection if more than 1 */}
          {filteredSchedules.length > 1 && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-3">
                {filteredSchedules.map((schedule) => (
                  <button
                    key={schedule.id}
                    onClick={() => setSelectedScheduleId(schedule.id)}
                    className={`p-4 rounded-xl border-2 text-left transition-all ${
                      selectedScheduleId === schedule.id
                        ? "border-primary bg-primary/5"
                        : "border-border hover:border-primary/50"
                    }`}
                  >
                    <h3 className="font-medium text-foreground text-sm">
                      {schedule.title && schedule.title !== "Расписание" && schedule.title !== "Кесте"
                        ? schedule.title
                        : (schedule.product_title || schedule.title)}
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {schedule.teacher_name || t("author")}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <BuyerScheduleCalendar today={today} entriesByDate={entriesByDate}>
            {(date) => {
              const entries = entriesByDate.get(date);
              if (timeSlotsLoading && !entries?.length) {
                return <Loader2 aria-label={t("loading")} className="mx-auto my-4 h-6 w-6 animate-spin text-primary" />;
              }
              if (!entries?.length) {
                return <p className="py-4 text-center text-sm text-muted-foreground">{t("noSlotsAvailable")}</p>;
              }
              return (
                <div className="grid gap-2 xl:grid-cols-2">
                  {entries.sort((a, b) => a.start.localeCompare(b.start)).map(({ id, card }) => (
                    <div key={id}>{card}</div>
                  ))}
                </div>
              );
            }}
          </BuyerScheduleCalendar>
        </>
      )}

      {/* Confirm Cancel Dialog with Reasons */}
      <CancellationReasonDialog
        isOpen={!!bookingToCancel}
        onClose={() => setBookingToCancel(null)}
        onConfirm={handleCancelBooking}
        isPending={cancelBooking.isPending}
      />

      <MoveLessonDialog
        target={moveTarget}
        creds={studentCreds()}
        onClose={() => setMoveTarget(null)}
        onMoved={() => {
          queryClient.invalidateQueries({ queryKey: ["simple-bookings"] });
          queryClient.invalidateQueries({ queryKey: ["simple-time-slots"] });
          queryClient.invalidateQueries({ queryKey: ["all-bookings-schedule"] });
        }}
      />

      {/* Reject Incoming Reschedule Dialog */}
      <RejectRescheduleDialog
        isOpen={!!rejectingRequestId}
        onClose={() => setRejectingRequestId(null)}
        onConfirm={(comment) => {
          if (!rejectingRequestId) return;
          rejectIncomingReschedule.mutate({ requestId: rejectingRequestId, comment });
        }}
        isPending={rejectIncomingReschedule.isPending}
      />
    </div>
  );
};

export default ScheduleTab;

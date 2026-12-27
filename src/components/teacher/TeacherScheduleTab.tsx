import { useState, useMemo, useEffect, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useIsMobile } from "@/hooks/use-mobile";
import { Loader2, Calendar, ChevronLeft, ChevronRight, Plus, Trash2, Users, User, Clock, Pencil, UserPlus, Link, Copy, X, Settings2, Sun, Moon, Video, Sparkles } from "lucide-react";
import CancellationReasonDialog from "@/components/CancellationReasonDialog";
import RescheduleSlotDialog from "@/components/RescheduleSlotDialog";
import EditSlotTimeDialog from "@/components/EditSlotTimeDialog";
import ProductSwitcher from "../creator/ProductSwitcher";
import SlotCreationWizard from "@/components/schedule/SlotCreationWizard";
import SlotDetailsDialog from "@/components/schedule/SlotDetailsDialog";
import LessonCard from "@/components/schedule/LessonCard";
import MoveLessonDialog, { type MoveLessonTarget } from "@/components/schedule/MoveLessonDialog";
import { cn } from "@/lib/utils";
import { calendarDayClass, calendarDayNumberClass } from "@/components/schedule/calendarDay";
import { lessonDot } from "@/components/schedule/lessonTone";
import { useScheduleNow } from "@/hooks/useScheduleNow";
import { slotInterval } from "../../../supabase/functions/_shared/lessonMove";
import DayDots from "@/components/schedule/DayDots";
import { isOverlayClick } from "@/components/schedule/outsideClick";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTimezone } from "@/contexts/TimezoneContext";
import { convertUserTimeToSlotTime } from "@/lib/timezones";
import { changedSlotSettings, getLessonCycleMinutes, sendSlotsDroppingMissingColumns } from "@/lib/timeSlots";
import { studentCreds, invokeApi } from "@/lib/sessionApi";
import { safeHref } from "@/lib/safeLink";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { 
  format, 
  addDays, 
  startOfWeek, 
  endOfWeek, 
  startOfMonth, 
  endOfMonth, 
  eachDayOfInterval, 
  addMonths, 
  isSameMonth, 
  isSameDay, 
  isToday, 
  parse, 
  parseISO 
} from "date-fns";
import { enUS, kk, ru } from "date-fns/locale";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type EventType = "group" | "individual";

interface TeacherScheduleTabProps {
  teacherName: string;
  productIds: string[];
}

interface Schedule {
  id: string;
  product_id: string;
  title: string;
  event_type: EventType;
  max_participants: number | null;
  teacher_id: string | null;
  product?: { title: string };
}

interface TimeSlot {
  id: string;
  schedule_id: string;
  date: string;
  start_time: string;
  end_time: string;
  is_available: boolean;
  max_participants?: number | null;
  lesson_link?: string | null;
  title?: string | null;
  description?: string | null;
  image_url?: string | null;
  slot_group_id?: string | null;
  location?: string | null;
}

interface Booking {
  id: string;
  time_slot_id: string;
  simple_user_id: string;
  user?: { name: string; phone?: string | null };
}

// Slots shown right after «Готово», before the server has given them an id.
const UNSAVED = "unsaved-";

const TeacherScheduleTab = ({ teacherName, productIds }: TeacherScheduleTabProps) => {
  const { t, language } = useLanguage();
  const tr = (ruText: string, kkText: string, enText: string) =>
    language === "kk" ? kkText : language === "en" ? enText : ruText;
  const dateLocale = { en: enUS, kk, ru }[language];
  const { timezone, convertSlotToUser, formatSlotTime } = useTimezone();
  const scheduleNow = useScheduleNow();
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();

  const [viewMode, setViewMode] = useState<"week" | "month">("week");
  const [currentWeekStart, setCurrentWeekStart] = useState<Date>(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [currentMonth, setCurrentMonth] = useState<Date>(() => startOfMonth(new Date()));
  const [selectedDate, setSelectedDate] = useState<Date | null>(new Date());
  const dayBookingsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedDate || viewMode !== "week") return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      // A dialog, a confirmation or a popover handles its own clicks.
      if (isOverlayClick(target)) return;

      if (dayBookingsRef.current && dayBookingsRef.current.contains(target)) {
        return;
      }

      if (target.closest('[data-week-day-button]')) {
        return;
      }

      setSelectedDate(null);
    };

    // Capture phase: runs before a dialog closes on the same pointerdown, so a click outside an
    // open window (e.g. «Перенести урок») is still seen as the window's click and keeps the day.
    document.addEventListener("pointerdown", handlePointerDown, true);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
    };
  }, [selectedDate, viewMode]);
  const [isDayScheduleDialogOpen, setIsDayScheduleDialogOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [isAddingSchedule, setIsAddingSchedule] = useState(false);
  const [isAddingSlots, setIsAddingSlots] = useState(false);
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [editingSlotDetails, setEditingSlotDetails] = useState<TimeSlot | null>(null);
  const [expandedSlotId, setExpandedSlotId] = useState<string | null>(null);
  const [isManagingSlots, setIsManagingSlots] = useState(false);
  const [manageTab, setManageTab] = useState<"edit" | "reschedule" | "delete">("edit");
  const [manageRescheduleFromDate, setManageRescheduleFromDate] = useState("");
  const [manageRescheduleToDate, setManageRescheduleToDate] = useState("");
  const [quickAddSlotHour, setQuickAddSlotHour] = useState<number | null>(null);
  const [quickAddParticipants, setQuickAddParticipants] = useState("1");
  const [quickAddLessonLink, setQuickAddLessonLink] = useState("");
  const [selectedScheduleForSlots, setSelectedScheduleForSlots] = useState<Schedule | null>(null);
  const [deletingSchedule, setDeletingSchedule] = useState<Schedule | null>(null);
  const [cancelingBooking, setCancelingBooking] = useState<Booking | null>(null);
  const [deletingSlot, setDeletingSlot] = useState<TimeSlot | null>(null);
  const [isDeletingSlots, setIsDeletingSlots] = useState(false);
  const [isDeletingSchedule, setIsDeletingSchedule] = useState(false);
  const [selectedScheduleForDelete, setSelectedScheduleForDelete] = useState<Schedule | null>(null);
  const [slotsToDeleteDates, setSlotsToDeleteDates] = useState<string[]>([]);
  const [availableDatesForDelete, setAvailableDatesForDelete] = useState<string[]>([]);
  const [confirmDeleteSlots, setConfirmDeleteSlots] = useState(false);
  const [confirmDeleteSchedule, setConfirmDeleteSchedule] = useState(false);
  const [teacherId, setTeacherId] = useState<string | null>(null);
  const [editingSchedule, setEditingSchedule] = useState<Schedule | null>(null);
  const [editScheduleTitle, setEditScheduleTitle] = useState("");
  const [deletingSlotWithBookings, setDeletingSlotWithBookings] = useState<TimeSlot | null>(null);
  const [expandingSlot, setExpandingSlot] = useState<{ slot: TimeSlot; schedule: Schedule } | null>(null);
  const [reschedulingSlot, setReschedulingSlot] = useState<{ slot: TimeSlot; schedule: Schedule } | null>(null);
  const [editingSlotTime, setEditingSlotTime] = useState<TimeSlot | null>(null);
  
  // Lesson link states
  const [isAddingLink, setIsAddingLink] = useState(false);
  const [selectedScheduleForLink, setSelectedScheduleForLink] = useState<Schedule | null>(null);
  const [slotsForLinkDates, setSlotsForLinkDates] = useState<string[]>([]);
  const [availableDatesForLink, setAvailableDatesForLink] = useState<string[]>([]);
  const [lessonLinkUrl, setLessonLinkUrl] = useState("");
  const [viewingLinkSlot, setViewingLinkSlot] = useState<TimeSlot | null>(null);
  const [moveTarget, setMoveTarget] = useState<MoveLessonTarget | null>(null);

  const [scheduleForm, setScheduleForm] = useState({
    title: "",
    productId: "",
    maxParticipants: "10",
  });

  const [slotsForm, setSlotsForm] = useState({
    startDate: format(new Date(), "yyyy-MM-dd"),
    endDate: format(addDays(new Date(), 7), "yyyy-MM-dd"),
    startTime: "09:00",
    endTime: "10:00",
    slotDuration: "60",
    breakDuration: "0",
    maxParticipants: "1",
  });

  useEffect(() => {
    const getOrCreateTeacherId = async () => {
      const data = await invokeApi<{ userId: string | null }>("manage-schedules", {
        action: "me",
        ...studentCreds(),
      });
      if (data.userId) setTeacherId(data.userId);
    };
    getOrCreateTeacherId();
  }, [teacherName]);

  // Fetch products info
  const { data: products = [] } = useQuery({
    queryKey: ["teacher-products-info", productIds],
    queryFn: async () => {
      if (!productIds.length) return [];
      const data = await invokeApi<{ products: { id: string; title: string }[] }>("manage-schedules", {
        action: "list_products",
        ...studentCreds(),
      });
      return (data.products ?? []).filter((p) => productIds.includes(p.id));
    },
    enabled: productIds.length > 0,
  });

  useEffect(() => {
    if (!selectedProductId && productIds.length > 0) {
      setSelectedProductId(productIds[0]);
    }
    if (selectedProductId && !productIds.includes(selectedProductId) && productIds.length > 0) {
      setSelectedProductId(productIds[0]);
    }
  }, [productIds, selectedProductId]);

  const activeProductIds = useMemo(() => selectedProductId ? [selectedProductId] : productIds, [selectedProductId, productIds]);

  // Fetch teacher's schedules only
  const { data: schedules = [], isLoading: schedulesLoading } = useQuery({
    queryKey: ["teacher-schedules-list", teacherId, activeProductIds],
    queryFn: async () => {
      if (!teacherId || !activeProductIds.length) return [];
      const data = await invokeApi<{ schedules: Schedule[] }>("manage-schedules", {
        action: "list_schedules",
        ...studentCreds(),
        productIds: activeProductIds,
      });
      return data.schedules ?? [];
    },
    enabled: !!teacherId && activeProductIds.length > 0,
  });

  const scheduleIds = useMemo(() => schedules.map(s => s.id), [schedules]);

  // Week bounds & days
  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => addDays(currentWeekStart, i));
  }, [currentWeekStart]);
  const weekEnd = useMemo(() => addDays(currentWeekStart, 6), [currentWeekStart]);

  // Month bounds & calendar days
  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const calendarStart = startOfWeek(monthStart, { weekStartsOn: 1 });
  const calendarEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
  const calendarDays = useMemo(() => eachDayOfInterval({ start: calendarStart, end: calendarEnd }), [calendarStart, calendarEnd]);

  const queryRange = useMemo(() => {
    if (viewMode === "week") {
      return {
        from: format(addDays(currentWeekStart, -14), "yyyy-MM-dd"),
        to: format(addDays(currentWeekStart, 90), "yyyy-MM-dd"),
      };
    } else {
      return {
        from: format(addDays(calendarStart, -14), "yyyy-MM-dd"),
        to: format(addDays(calendarEnd, 60), "yyyy-MM-dd"),
      };
    }
  }, [viewMode, currentWeekStart, calendarStart, calendarEnd]);

  // Fetch time slots for visible range
  const { data: timeSlots = [], isLoading: slotsLoading } = useQuery({
    queryKey: ["teacher-slots", scheduleIds, queryRange.from, queryRange.to],
    queryFn: async () => {
      if (!scheduleIds.length) return [];
      const data = await invokeApi<{ slots: TimeSlot[] }>("manage-schedules", {
        action: "list_slots",
        ...studentCreds(),
        scheduleIds,
        fromDate: queryRange.from,
        toDate: queryRange.to,
      });
      return data.slots ?? [];
    },
    enabled: scheduleIds.length > 0,
  });

  const userTimeSlots = useMemo(() => {
    return timeSlots.map((slot) => {
      const startConv = timezone.offset === 5 ? { date: slot.date, time: slot.start_time.slice(0, 5) } : convertSlotToUser(slot.date, slot.start_time);
      const endConv = timezone.offset === 5 ? { date: slot.date, time: slot.end_time.slice(0, 5) } : convertSlotToUser(slot.date, slot.end_time);
      const sched = schedules.find((s) => s.id === slot.schedule_id);
      return {
        ...slot,
        date: startConv.date,
        start_time: `${startConv.time}:00`,
        end_time: `${endConv.time}:00`,
        product_id: sched?.product_id || selectedProductId || undefined,
      };
    });
  }, [timeSlots, timezone.offset, convertSlotToUser, schedules, selectedProductId]);

  // Fetch bookings for time slots
  const slotIds = useMemo(() => timeSlots.map(s => s.id).filter((id) => !id.startsWith(UNSAVED)), [timeSlots]);
  const { data: bookings = [] } = useQuery({
    queryKey: ["teacher-bookings", slotIds],
    queryFn: async () => {
      if (!slotIds.length) return [];
      const data = await invokeApi<{ bookings: Booking[] }>("manage-schedules", {
        action: "list_bookings_for_slots",
        ...studentCreds(),
        slotIds,
      });
      return data.bookings ?? [];
    },
    enabled: slotIds.length > 0,
    // Keep the names on the cards while the list for a changed set of slots loads.
    placeholderData: (previous) => previous,
  });

  const invalidateSlotsAndBookings = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["teacher-slots"] }),
      queryClient.invalidateQueries({ queryKey: ["teacher-bookings"] }),
      queryClient.invalidateQueries({ queryKey: ["teacher-month-slots"] }),
      queryClient.invalidateQueries({ queryKey: ["teacher-month-bookings"] }),
      queryClient.invalidateQueries({ queryKey: ["teacher-week-slots"] }),
      queryClient.invalidateQueries({ queryKey: ["teacher-week-bookings"] }),
    ]);

  // Fetch pending outgoing reschedule requests (teacher -> student)
  const { data: outgoingReschedules = [] } = useQuery({
    queryKey: ["teacher-outgoing-reschedules", productIds],
    queryFn: async () => {
      if (!productIds.length) return [];
      const data = await invokeApi<{ requests: { id: string; booking_id: string; new_date: string; new_time: string; status: string }[] }>("manage-schedules", {
        action: "list_outgoing_reschedules",
        ...studentCreds(),
      });
      return data.requests ?? [];
    },
    enabled: productIds.length > 0,
  });

  const cancelOutgoingReschedule = useMutation({
    mutationFn: async (requestId: string) => {
      await invokeApi("manage-bookings", {
        action: "cancel_reschedule_request",
        ...studentCreds(),
        requestId,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["teacher-outgoing-reschedules"] });
      toast.success(tr("Запрос на перенос отменён", "Ауыстыру сұранысы жойылды", "Reschedule request cancelled"));
    },
  });

  // Create schedule mutation
  const createSchedule = useMutation({
    mutationFn: async () => {
      if (!teacherId) throw new Error("Teacher ID not found");
      
      const data = await invokeApi<{ schedule: Schedule }>("manage-schedules", {
        action: "create_schedule",
        ...studentCreds(),
        productId: scheduleForm.productId,
        title: scheduleForm.title,
        eventType: "individual",
        maxParticipants: null,
      });
      return data.schedule;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["teacher-schedules-list"] });
      toast.success(tr("Расписание создано!", "Кесте жасалды!", "Schedule created!"));
      setIsAddingSchedule(false);
      setScheduleForm({ title: "", productId: "", maxParticipants: "10" });
    },
    onError: (error: any) => {
      console.error("Schedule creation error:", error);
      toast.error(error?.message || (tr("Ошибка при создании", "Жасау кезінде қате", "Failed to create")));
    },
  });

  // Delete schedule mutation
  const deleteSchedule = useMutation({
    mutationFn: async (id: string) => {
      await invokeApi("manage-schedules", {
        action: "delete_schedule",
        ...studentCreds(),
        id,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["teacher-schedules-list"] });
      toast.success(tr("Расписание удалено!", "Кесте жойылды!", "Schedule deleted!"));
      setDeletingSchedule(null);
    },
    onError: () => toast.error(tr("Ошибка при удалении", "Жою кезінде қате", "Failed to delete")),
  });

  // Update schedule title mutation
  const updateScheduleTitle = useMutation({
    mutationFn: async ({ id, title }: { id: string; title: string }) => {
      await invokeApi("manage-schedules", {
        action: "update_schedule",
        ...studentCreds(),
        id,
        updates: { title },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["teacher-schedules-list"] });
      toast.success(tr("Название обновлено!", "Атауы жаңартылды!", "Title updated!"));
      setEditingSchedule(null);
      setEditScheduleTitle("");
    },
    onError: () => toast.error(tr("Ошибка при обновлении", "Жаңарту кезінде қате", "Failed to update")),
  });

  const ensureScheduleId = async (targetProductId?: string): Promise<string> => {
    const activeProductId = targetProductId || selectedProductId || productIds[0] || "";
    if (!activeProductId) throw new Error(tr("Продукт не найден", "Өнім табылмады", "Product not found"));

    const existingInState = schedules.find((s) => s.product_id === activeProductId);
    if (existingInState) return existingInState.id;

    try {
      const data = await invokeApi<{ schedules: Schedule[] }>("manage-schedules", {
        action: "list_schedules",
        ...studentCreds(),
        productIds: [activeProductId],
      });
      if (data?.schedules && data.schedules.length > 0) {
        return data.schedules[0].id;
      }
    } catch (e) {
      console.warn("Could not check existing schedules:", e);
    }

    const prod = products.find((p) => p.id === activeProductId);
    const data = await invokeApi<{ schedule: Schedule }>("manage-schedules", {
      action: "create_schedule",
      ...studentCreds(),
      productId: activeProductId,
      title: prod?.title || (tr("Расписание", "Кесте", "Schedule")),
      eventType: "individual",
      maxParticipants: null,
    });
    queryClient.invalidateQueries({ queryKey: ["teacher-schedules-list"] });
    return data.schedule.id;
  };

  // Create single slot mutation for a specific hour
  const createSingleSlot = useMutation({
    mutationFn: async ({ hour, participants, link }: { hour: number; participants: number; link?: string }) => {
      const scheduleId = schedules[0]?.id || (await ensureScheduleId());
      if (!selectedDate) throw new Error("No date selected");
      const dateStr = format(selectedDate, "yyyy-MM-dd");
      const startH = String(hour).padStart(2, "0");
      const startTime = `${startH}:00:00`;
      const endHour = (hour + 1) % 24;
      const endTime = `${String(endHour).padStart(2, "0")}:00:00`;

      // Strictly allow only 1 slot per time interval
      const alreadyExists = timeSlots.some(
        (s) => s.date === dateStr && parseInt(s.start_time.split(":")[0], 10) === hour
      );
      if (alreadyExists) {
        throw new Error(tr("На это время уже есть слот!", "Бұл уақытқа слот бар!", "There is already a slot at this time!"));
      }

      await invokeApi("manage-schedules", {
        action: "create_slots",
        ...studentCreds(),
        slots: [{
          schedule_id: scheduleId,
          date: dateStr,
          start_time: startTime,
          end_time: endTime,
          is_available: true,
          max_participants: participants,
        }],
        scheduleId,
      });

      if (link?.trim()) {
        await invokeApi("manage-schedules", {
          action: "set_lesson_link",
          ...studentCreds(),
          scheduleId,
          dates: [dateStr],
          link: link.trim(),
        });
      }
    },
    onSuccess: () => {
      invalidateSlotsAndBookings();
      queryClient.invalidateQueries({ queryKey: ["teacher-schedules-list"] });
      toast.success(tr("Слот создан!", "Слот жасалды!", "Slot created!"));
      setQuickAddSlotHour(null);
      setQuickAddParticipants("1");
      setQuickAddLessonLink("");
    },
    onError: (error: any) => {
      toast.error(error?.message || (tr("Ошибка при создании слота", "Слот жасау кезінде қате", "Failed to create slot")));
    },
  });

  // Create time slots mutation
  const createTimeSlots = useMutation({
    mutationFn: async () => {
      const scheduleId = selectedScheduleForSlots?.id || (await ensureScheduleId());
      
      const startDate = new Date(slotsForm.startDate);
      const endDate = new Date(slotsForm.endDate);
      const duration = Number(slotsForm.slotDuration);
      const breakTime = Number(slotsForm.breakDuration);
      const participants = Math.max(1, parseInt(slotsForm.maxParticipants, 10) || 1);
      
      const slots: Omit<TimeSlot, "id">[] = [];
      
      let currentDate = startDate;
      while (currentDate <= endDate) {
        const dateStr = format(currentDate, "yyyy-MM-dd");
        let currentTime = parse(slotsForm.startTime, "HH:mm", new Date());
        const dayEndTime = parse(slotsForm.endTime, "HH:mm", new Date());
        
        while (currentTime < dayEndTime) {
          const slotStart = format(currentTime, "HH:mm:ss");
          currentTime = new Date(currentTime.getTime() + duration * 60000);
          if (currentTime > dayEndTime) break;
          const slotEnd = format(currentTime, "HH:mm:ss");
          
          const exists = timeSlots.some(
            (s) => s.date === dateStr && parseInt(s.start_time.split(":")[0], 10) === parseInt(slotStart.split(":")[0], 10)
          );
          if (!exists) {
            slots.push({
              schedule_id: scheduleId,
              date: dateStr,
              start_time: slotStart,
              end_time: slotEnd,
              is_available: true,
              max_participants: participants,
            });
          }
          
          if (breakTime > 0) {
            currentTime = new Date(currentTime.getTime() + breakTime * 60000);
          }
        }
        
        currentDate = addDays(currentDate, 1);
      }

      if (slots.length === 0) {
        throw new Error(tr("На выбранное время слоты уже существуют", "Таңдалған уақытқа слоттар бар", "Slots already exist at the selected time"));
      }

      await invokeApi("manage-schedules", {
        action: "create_slots",
        ...studentCreds(),
        slots,
        scheduleId: scheduleId,
      });
      return slots.length;
    },
    onSuccess: (count) => {
      invalidateSlotsAndBookings();
      queryClient.invalidateQueries({ queryKey: ["teacher-schedules-list"] });
      toast.success(tr(`Создано ${count} слотов!`, `${count} слот жасалды!`, `${count} slots created!`));
      setIsAddingSlots(false);
      setSelectedScheduleForSlots(null);
    },
    onError: (error) => {
      console.error("Slot creation error:", error);
      toast.error(tr("Ошибка при создании слотов", "Слоттарды жасау кезінде қате", "Failed to create slots"));
    },
  });

  // Cancel booking mutation using shared hook
  const teacherCancelBooking = useMutation({
    mutationFn: async ({ bookingId, cancelledBy, reasons, comment }: {
      bookingId: string;
      cancelledBy: "creator" | "teacher";
      reasons?: string[];
      comment?: string;
    }) => {
      await invokeApi("manage-bookings", {
        action: "cancel",
        ...studentCreds(),
        bookingId,
        cancelledBy,
        reasons,
        comment,
      });
    },
    onSuccess: () => {
      invalidateSlotsAndBookings();
    },
  });
  const rescheduleRequestMutation = useMutation({
    mutationFn: async ({
      slotId,
      scheduleId,
      newDate,
      newStartTime,
      newEndTime,
      reasons,
      comment,
      teacherId: tid,
    }: {
      slotId: string;
      scheduleId: string;
      newDate: string;
      newStartTime: string;
      newEndTime: string;
      reasons: string[];
      comment: string;
      requestedBy: "creator" | "teacher";
      teacherId?: string | null;
    }) => {
      await invokeApi("manage-bookings", {
        action: "create_reschedule_request",
        ...studentCreds(),
        slotId,
        scheduleId,
        newDate,
        newStartTime,
        newEndTime,
        reasons,
        comment,
        teacherId: tid,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["teacher-outgoing-reschedules"] });
      invalidateSlotsAndBookings();
    },
  });
  const editSlotTimeMutation = useMutation({
    mutationFn: async ({
      slotId,
      newStartTime,
      newEndTime,
      maxParticipants,
    }: {
      slotId: string;
      newStartTime: string;
      newEndTime: string;
      maxParticipants?: number;
    }) => {
      await invokeApi("manage-schedules", {
        action: "update_slot",
        ...studentCreds(),
        slotId,
        updates: {
          start_time: newStartTime,
          end_time: newEndTime,
          ...(maxParticipants !== undefined ? { max_participants: maxParticipants } : {}),
        },
      });
    },
    onSuccess: () => {
      invalidateSlotsAndBookings();
    },
  });

  const handleCancelBookingWithReason = async (reasons: string[], comment: string) => {
    if (!cancelingBooking) return;
    try {
      await teacherCancelBooking.mutateAsync({
        bookingId: cancelingBooking.id,
        cancelledBy: "teacher",
        reasons,
        comment,
      });
      toast.success(tr("Запись отменена!", "Жазба бас тартылды!", "Booking canceled!"));
      setCancelingBooking(null);
    } catch {
      toast.error(tr("Ошибка при отмене", "Бас тарту кезінде қате", "Failed to cancel"));
    }
  };

  // Delete time slot mutation
  const deleteTimeSlot = useMutation({
    mutationFn: async (slotId: string) => {
      await invokeApi("manage-schedules", {
        action: "delete_slot",
        ...studentCreds(),
        slotId,
      });
    },
    onSuccess: () => {
      invalidateSlotsAndBookings();
      toast.success(tr("Слот удалён!", "Слот жойылды!", "Slot deleted!"));
      setDeletingSlot(null);
    },
    onError: () => toast.error(tr("Ошибка при удалении", "Жою кезінде қате", "Failed to delete")),
  });

  // Delete time slot with bookings (force delete)
  const deleteSlotWithBookings = useMutation({
    mutationFn: async ({ slotId, reasons, comment }: { slotId: string; reasons: string[]; comment: string }) => {
      await invokeApi("manage-schedules", {
        action: "delete_slot_with_bookings",
        ...studentCreds(),
        slotId,
        reasons,
        comment,
      });
    },
    onSuccess: () => {
      invalidateSlotsAndBookings();
      toast.success(tr("Слот и записи удалены!", "Слот пен жазбалар жойылды!", "Slot and bookings deleted!"));
      setDeletingSlotWithBookings(null);
    },
    onError: () => toast.error(tr("Ошибка при удалении", "Жою кезінде қате", "Failed to delete")),
  });

  // Expand slot (increase max_participants for specific slot)
  const expandSlot = useMutation({
    mutationFn: async ({ slot, schedule }: { slot: TimeSlot; schedule: Schedule }) => {
      // Get current max for this slot (use slot override or schedule default)
      const currentMax = slot.max_participants ?? schedule.max_participants ?? 1;
      const newMax = currentMax + 1;
      await invokeApi("manage-schedules", {
        action: "update_slot",
        ...studentCreds(),
        slotId: slot.id,
        updates: { max_participants: newMax },
      });
      return newMax;
    },
    onSuccess: (newMax) => {
      invalidateSlotsAndBookings();
      toast.success(tr(`Слот расширен до ${newMax} мест!`, `Слот ${newMax} орынға дейін кеңейтілді!`, `Slot expanded to ${newMax} spots!`));
      setExpandingSlot(null);
    },
    onError: () => toast.error(tr("Ошибка при расширении", "Кеңейту кезінде қате", "Failed to expand")),
  });

  // Delete multiple time slots mutation
  const deleteMultipleSlots = useMutation({
    mutationFn: async ({ scheduleId, dates }: { scheduleId: string; dates: string[] | "all" }) => {
      await invokeApi("manage-schedules", {
        action: "delete_slots",
        ...studentCreds(),
        scheduleId,
        dates,
      });
    },
    onSuccess: () => {
      invalidateSlotsAndBookings();
      toast.success(tr("Слоты удалены!", "Слоттар жойылды!", "Slots deleted!"));
      setIsDeletingSlots(false);
      setSelectedScheduleForDelete(null);
      setSlotsToDeleteDates([]);
    },
    onError: () => toast.error(tr("Ошибка при удалении", "Жою кезінде қате", "Failed to delete")),
  });

  // Fetch available dates for delete dialog
  const fetchAvailableDates = async (scheduleId: string) => {
    const data = await invokeApi<{ dates: string[] }>("manage-schedules", {
      action: "list_slot_dates",
      ...studentCreds(),
      scheduleId,
    });
    setAvailableDatesForDelete(data.dates ?? []);
  };

  // Fetch available dates for link dialog
  const fetchAvailableDatesForLink = async (scheduleId: string) => {
    const data = await invokeApi<{ dates: string[] }>("manage-schedules", {
      action: "list_slot_dates",
      ...studentCreds(),
      scheduleId,
    });
    setAvailableDatesForLink(data.dates ?? []);
  };

  // Add lesson link mutation
  const addLessonLink = useMutation({
    mutationFn: async ({ scheduleId, dates, link }: { scheduleId: string; dates: string[] | "all"; link: string }) => {
      await invokeApi("manage-schedules", {
        action: "set_lesson_link",
        ...studentCreds(),
        scheduleId,
        dates,
        link,
      });
    },
    onSuccess: () => {
      invalidateSlotsAndBookings();
      toast.success(tr("Ссылка добавлена!", "Сілтеме қосылды!", "Link added!"));
      setIsAddingLink(false);
      setSelectedScheduleForLink(null);
      setSlotsForLinkDates([]);
      setLessonLinkUrl("");
    },
    onError: () => toast.error(tr("Ошибка при добавлении ссылки", "Сілтемені қосу кезінде қате", "Failed to add link")),
  });

  // Reschedule all slots of a date to another date
  const rescheduleDateSlots = useMutation({
    mutationFn: async () => {
      if (!manageRescheduleFromDate || !manageRescheduleToDate) {
        throw new Error(tr("Выберите исходную и новую дату", "Бастапқы және жаңа күнді таңдаңыз", "Select the original and new date"));
      }
      const slotsToMove = timeSlots.filter(s => s.date === manageRescheduleFromDate);
      if (slotsToMove.length === 0) {
        throw new Error(tr("На выбранную дату нет слотов", "Таңдалған күнге слоттар жоқ", "No slots on the selected date"));
      }
      for (const slot of slotsToMove) {
        await invokeApi("manage-schedules", {
          action: "update_slot",
          ...studentCreds(),
          slotId: slot.id,
          updates: { date: manageRescheduleToDate },
        });
      }
      return slotsToMove.length;
    },
    onSuccess: (count) => {
      invalidateSlotsAndBookings();
      toast.success(tr(`Перенесено ${count} слотов на ${manageRescheduleToDate}`, `${count} слот ауыстырылды`, `${count} slots moved to ${manageRescheduleToDate}`));
      setIsManagingSlots(false);
      setManageRescheduleFromDate("");
      setManageRescheduleToDate("");
    },
    onError: (err: any) => {
      toast.error(err?.message || (tr("Ошибка при переносе", "Ауыстыру кезінде қате", "Failed to move")));
    },
  });

  // Update single slot lesson link
  const updateSlotLink = useMutation({
    mutationFn: async ({ slotId, link }: { slotId: string; link: string | null }) => {
      await invokeApi("manage-schedules", {
        action: "update_slot",
        ...studentCreds(),
        slotId,
        updates: { lesson_link: link },
      });
    },
    onSuccess: () => {
      invalidateSlotsAndBookings();
      toast.success(tr("Ссылка обновлена!", "Сілтеме жаңартылды!", "Link updated!"));
    },
    onError: () => toast.error(tr("Ошибка при обновлении ссылки", "Сілтемені жаңарту кезінде қате", "Failed to update link")),
  });

  const updateSlotMeta = useMutation({
    mutationFn: async ({
      slotId,
      updates,
    }: {
      slotId: string;
      updates: { title?: string | null; description?: string | null; image_url?: string | null; location?: string | null };
    }) => {
      await invokeApi("manage-schedules", {
        action: "update_slot",
        ...studentCreds(),
        slotId,
        updates,
      });
    },
    onSuccess: (_, { slotId, updates }) => {
      queryClient.setQueriesData({ queryKey: ["teacher-slots"] }, (old: any) => {
        if (!Array.isArray(old)) return old;
        return old.map((s) => (s.id === slotId ? { ...s, ...updates } : s));
      });
      invalidateSlotsAndBookings();
    },
    onError: () => toast.error(tr("Ошибка при обновлении", "Жаңарту кезінде қате", "Failed to update")),
  });

  const createWizardSlots = useMutation({
    mutationFn: async (params: {
      startDate?: string;
      daySlots?: Record<
        number,
        {
          start: string;
          end: string;
          slotDuration?: number;
          maxParticipants?: number;
          title?: string;
          description?: string;
          imageUrl?: string;
          location?: string;
          repeatWeekly?: boolean;
          repeatPeriod?: "1week" | "2weeks" | "1month" | "custom" | null;
          repeatUntil?: string | null;
          lessonLink?: string;
        }[]
      >;
      timeIntervals: { start: string; end: string }[];
      repeatDays: number[];
      repeatWeekly: boolean;
      repeatPeriod: "1week" | "2weeks" | "1month" | "custom" | null;
      repeatUntil: string | null;
      slotDuration: number;
      maxParticipants: number;
      title?: string;
      description?: string;
      imageUrl?: string;
      location?: string;
      lessonLink?: string;
      deletedSlotIds?: string[];
    }) => {
      // Resolve schedules for products
      const productIdsInParams = new Set<string>();
      const allIntervals = Object.values(params.daySlots || {}).flat();
      allIntervals.forEach((interval: any) => {
        if (interval.productId) productIdsInParams.add(interval.productId);
        for (const id of interval.productIds ?? []) productIdsInParams.add(id);
      });
      if ((params as any).productId) productIdsInParams.add((params as any).productId);
      if (selectedProductId) productIdsInParams.add(selectedProductId);
      if (productIdsInParams.size === 0 && products.length > 0) productIdsInParams.add(products[0].id);

      const scheduleMap = new Map<string, string>();
      for (const pId of productIdsInParams) {
        const sId = await ensureScheduleId(pId);
        scheduleMap.set(pId, sId);
      }
      const allScheduleIds = Array.from(new Set(Array.from(scheduleMap.values())));
      const defaultScheduleId = allScheduleIds[0] || (await ensureScheduleId());

      const today = new Date();
      const currentWeekStart = startOfWeek(today, { weekStartsOn: 1 });

      const deletedIds = new Set(params.deletedSlotIds ?? []);
      const deleteRemovedSlots = async () => {
        let deletedCount = 0;
        await Promise.all(
          [...deletedIds].map(async (slotId) => {
            try {
              await invokeApi("manage-schedules", {
                action: "delete_slot",
                ...studentCreds(),
                slotId,
              });
              deletedCount++;
            } catch (e) {
              console.warn("Failed to delete slot:", slotId, e);
            }
          })
        );
        return deletedCount;
      };

      const startDate = params.startDate ? parseISO(params.startDate) : currentWeekStart;
      let maxEndDate = addDays(startDate, 6);

      allIntervals.forEach((interval: any) => {
        const repWeekly = interval.repeatWeekly ?? params.repeatWeekly;
        const repPeriod = interval.repeatPeriod ?? params.repeatPeriod;
        const repUntil = interval.repeatUntil ?? params.repeatUntil;
        if (repWeekly && repPeriod) {
          let intervalEnd = addDays(startDate, 6);
          if (repPeriod === "1week") intervalEnd = addDays(startDate, 13);
          else if (repPeriod === "1month") intervalEnd = addMonths(startDate, 1);
          else if (repPeriod === "2weeks") intervalEnd = addDays(startDate, 20);
          else if (repPeriod === "custom" && repUntil) intervalEnd = parseISO(repUntil);
          if (intervalEnd > maxEndDate) {
            maxEndDate = intervalEnd;
          }
        }
      });

      if (params.repeatWeekly && params.repeatPeriod && maxEndDate <= addDays(startDate, 6)) {
        if (params.repeatPeriod === "1week") maxEndDate = addDays(startDate, 13);
        else if (params.repeatPeriod === "1month") maxEndDate = addMonths(startDate, 1);
        else if (params.repeatPeriod === "2weeks") maxEndDate = addDays(startDate, 20);
        else if (params.repeatPeriod === "custom" && params.repeatUntil) maxEndDate = parseISO(params.repeatUntil);
      }

      // The slots are already loaded; ask the server only for dates past the loaded range.
      let dbSlots: TimeSlot[] = timeSlots;
      if (format(startDate, "yyyy-MM-dd") < queryRange.from || format(maxEndDate, "yyyy-MM-dd") > queryRange.to) {
        try {
          const existingInDb = await invokeApi<{ slots: TimeSlot[] }>("manage-schedules", {
            action: "list_slots",
            ...studentCreds(),
            scheduleIds: allScheduleIds,
            fromDate: format(startDate, "yyyy-MM-dd"),
            toDate: format(maxEndDate, "yyyy-MM-dd"),
          });
          if (existingInDb?.slots) {
            dbSlots = existingInDb.slots;
          }
        } catch (err) {
          console.warn("Could not pre-fetch existing slots:", err);
        }
      }

      const todayStr = format(today, "yyyy-MM-dd");
      const slots: any[] = [];
      dbSlots = dbSlots.filter((slot) => !deletedIds.has(slot.id));
      // Settings edited on slots that already exist.
      const updates = new Map<string, Partial<TimeSlot>>();
      const existingInUserTime = dbSlots.map((slot) => {
        const local = timezone.offset === 5 ? { date: slot.date, time: slot.start_time.slice(0, 5) } : convertSlotToUser(slot.date, slot.start_time);
        return { ...slot, date: local.date, start_time: local.time };
      });
      const timeZoneSafeSlotTime = (date: string, time: string) =>
        timezone.offset === 5 ? { date, time: time.slice(0, 5) } : convertUserTimeToSlotTime(date, time, timezone.offset, 5);
      let currentDate = new Date(startDate);

      while (currentDate <= maxEndDate) {
        const dateStr = format(currentDate, "yyyy-MM-dd");
        if (dateStr < todayStr) {
          currentDate = addDays(currentDate, 1);
          continue;
        }

        const monFirstDay = (currentDate.getDay() + 6) % 7;
        const isFutureWeek = currentDate > addDays(startDate, 6);

        const rawIntervalsForDay = params.daySlots
          ? params.daySlots[monFirstDay] || []
          : params.timeIntervals;

        // On future weeks, ONLY include intervals that have repeatWeekly === true
        // AND whose repeatPeriod covers this date!
        const intervalsForDay = isFutureWeek
          ? rawIntervalsForDay.filter((interval: any) => {
              const repWeekly = interval.repeatWeekly ?? params.repeatWeekly;
              const repPeriod = interval.repeatPeriod ?? params.repeatPeriod;
              const repUntil = interval.repeatUntil ?? params.repeatUntil;
              if (!repWeekly || !repPeriod) return false;

              let intervalEnd = addDays(startDate, 6);
              if (repPeriod === "1week") intervalEnd = addDays(startDate, 13);
              else if (repPeriod === "1month") intervalEnd = addMonths(startDate, 1);
              else if (repPeriod === "2weeks") intervalEnd = addDays(startDate, 20);
              else if (repPeriod === "custom" && repUntil) intervalEnd = parseISO(repUntil);

              return currentDate <= intervalEnd;
            })
          : rawIntervalsForDay;

        if (intervalsForDay.length === 0) {
          currentDate = addDays(currentDate, 1);
          continue;
        }

        for (const interval of intervalsForDay) {
          for (const slot of existingInUserTime) {
            if (slot.date !== dateStr) continue;
            const changes = changedSlotSettings(slot, interval, getBookingsForSlot(slot.id).length);
            if (changes) updates.set(slot.id, changes);
          }
          const targetProdId = (interval as any).productId || (params as any).productId || selectedProductId || products[0]?.id;
          // Ticked products each get their own slot; "already there" is then checked per product.
          const intervalProductIds = (interval as { productIds?: string[] }).productIds ?? [];
          const perProduct = intervalProductIds.length > 0;
          const targetScheduleIds: string[] = perProduct
            ? [...new Set(intervalProductIds.map((id) => scheduleMap.get(id) || defaultScheduleId))]
            : [scheduleMap.get(targetProdId) || defaultScheduleId];
          const duration = (interval as any).slotDuration || params.slotDuration || 60;
          const lessonCycle = getLessonCycleMinutes(duration);
          const maxPart = (interval as any).maxParticipants || params.maxParticipants || 1;
          const slotTitle = (interval as any).title ?? params.title;
          const slotDesc = (interval as any).description ?? params.description;
          const slotImg = (interval as any).imageUrl ?? params.imageUrl;
          const slotLoc = (interval as any).location ?? params.location;
          const slotLink = (interval as any).lessonLink ?? (params as any).lessonLink ?? (interval as any).lesson_link;

          const [startH, startM] = interval.start.split(":").map(Number);
          const [endH, endM] = interval.end.split(":").map(Number);
          const endMinutes = endH * 60 + endM;

          let currentMinutes = startH * 60 + startM;
          while (currentMinutes < endMinutes) {
            const remaining = endMinutes - currentMinutes;
            const currentSlotDur = remaining >= duration ? duration : remaining;
            const slotEndMinutes = currentMinutes + currentSlotDur;

            const slotStartH = Math.floor(currentMinutes / 60) % 24;
            const slotStartM = currentMinutes % 60;
            const slotStart = `${String(slotStartH).padStart(2, "0")}:${String(slotStartM).padStart(2, "0")}:00`;

            const slotEndH = Math.floor(slotEndMinutes / 60) % 24;
            const slotEndM = slotEndMinutes % 60;
            const slotEnd = `${String(slotEndH).padStart(2, "0")}:${String(slotEndM).padStart(2, "0")}:00`;

            // If date is today, skip times in past
            if (dateStr === todayStr) {
              const [sh, sm] = slotStart.split(":").map(Number);
              const now = new Date();
              if (sh < now.getHours() || (sh === now.getHours() && sm < now.getMinutes())) {
                currentMinutes += lessonCycle;
                continue;
              }
            }

            const dbTime = timeZoneSafeSlotTime(dateStr, slotStart);
            for (const targetScheduleId of targetScheduleIds) {
              const sameTime = (s: { date: string; start_time: string; schedule_id: string }) =>
                s.date === dbTime.date && s.start_time.slice(0, 5) === dbTime.time && (!perProduct || s.schedule_id === targetScheduleId);
              const exists = dbSlots.some(sameTime) || slots.some(sameTime);
              if (exists) continue;
              const dbStart = timezone.offset === 5 ? { date: dateStr, time: slotStart.slice(0, 5) } : convertUserTimeToSlotTime(dateStr, slotStart, timezone.offset, 5);
              const dbEnd = timezone.offset === 5 ? { date: dateStr, time: slotEnd.slice(0, 5) } : convertUserTimeToSlotTime(dateStr, slotEnd, timezone.offset, 5);

              slots.push({
                schedule_id: targetScheduleId,
                date: dbStart.date,
                start_time: `${dbStart.time}:00`,
                end_time: `${dbEnd.time}:00`,
                is_available: true,
                max_participants: maxPart,
                title: slotTitle || null,
                description: slotDesc || null,
                image_url: slotImg || null,
                location: slotLoc || null,
                lesson_link: slotLink || null,
              });
            }

            currentMinutes += lessonCycle;
          }
        }

        currentDate = addDays(currentDate, 1);
      }

      // Show the result at once; the server is asked after that.
      await queryClient.cancelQueries({ queryKey: ["teacher-slots"] });
      queryClient.setQueriesData<TimeSlot[]>({ queryKey: ["teacher-slots"] }, (old) => old && [
        ...old.filter((slot) => !deletedIds.has(slot.id)).map((slot) => ({ ...slot, ...updates.get(slot.id) })),
        ...slots.map((slot, i) => ({ ...slot, id: `${UNSAVED}${i}` })),
      ]);

      // Removed slots go first: a new one may take the same time.
      const deletedCount = await deleteRemovedSlots();
      await Promise.all([...updates].map(([slotId, changes]) =>
        invokeApi("manage-schedules", { action: "update_slot", ...studentCreds(), slotId, updates: changes })));

      if (slots.length > 0) {
        const slotsBySchedule = new Map<string, any[]>();
        for (const slot of slots) {
          const sId = slot.schedule_id;
          if (!slotsBySchedule.has(sId)) {
            slotsBySchedule.set(sId, []);
          }
          slotsBySchedule.get(sId)!.push(slot);
        }

        for (const [sId, scheduleSlots] of slotsBySchedule.entries()) {
          await sendSlotsDroppingMissingColumns(scheduleSlots, (s) =>
            invokeApi("manage-schedules", {
              action: "create_slots",
              ...studentCreds(),
              slots: s,
              scheduleId: sId,
            })
          );
        }
      }
      return { createdCount: slots.length, deletedCount, updatedCount: updates.size };
    },
    // The window closes at once: everything it needs is already loaded.
    onMutate: () => setIsWizardOpen(false),
    onSuccess: ({ createdCount, deletedCount, updatedCount }: { createdCount: number; deletedCount: number; updatedCount: number }) => {
      invalidateSlotsAndBookings();
      queryClient.invalidateQueries({ queryKey: ["teacher-schedules"] });
      const getCreatedPhrase = (c: number) => {
        if (language === "kk") return `${c} слот жасалды`;
        if (language === "en") return `${c} slot${c === 1 ? "" : "s"} created`;
        const mod10 = c % 10;
        const mod100 = c % 100;
        if (mod100 >= 11 && mod100 <= 19) return `Создано ${c} слотов`;
        if (mod10 === 1) return `Создан ${c} слот`;
        if (mod10 >= 2 && mod10 <= 4) return `Создано ${c} слота`;
        return `Создано ${c} слотов`;
      };

      const getDeletedPhrase = (c: number) => {
        if (language === "kk") return `${c} слот жойылды`;
        if (language === "en") return `deleted ${c} slot${c === 1 ? "" : "s"}`;
        const mod10 = c % 10;
        const mod100 = c % 100;
        if (mod100 >= 11 && mod100 <= 19) return `удалено ${c} слотов`;
        if (mod10 === 1) return `удалён ${c} слот`;
        if (mod10 >= 2 && mod10 <= 4) return `удалено ${c} слота`;
        return `удалено ${c} слотов`;
      };

      if (createdCount > 0 && deletedCount > 0) {
        if (language === "kk") {
          toast.success(`${createdCount} слот жасалды және ${deletedCount} слот жойылды!`);
        } else {
          toast.success(`${getCreatedPhrase(createdCount)} ${language === "en" ? "and" : "и"} ${getDeletedPhrase(deletedCount)}!`);
        }
      } else if (createdCount > 0) {
        toast.success(`${getCreatedPhrase(createdCount)}!`);
      } else if (deletedCount > 0) {
        const delPhrase = getDeletedPhrase(deletedCount);
        const capitalized = delPhrase.charAt(0).toUpperCase() + delPhrase.slice(1);
        toast.success(`${capitalized}!`);
      } else if (updatedCount > 0) {
        toast.success(tr("Параметры слотов изменены", "Слот параметрлері өзгертілді", "Slot settings changed"));
      } else {
        toast.info(tr("Новых слотов не добавлено", "Жаңа слоттар қосылмады", "No new slots added"));
      }
      setIsWizardOpen(false);
    },
    onError: (error: any) => {
      toast.error(error?.message || (tr("Ошибка при создании слотов", "Слоттарды жасау кезінде қате", "Failed to create slots")));
    },
  });

  const leftColumnHours = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
  const rightColumnHours = [18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5];

  const getSlotsForDay = (date: Date) => {
    const dateStr = format(date, "yyyy-MM-dd");
    return userTimeSlots.filter(slot => slot.date === dateStr);
  };

  const getBookingsForSlot = (slotId: string) => {
    return bookings.filter(b => b.time_slot_id === slotId);
  };

  const getScheduleForSlot = (slotId: string) => {
    const slot = userTimeSlots.find(s => s.id === slotId);
    if (!slot) return null;
    return schedules.find(s => s.id === slot.schedule_id);
  };

  const isSlotFullyBooked = (slotId: string) => {
    const slotBookings = getBookingsForSlot(slotId);
    if (slotBookings.length === 0) return false;
    
    const slot = userTimeSlots.find(s => s.id === slotId);
    const schedule = getScheduleForSlot(slotId);
    const maxParticipants = slot?.max_participants ?? (schedule?.event_type === "group" ? (schedule.max_participants ?? 1) : 1);
    return slotBookings.length >= maxParticipants;
  };

  const getDayStatus = (date: Date): "free" | "partial" | "full" => {
    const daySlots = getSlotsForDay(date);
    if (daySlots.length === 0) return "free";
    
    const fullyBookedCount = daySlots.filter(slot => isSlotFullyBooked(slot.id)).length;
    const partiallyBookedCount = daySlots.filter(slot => {
      const bookingsCount = getBookingsForSlot(slot.id).length;
      return bookingsCount > 0 && !isSlotFullyBooked(slot.id);
    }).length;
    
    if (fullyBookedCount === daySlots.length) return "full";
    if (fullyBookedCount > 0 || partiallyBookedCount > 0) return "partial";
    return "free";
  };

  const getSlotStatus = (slotId: string): "free" | "partial" | "full" => {
    const slotBookings = getBookingsForSlot(slotId);
    if (slotBookings.length === 0) return "free";
    if (isSlotFullyBooked(slotId)) return "full";
    return "partial";
  };

  const getDotClass = (slotId: string) => {
    const raw = timeSlots.find((s) => s.id === slotId);
    const past = !!raw && slotInterval(raw.date, raw.start_time, raw.end_time).end <= scheduleNow;
    return lessonDot[past ? "past" : getSlotStatus(slotId)];
  };

  const selectedDateSlots = useMemo(() => {
    if (!selectedDate) return [];
    return getSlotsForDay(selectedDate).sort((a, b) => a.start_time.localeCompare(b.start_time));
  }, [selectedDate, userTimeSlots]);

  const bookedSlotsInMonth = useMemo(() => {
    const monthPrefix = format(currentMonth, "yyyy-MM");
    return userTimeSlots
      .filter((slot) => {
        if (!slot.date.startsWith(monthPrefix)) return false;
        const b = getBookingsForSlot(slot.id);
        return b.length > 0;
      })
      .sort((a, b) => {
        const cmpDate = a.date.localeCompare(b.date);
        if (cmpDate !== 0) return cmpDate;
        return a.start_time.localeCompare(b.start_time);
      });
  }, [userTimeSlots, bookings, currentMonth]);

  const bookedSlotsForDay = useMemo(() => {
    if (!selectedDate) return [];
    const dateStr = format(selectedDate, "yyyy-MM-dd");
    return userTimeSlots.filter((slot) => {
      if (slot.date !== dateStr) return false;
      return getBookingsForSlot(slot.id).length > 0;
    }).sort((a, b) => a.start_time.localeCompare(b.start_time));
  }, [userTimeSlots, bookings, selectedDate]);

  const allSlotsForDay = useMemo(() => {
    if (!selectedDate) return [];
    const dateStr = format(selectedDate, "yyyy-MM-dd");
    return userTimeSlots.filter((slot) => slot.date === dateStr).sort((a, b) => a.start_time.localeCompare(b.start_time));
  }, [userTimeSlots, selectedDate]);

  const renderDayBookings = () => {
    if (!selectedDate) return null;
    const daySlots = allSlotsForDay;

    if (daySlots.length === 0) {
      return (
        <div className="text-center py-8 text-muted-foreground text-sm">
          {tr("На этот день слотов нет", "Бұл күні слоттар жоқ", "No slots on this day")}
        </div>
      );
    }

    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 items-start">
        {daySlots.map((slot) => {
          const slotBookings = getBookingsForSlot(slot.id);
          const schedule = getScheduleForSlot(slot.id);
          const maxParticipants = slot.max_participants ?? (schedule?.event_type === "group" ? (schedule.max_participants ?? 1) : 1);
          const raw = timeSlots.find((s) => s.id === slot.id);

          return (
            <LessonCard
              key={slot.id}
              saving={slot.id.startsWith(UNSAVED)}
              timeLabel={`${slot.start_time.slice(0, 5)} – ${slot.end_time.slice(0, 5)}`}
              title={slot.title}
              isGroup={maxParticipants > 1}
              capacity={maxParticipants}
              students={slotBookings.map((b) => ({ id: b.id, name: b.user?.name || "—" }))}
              hasLink={!!slot.lesson_link}
              onOpen={() => setEditingSlotDetails(slot)}
              onLink={() => {
                if (slot.lesson_link) {
                  setViewingLinkSlot(slot);
                  return;
                }
                const newLink = prompt(tr("Введите ссылку на урок:", "Сабаққа сілтемені енгізіңіз:", "Enter the lesson link:"));
                if (newLink) updateSlotLink.mutate({ slotId: slot.id, link: newLink });
              }}
              onMove={() => {
                if (!raw) return;
                setMoveTarget({ slotId: raw.id, date: raw.date, startTime: raw.start_time, endTime: raw.end_time });
              }}
              // «Точно отменить занятие?» → «Да», right at the cross; no reason is asked for.
              confirmDelete
              deleteLabel={t("lessonCancel")}
              onDelete={() => {
                if (slotBookings.length > 0) deleteSlotWithBookings.mutate({ slotId: slot.id, reasons: [], comment: "" });
                else deleteTimeSlot.mutate(slot.id);
              }}
            />
          );
        })}
      </div>
    );
  };

  const renderHourRow = (h: number) => {
    const hourSlots = selectedDateSlots.filter((s) => {
      const startH = parseInt(s.start_time.split(":")[0], 10);
      return startH === h;
    });

    const startHStr = String(h).padStart(2, "0");
    const endHStr = String((h + 1) % 24).padStart(2, "0");
    const hourLabel = `${startHStr}:00 – ${endHStr}:00`;

    if (hourSlots.length === 0) {
      return (
        <div
          key={h}
          className="flex items-center justify-between p-2 sm:p-2.5 rounded-lg border border-dashed border-border/70 bg-muted/20 hover:bg-muted/40 transition-colors"
        >
          <span className="font-semibold text-xs sm:text-sm text-foreground">
            {hourLabel}
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0 text-primary hover:text-primary hover:bg-primary/10"
            onClick={() => {
              setQuickAddSlotHour(h);
              setQuickAddParticipants("1");
              setQuickAddLessonLink("");
            }}
            title={tr("Добавить слот", "Слот қосу", "Add slot")}
          >
            <Plus className="w-4 h-4" />
          </Button>
        </div>
      );
    }

    return (
      <div key={h} className="space-y-1.5">
        {hourSlots.map((slot) => {
          const slotBookings = getBookingsForSlot(slot.id);
          const slotStatus = getSlotStatus(slot.id);
          const schedule = getScheduleForSlot(slot.id);
          const maxParticipants = slot.max_participants ?? (schedule?.event_type === "group" ? (schedule.max_participants ?? 1) : 1);
          const isGroup = maxParticipants > 1;

          const getSlotStyles = () => {
            switch (slotStatus) {
              case "full": return { bg: "bg-green-50/80 dark:bg-green-950/20 border border-green-200 dark:border-green-900/50", dot: "bg-green-500", text: "text-green-700 dark:text-green-300" };
              case "partial": return { bg: "bg-orange-50/80 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-900/50", dot: "bg-orange-500", text: "text-orange-700 dark:text-orange-300" };
              case "free": return { bg: "bg-red-50/60 dark:bg-red-950/20 border border-red-200 dark:border-red-900/50", dot: "bg-red-500", text: "text-red-700 dark:text-red-300" };
            }
          };

          const styles = getSlotStyles();

          return (
            <div
              key={slot.id}
              className={`p-2.5 rounded-lg ${styles.bg}`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
                <div className="flex items-center gap-2">
                  <div className={`w-2 h-2 rounded-full shrink-0 ${styles.dot}`} />
                  <div className="flex flex-col">
                    <span className="text-xs sm:text-sm font-semibold">
                      {slot.start_time.slice(0, 5)} – {slot.end_time.slice(0, 5)}
                    </span>
                    {schedules.length > 1 && schedule && (
                      <span className="text-[10px] text-muted-foreground leading-tight">
                        {schedule.title}
                      </span>
                    )}
                  </div>
                  {isGroup ? (
                    <Badge variant="outline" className="text-[11px] font-medium ml-1">
                      {slotBookings.length}/{maxParticipants >= 9999 ? "∞" : maxParticipants} {tr("мест", "орын", "spots")}
                    </Badge>
                  ) : (
                    <span className={`text-xs font-medium ${styles.text}`}>
                      {slotBookings.length > 0
                        ? (tr("Занято", "Жазылған", "Booked"))
                        : (tr("Свободно", "Бос", "Free"))}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  {/* Lesson link button */}
                  <Button
                    variant="ghost"
                    size="icon"
                    className={`h-7 w-7 ${slot.lesson_link ? "text-blue-600 hover:text-blue-600 hover:bg-blue-50" : "text-muted-foreground hover:text-primary hover:bg-primary/10"}`}
                    onClick={() => {
                      if (slot.lesson_link) {
                        setViewingLinkSlot(slot);
                      } else {
                        const newLink = prompt(tr("Введите ссылку на урок:", "Сабаққа сілтемені енгізіңіз:", "Enter the lesson link:"));
                        if (newLink) {
                          updateSlotLink.mutate({ slotId: slot.id, link: newLink });
                        }
                      }
                    }}
                    title={slot.lesson_link ? (tr("Просмотреть ссылку", "Сілтемені көру", "View link")) : (tr("Добавить ссылку", "Сілтеме қосу", "Add link"))}
                  >
                    <Link className="w-4 h-4" />
                  </Button>

                  {/* Add spot button for ALL group sessions */}
                  {isGroup && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-primary hover:text-primary hover:bg-primary/10"
                      onClick={() => setExpandingSlot({ slot, schedule: schedule || (schedules[0] as Schedule) })}
                      title={tr("Добавить место", "Орын қосу", "Add spot")}
                    >
                      <UserPlus className="w-4 h-4" />
                    </Button>
                  )}

                  {/* Delete / Reschedule slot buttons */}
                  {slotBookings.length === 0 ? (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-muted/50"
                        onClick={() => setEditingSlotTime(slot)}
                        title={t("editTime")}
                      >
                        <Clock className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={() => setDeletingSlot(slot)}
                        title={tr("Удалить слот", "Слотты жою", "Delete slot")}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-muted/50"
                        onClick={() => setReschedulingSlot({ slot, schedule })}
                        title={tr("Перенести", "Ауыстыру", "Move")}
                      >
                        <Clock className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={() => setDeletingSlotWithBookings(slot)}
                        title={tr("Удалить слот", "Слотты жою", "Delete slot")}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </>
                  )}
                </div>
              </div>

              {/* List of bookings */}
              {slotBookings.length > 0 && (
                <div className="mt-2 space-y-1 pl-3 border-l-2 border-primary/20">
                  {slotBookings.map((booking) => (
                    <div key={booking.id}>
                      <div className="flex items-center justify-between py-1 px-2 bg-background/50 rounded">
                        <span className={`text-xs sm:text-sm ${styles.text}`}>
                          {booking.user?.name || "—"}
                        </span>
                      </div>
                      {(() => {
                        const pendingReq = outgoingReschedules.find(r => r.booking_id === booking.id);
                        if (!pendingReq) return null;
                        return (
                          <div className="mt-1 flex items-center gap-2 px-2">
                            <span className="text-orange-500 text-xs font-medium">
                              {language === "ru" 
                                ? `Ожидание переноса на ${format(parseISO(pendingReq.new_date), "d MMM", { locale: ru })} ${pendingReq.new_time?.slice(0, 5)}`
                                : language === "en"
                                  ? `Waiting to move to ${format(parseISO(pendingReq.new_date), "d MMM", { locale: enUS })} ${pendingReq.new_time?.slice(0, 5)}`
                                  : `Ауыстыруды күту ${format(parseISO(pendingReq.new_date), "d MMM", { locale: ru })} ${pendingReq.new_time?.slice(0, 5)}`}
                            </span>
                            <button
                              className="text-orange-500 hover:text-destructive p-0.5 rounded"
                              onClick={() => cancelOutgoingReschedule.mutate(pendingReq.id)}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const renderHourlySchedule = () => {
    if (!selectedDate) return null;

    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Left column: 06:00 - 18:00 */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5 pb-1 border-b border-border/50">
            <Sun className="w-3.5 h-3.5 text-amber-500" />
            <span>{tr("06:00 – 18:00 (Утро и день)", "06:00 – 18:00 (Күндіз)", "06:00 – 18:00 (Day)")}</span>
          </div>
          <div className="space-y-2">
            {leftColumnHours.map((h) => renderHourRow(h))}
          </div>
        </div>

        {/* Right column: 18:00 - 06:00 */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5 pb-1 border-b border-border/50">
            <Moon className="w-3.5 h-3.5 text-indigo-400" />
            <span>{tr("18:00 – 06:00 (Вечер и ночь)", "18:00 – 06:00 (Түн)", "18:00 – 06:00 (Night)")}</span>
          </div>
          <div className="space-y-2">
            {rightColumnHours.map((h) => renderHourRow(h))}
          </div>
        </div>
      </div>
    );
  };

  const isLoading = schedulesLoading || slotsLoading;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header row: title + product switcher & actions */}
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-semibold text-foreground leading-7">
          {tr("Расписание", "Кесте", "Schedule")}
        </h2>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          {products.length > 0 ? (
            <ProductSwitcher
              products={products.map((p) => ({ id: p.id, title: p.title }))}
              selectedId={selectedProductId}
              onChange={setSelectedProductId}
            />
          ) : null}
          <Button
            size="sm"
            onClick={() => {
              setIsWizardOpen(true);
            }}
            className="gap-1.5 bg-primary text-primary-foreground font-semibold shadow-sm hover:bg-primary/90 hover:scale-[1.02] active:scale-[0.98] transition-all"
          >
            <Plus className="w-4 h-4" />
            {t("add")}
          </Button>
        </div>
      </div>

      {/* Week Calendar Mode */}
      {viewMode === "week" && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="text-base font-semibold text-foreground">
                  {tr("Календарь на", "Күнтізбе:", "Calendar for")}
                </span>
                <div className="inline-flex items-center rounded-lg bg-muted p-0.5 text-muted-foreground">
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode("week");
                      if (selectedDate) setCurrentWeekStart(startOfWeek(selectedDate, { weekStartsOn: 1 }));
                    }}
                    className="rounded-md px-2.5 py-1 text-xs font-medium transition-all bg-background text-foreground shadow-sm"
                  >
                    {tr("неделю", "аптаға", "week")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode("month");
                      if (selectedDate) setCurrentMonth(startOfMonth(selectedDate));
                    }}
                    className="rounded-md px-2.5 py-1 text-xs font-medium transition-all hover:text-foreground"
                  >
                    {tr("месяц", "айға", "month")}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-center gap-1 sm:gap-2 w-full sm:w-auto">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => {
                    const newStart = addDays(currentWeekStart, -7);
                    setCurrentWeekStart(newStart);
                    setSelectedDate(null);
                  }}
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <span className="text-xs sm:text-sm font-medium min-w-[140px] text-center">
                  {isSameMonth(currentWeekStart, weekEnd)
                    ? `${format(currentWeekStart, "d")} - ${format(weekEnd, "d MMM yyyy", { locale: dateLocale })}`
                    : `${format(currentWeekStart, "d MMM", { locale: dateLocale })} - ${format(weekEnd, "d MMM yyyy", { locale: dateLocale })}`}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => {
                    const newStart = addDays(currentWeekStart, 7);
                    setCurrentWeekStart(newStart);
                    setSelectedDate(null);
                  }}
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {/* Weekday headers */}
            <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-2 text-center">
              {(language === "kk"
                ? ["Дс", "Сс", "Ср", "Бс", "Жм", "Сн", "Жс"]
                : language === "en"
                ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
                : ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]
              ).map((wd, i) => (
                <div key={wd} className={`text-xs font-semibold py-1 ${i >= 5 ? "text-muted-foreground/70" : "text-muted-foreground"}`}>
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {weekDays.map((day) => {
                const dayKey = format(day, "yyyy-MM-dd");
                const daySlots = getSlotsForDay(day);
                const isSelected = selectedDate && isSameDay(selectedDate, day);
                const isTodayDate = isToday(day);

                return (
                  <button
                    key={dayKey}
                    type="button"
                    data-week-day-button="true"
                    onClick={() => {
                      if (selectedDate && isSameDay(selectedDate, day)) {
                        setSelectedDate(null);
                      } else {
                        setSelectedDate(day);
                      }
                    }}
                    className={cn(
                      "p-2 sm:p-2.5 rounded-xl text-center transition-all relative border flex flex-col justify-start gap-1 items-center min-h-[56px] sm:min-h-[68px]",
                      calendarDayClass({}),
                    )}
                  >
                    <span className={cn("text-sm sm:text-base font-semibold", calendarDayNumberClass({ selected: !!isSelected, today: isTodayDate }))}>
                      {format(day, "d")}
                    </span>
                    <DayDots dots={daySlots.map((slot) => ({ id: slot.id, className: getDotClass(slot.id) }))} />
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Week Calendar: Day Bookings Underneath */}
      {viewMode === "week" && selectedDate && (
        <Card ref={dayBookingsRef}>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" />
                {tr("Записи на ", "", "Bookings for ")}{(() => {
                  const dayTitle = format(selectedDate, language === "en" ? "EEEE, MMMM d" : "d MMMM, EEEE", { locale: dateLocale });
                  return dayTitle.charAt(0).toUpperCase() + dayTitle.slice(1);
                })()}
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {renderDayBookings()}
          </CardContent>
        </Card>
      )}

      {/* Month Calendar Mode */}
      {viewMode === "month" && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-primary" />
                  {tr("Календарь на", "Күнтізбе:", "Calendar for")}
                </CardTitle>
                <div className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5 text-xs text-muted-foreground">
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode("week");
                      if (selectedDate) setCurrentWeekStart(startOfWeek(selectedDate, { weekStartsOn: 1 }));
                    }}
                    className="rounded-md px-2.5 py-1 text-xs font-medium transition-all hover:text-foreground"
                  >
                    {tr("неделю", "аптаға", "week")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode("month");
                      if (selectedDate) setCurrentMonth(startOfMonth(selectedDate));
                    }}
                    className="rounded-md px-2.5 py-1 text-xs font-medium transition-all bg-background text-foreground shadow-sm"
                  >
                    {tr("месяц", "айға", "month")}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-center gap-1 sm:gap-2 w-full sm:w-auto">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setCurrentMonth((prev) => addMonths(prev, -1))}
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <span className="text-xs sm:text-sm font-medium min-w-[130px] text-center capitalize">
                  {format(currentMonth, "LLLL yyyy", { locale: dateLocale })}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setCurrentMonth((prev) => addMonths(prev, 1))}
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {/* Weekday headers */}
            <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-2 text-center">
              {(language === "kk"
                ? ["Дс", "Сс", "Ср", "Бс", "Жм", "Сн", "Жс"]
                : language === "en"
                ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
                : ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]
              ).map((wd, i) => (
                <div key={wd} className={`text-xs font-semibold py-1 ${i >= 5 ? "text-muted-foreground/70" : "text-muted-foreground"}`}>
                  {wd}
                </div>
              ))}
            </div>

            {/* Calendar grid */}
            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {calendarDays.map((day) => {
                const dayKey = format(day, "yyyy-MM-dd");
                const daySlots = getSlotsForDay(day);
                const isSelected = isDayScheduleDialogOpen && selectedDate && isSameDay(selectedDate, day);
                const isTodayDate = isToday(day);
                const inMonth = isSameMonth(day, currentMonth);

                return (
                  <button
                    key={dayKey}
                    type="button"
                    onClick={() => {
                      setSelectedDate(day);
                      setIsDayScheduleDialogOpen(true);
                    }}
                    className={cn(
                      "min-h-[56px] sm:min-h-[68px] p-1.5 rounded-xl flex flex-col justify-start gap-1 items-center transition-all relative border text-center",
                      calendarDayClass({ outside: !inMonth }),
                    )}
                  >
                    <span className={cn("text-sm sm:text-base font-semibold", calendarDayNumberClass({ selected: !!isSelected, today: isTodayDate, outside: !inMonth }))}>
                      {format(day, "d")}
                    </span>
                    
                    {/* Indicators */}
                    <DayDots dots={daySlots.map((slot) => ({ id: slot.id, className: getDotClass(slot.id) }))} />
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}


      {/* Day Schedule Dialog for Month View */}
      <Dialog
        open={isDayScheduleDialogOpen}
        onOpenChange={(open) => {
          setIsDayScheduleDialogOpen(open);
          if (!open) setSelectedDate(null);
        }}
      >
        <DialogContent hideCloseButton className="max-w-3xl sm:max-w-4xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" />
              {tr("Записи на ", "", "Bookings for ")}{selectedDate && (() => {
                const dayTitle = format(selectedDate, language === "en" ? "EEEE, MMMM d" : "d MMMM, EEEE", { locale: dateLocale });
                return dayTitle.charAt(0).toUpperCase() + dayTitle.slice(1);
              })()}
            </DialogTitle>
          </DialogHeader>
          <div className="pt-2">
            {renderDayBookings()}
          </div>
        </DialogContent>
      </Dialog>

      {/* Slot Details Dialog */}
      <SlotDetailsDialog
        open={Boolean(editingSlotDetails)}
        onOpenChange={(open) => {
          if (!open) setEditingSlotDetails(null);
        }}
        slot={editingSlotDetails}
        productId={selectedProductId}
        onSave={async (updates) => {
          if (!editingSlotDetails) return;
          await updateSlotMeta.mutateAsync({
            slotId: editingSlotDetails.id,
            updates,
          });
          setEditingSlotDetails((prev) => (prev ? { ...prev, ...updates } : null));
        }}
        language={language}
      />

      <SlotCreationWizard
        open={isWizardOpen}
        onOpenChange={setIsWizardOpen}
        language={language}
        existingSlots={userTimeSlots}
        initialWeekStart={currentWeekStart}
        products={products.map((p) => ({ id: p.id, title: p.title }))}
        defaultProductId={selectedProductId || productIds[0] || null}
        onCreateSlots={(params) => createWizardSlots.mutate(params)}
        onDeleteSlots={async (dates) => {
          const scheduleId = schedules[0]?.id || (await ensureScheduleId());
          if (scheduleId) {
            await deleteMultipleSlots.mutateAsync({ scheduleId, dates });
          }
        }}
        isPending={createWizardSlots.isPending}
      />

      {/* Create Schedule Dialog */}
      <Dialog open={isAddingSchedule} onOpenChange={setIsAddingSchedule}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("Создать расписание", "Кесте жасау", "Create schedule")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); createSchedule.mutate(); }} className="space-y-4 mt-4">
            {products.length > 1 && (
              <div className="space-y-2">
                <Label>{tr("Продукт", "Өнім", "Product")} *</Label>
                <Select value={scheduleForm.productId} onValueChange={(v) => setScheduleForm({ ...scheduleForm, productId: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder={tr("Выберите продукт", "Өнімді таңдаңыз", "Select a product")} />
                  </SelectTrigger>
                  <SelectContent>
                    {products.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {products.length === 1 && (
              <div className="text-sm text-muted-foreground">
                {tr("Продукт", "Өнім", "Product")}: <span className="font-medium text-foreground">{products[0].title}</span>
              </div>
            )}
            <div className="space-y-2">
              <Label>{tr("Название", "Атауы", "Title")} *</Label>
              <Input
                placeholder={tr("Например: Индивидуальные консультации", "Мысалы: Жеке кеңестер", "E.g. Individual consultations")}
                value={scheduleForm.title}
                onChange={(e) => setScheduleForm({ ...scheduleForm, title: e.target.value })}
                required
              />
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setIsAddingSchedule(false)}>
                {t("cancel")}
              </Button>
              <Button type="submit" className="flex-1" disabled={createSchedule.isPending || !scheduleForm.productId || !scheduleForm.title}>
                {createSchedule.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : t("create")}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Slots Dialog */}
      <Dialog open={isAddingSlots} onOpenChange={(open) => { if (!open) { setIsAddingSlots(false); setSelectedScheduleForSlots(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("Добавить слоты", "Слоттар қосу", "Add slots")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); createTimeSlots.mutate(); }} className="space-y-4 mt-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{tr("Дата начала", "Басталу күні", "Start date")}</Label>
                <Input
                  type="date"
                  value={slotsForm.startDate}
                  onChange={(e) => setSlotsForm({ ...slotsForm, startDate: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>{tr("Дата окончания", "Аяқталу күні", "End date")}</Label>
                <Input
                  type="date"
                  value={slotsForm.endDate}
                  onChange={(e) => setSlotsForm({ ...slotsForm, endDate: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{tr("Время начала", "Басталу уақыты", "Start time")}</Label>
                <Input
                  type="time"
                  value={slotsForm.startTime}
                  onChange={(e) => {
                    const newStart = e.target.value;
                    const [h, m] = newStart.split(":").map(Number);
                    const total = h * 60 + m + Number(slotsForm.slotDuration);
                    const endH = Math.floor(total / 60) % 24;
                    const endM = total % 60;
                    const newEnd = `${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}`;
                    setSlotsForm({ ...slotsForm, startTime: newStart, endTime: newEnd });
                  }}
                />
              </div>
              <div className="space-y-2">
                <Label>{tr("Время окончания", "Аяқталу уақыты", "End time")}</Label>
                <Input
                  type="time"
                  value={slotsForm.endTime}
                  onChange={(e) => setSlotsForm({ ...slotsForm, endTime: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>{tr("Длительность (мин)", "Ұзақтығы (мин)", "Duration (min)")}</Label>
              <div className="flex gap-2">
                <Input
                  type="number"
                  min="1"
                  value={slotsForm.slotDuration}
                  onChange={(e) => {
                    const val = e.target.value.replace(/^0+(?=\d)/, "");
                    setSlotsForm({ ...slotsForm, slotDuration: val });
                  }}
                  className="flex-1"
                />
                <div className="flex gap-1">
                  {[50, 60, 90, 120].map((duration) => (
                    <Button
                      key={duration}
                      type="button"
                      variant={slotsForm.slotDuration === String(duration) ? "default" : "outline"}
                      size="sm"
                      className="px-2 text-xs"
                      onClick={() => setSlotsForm({ ...slotsForm, slotDuration: String(duration) })}
                    >
                      {duration}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <Label>{tr("Перерыв (мин)", "Үзіліс (мин)", "Break (min)")}</Label>
              <div className="flex gap-2">
                <Input
                  type="number"
                  min="0"
                  value={slotsForm.breakDuration}
                  onChange={(e) => {
                    const val = e.target.value.replace(/^0+(?=\d)/, "");
                    setSlotsForm({ ...slotsForm, breakDuration: val });
                  }}
                  className="flex-1"
                />
                <div className="flex gap-1">
                  {[0, 5, 10, 15].map((duration) => (
                    <Button
                      key={duration}
                      type="button"
                      variant={slotsForm.breakDuration === String(duration) ? "default" : "outline"}
                      size="sm"
                      className="px-2 text-xs"
                      onClick={() => setSlotsForm({ ...slotsForm, breakDuration: String(duration) })}
                    >
                      {duration}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <Label>{tr("Количество участников", "Қатысушылар саны", "Number of participants")}</Label>
              <Input
                type="number"
                min="1"
                value={slotsForm.maxParticipants}
                onChange={(e) => {
                  const val = e.target.value.replace(/^0+(?=\d)/, "");
                  setSlotsForm({ ...slotsForm, maxParticipants: val || "1" });
                }}
                placeholder="1"
              />
              <p className="text-xs text-muted-foreground">
                {tr("По умолчанию 1 (индивидуальное). Если больше 1 — групповое.", "Әдепкі бойынша 1 (жеке). 1-ден көп болса — топтық.", "Default is 1 (individual). More than 1 means group.")}
              </p>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => { setIsAddingSlots(false); setSelectedScheduleForSlots(null); }}>
                {t("cancel")}
              </Button>
              <Button type="submit" className="flex-1" disabled={createTimeSlots.isPending}>
                {createTimeSlots.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : tr("Создать слоты", "Слоттарды жасау", "Create slots")}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Quick Add Slot for Hour Dialog */}
      <Dialog open={quickAddSlotHour !== null} onOpenChange={(open) => { if (!open) setQuickAddSlotHour(null); }}>
        <DialogContent className="sm:max-w-md z-[70]">
          <DialogHeader>
            <DialogTitle>{tr("Добавить слот", "Слот қосу", "Add slot")}</DialogTitle>
          </DialogHeader>
          {quickAddSlotHour !== null && selectedDate && (
            <div className="space-y-4 pt-2">
              <div className="p-3 bg-muted rounded-lg flex items-center justify-between text-sm">
                <span className="font-medium text-foreground">
                  {format(selectedDate, "d MMMM yyyy", { locale: dateLocale })}
                </span>
                <Badge variant="default" className="text-xs">
                  {quickAddSlotHour}:00 – {quickAddSlotHour + 1 === 24 ? "00:00" : `${quickAddSlotHour + 1}:00`} ({quickAddSlotHour}–{quickAddSlotHour + 1 === 24 ? "0" : quickAddSlotHour + 1})
                </Badge>
              </div>

              <div className="space-y-2">
                <Label>{tr("Количество участников", "Қатысушылар саны", "Number of participants")}</Label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={quickAddParticipants === "1" ? "default" : "outline"}
                    className="flex-1 text-xs"
                    onClick={() => setQuickAddParticipants("1")}
                  >
                    1 ({tr("Индивидуально", "Жеке", "Individual")})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={quickAddParticipants === "5" ? "default" : "outline"}
                    className="flex-1 text-xs"
                    onClick={() => setQuickAddParticipants("5")}
                  >
                    5 ({tr("Группа", "Топ", "Group")})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={quickAddParticipants === "10" ? "default" : "outline"}
                    className="flex-1 text-xs"
                    onClick={() => setQuickAddParticipants("10")}
                  >
                    10 ({tr("Группа", "Топ", "Group")})
                  </Button>
                </div>
                <Input
                  type="number"
                  min="1"
                  value={quickAddParticipants}
                  onChange={(e) => setQuickAddParticipants(e.target.value)}
                  placeholder="1"
                  className="mt-2"
                />
                <p className="text-xs text-muted-foreground">
                  {tr("По умолчанию 1 (индивидуальное занятие). Если больше 1 — групповое.", "Әдепкі бойынша 1 (жеке сабақ). 1-ден көп болса — топтық.", "Default is 1 (individual lesson). More than 1 means group.")}
                </p>
              </div>

              <div className="space-y-2">
                <Label>{tr("Ссылка на урок (необязательно)", "Сабаққа сілтеме (міндетті емес)", "Lesson link (optional)")}</Label>
                <Input
                  placeholder="https://zoom.us/j/..."
                  value={quickAddLessonLink}
                  onChange={(e) => setQuickAddLessonLink(e.target.value)}
                />
              </div>

              <div className="flex gap-2 pt-2 border-t">
                <Button variant="outline" className="flex-1" onClick={() => setQuickAddSlotHour(null)}>
                  {t("cancel")}
                </Button>
                <Button
                  className="flex-1"
                  disabled={createSingleSlot.isPending}
                  onClick={() => {
                    const participants = Math.max(1, parseInt(quickAddParticipants, 10) || 1);
                    createSingleSlot.mutate({
                      hour: quickAddSlotHour,
                      participants,
                      link: quickAddLessonLink,
                    });
                  }}
                >
                  {createSingleSlot.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : (tr("Создать слот", "Слот жасау", "Create slot"))}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Manage Slots Dialog (Add Link / Delete Slots) */}
      <Dialog open={isManagingSlots} onOpenChange={setIsManagingSlots}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings2 className="w-5 h-5 text-primary" />
              {tr("Управлять расписанием", "Слоттарды басқару", "Manage schedule")}
            </DialogTitle>
          </DialogHeader>

          <Tabs value={manageTab} onValueChange={(v) => setManageTab(v as "edit" | "reschedule" | "delete")} className="w-full">
            <TabsList className="grid grid-cols-3 w-full">
              <TabsTrigger value="edit" className="gap-1.5 text-xs sm:text-sm">
                <Pencil className="w-3.5 h-3.5" />
                {tr("Изменить", "Өзгерту", "Edit")}
              </TabsTrigger>
              <TabsTrigger value="reschedule" className="gap-1.5 text-xs sm:text-sm">
                <Clock className="w-3.5 h-3.5" />
                {tr("Перенести", "Ауыстыру", "Move")}
              </TabsTrigger>
              <TabsTrigger value="delete" className="gap-1.5 text-xs sm:text-sm text-destructive data-[state=active]:text-destructive">
                <Trash2 className="w-3.5 h-3.5" />
                {tr("Удалить", "Жою", "Delete")}
              </TabsTrigger>
            </TabsList>

            {/* TAB 1: EDIT (Продлить / Ссылка на урок) */}
            <TabsContent value="edit" className="space-y-4 pt-4">
              <div className="p-3 rounded-xl border border-primary/20 bg-primary/5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-primary" />
                    {tr("Продлить расписание", "Кестені ұзарту", "Extend schedule")}
                  </span>
                  <Button
                    size="sm"
                    className="h-7 text-xs bg-primary text-primary-foreground hover:bg-primary/90"
                    onClick={() => {
                      setIsManagingSlots(false);
                      setIsWizardOpen(true);
                    }}
                  >
                    {tr("Добавить / Продлить", "Қосу / Ұзарту", "Add / Extend")}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {tr("Откройте мастер для добавления слотов на следующие недели или месяцы.", "Келесі апталарға немесе айларға слоттар қосу үшін шеберді ашыңыз.", "Open the wizard to add slots for the coming weeks or months.")}
                </p>
              </div>

              <div className="space-y-2 pt-2 border-t">
                <Label className="text-xs font-semibold">{tr("Ссылка на урок (Zoom, Google Meet и др.)", "Сабаққа сілтеме", "Lesson link (Zoom, Google Meet, etc.)")}</Label>
                <Input
                  placeholder="https://zoom.us/j/..."
                  value={lessonLinkUrl}
                  onChange={(e) => setLessonLinkUrl(e.target.value)}
                  className="h-9 text-sm"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">{tr("Даты для установки ссылки", "Сілтеме орнататын күндер", "Dates to set the link for")}</Label>
                  {availableDatesForLink.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 text-[11px]"
                      onClick={() => {
                        if (slotsForLinkDates.length === availableDatesForLink.length) {
                          setSlotsForLinkDates([]);
                        } else {
                          setSlotsForLinkDates([...availableDatesForLink]);
                        }
                      }}
                    >
                      {slotsForLinkDates.length === availableDatesForLink.length
                        ? (tr("Снять всё", "Барлығын алу", "Clear all"))
                        : (tr("Выбрать все даты", "Барлық күндерді таңдау", "Select all dates"))}
                    </Button>
                  )}
                </div>
                {availableDatesForLink.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-2 text-center">
                    {tr("Нет слотов для добавления ссылки", "Сілтеме қосу үшін слоттар жоқ", "No slots to add a link to")}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2 border rounded-md">
                    {availableDatesForLink.map((date) => {
                      const isSelected = slotsForLinkDates.includes(date);
                      return (
                        <Button
                          key={date}
                          type="button"
                          variant={isSelected ? "default" : "outline"}
                          size="sm"
                          className="h-6 text-[11px]"
                          onClick={() => {
                            if (isSelected) {
                              setSlotsForLinkDates((prev) => prev.filter((d) => d !== date));
                            } else {
                              setSlotsForLinkDates((prev) => [...prev, date]);
                            }
                          }}
                        >
                          {format(new Date(date), "d MMM", { locale: dateLocale })}
                        </Button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex gap-2 pt-2 border-t">
                <Button variant="outline" size="sm" className="flex-1" onClick={() => setIsManagingSlots(false)}>
                  {t("cancel")}
                </Button>
                <Button
                  size="sm"
                  className="flex-1"
                  disabled={!lessonLinkUrl.trim() || slotsForLinkDates.length === 0 || addLessonLink.isPending}
                  onClick={() => {
                    const targetSchedule = schedules[0];
                    if (targetSchedule && lessonLinkUrl.trim()) {
                      const isAll = slotsForLinkDates.length === availableDatesForLink.length;
                      addLessonLink.mutate({
                        scheduleId: targetSchedule.id,
                        dates: isAll ? "all" : slotsForLinkDates,
                        link: lessonLinkUrl.trim(),
                      });
                      setIsManagingSlots(false);
                    }
                  }}
                >
                  {addLessonLink.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : (tr("Сохранить ссылку", "Сілтемені сақтау", "Save link"))}
                </Button>
              </div>
            </TabsContent>

            {/* TAB 2: RESCHEDULE */}
            <TabsContent value="reschedule" className="space-y-4 pt-4">
              <div className="space-y-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">{tr("1. Исходная дата (откуда перенести):", "1. Бастапқы күн:", "1. Original date (move from):")}</Label>
                  <Select value={manageRescheduleFromDate} onValueChange={setManageRescheduleFromDate}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder={tr("Выберите дату со слотами", "Күнді таңдаңыз", "Select a date with slots")} />
                    </SelectTrigger>
                    <SelectContent>
                      {availableDatesForDelete.map((d) => (
                        <SelectItem key={d} value={d}>
                          {format(new Date(d), "d MMMM yyyy, EEEE", { locale: dateLocale })}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold">{tr("2. Новая дата (куда перенести):", "2. Жаңа күн:", "2. New date (move to):")}</Label>
                  <Input
                    type="date"
                    value={manageRescheduleToDate}
                    onChange={(e) => setManageRescheduleToDate(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2 border-t">
                <Button variant="outline" size="sm" className="flex-1" onClick={() => setIsManagingSlots(false)}>
                  {t("cancel")}
                </Button>
                <Button
                  size="sm"
                  className="flex-1"
                  disabled={!manageRescheduleFromDate || !manageRescheduleToDate || rescheduleDateSlots.isPending}
                  onClick={() => rescheduleDateSlots.mutate()}
                >
                  {rescheduleDateSlots.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : (tr("Перенести слоты", "Слоттарды ауыстыру", "Move slots"))}
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="delete" className="space-y-4 pt-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>{tr("Выберите даты для удаления", "Жою үшін күндерді таңдаңыз", "Select dates to delete")}</Label>
                  {availableDatesForDelete.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => {
                        if (slotsToDeleteDates.length === availableDatesForDelete.length) {
                          setSlotsToDeleteDates([]);
                        } else {
                          setSlotsToDeleteDates([...availableDatesForDelete]);
                        }
                      }}
                    >
                      {slotsToDeleteDates.length === availableDatesForDelete.length
                        ? (tr("Снять всё", "Барлығын алу", "Clear all"))
                        : (tr("Выбрать все даты", "Барлық күндерді таңдау", "Select all dates"))}
                    </Button>
                  )}
                </div>
                {availableDatesForDelete.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">
                    {tr("Нет слотов для удаления", "Жоюға болатын слоттар жоқ", "No slots to delete")}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-2 border rounded-md">
                    {availableDatesForDelete.map((date) => {
                      const isSelected = slotsToDeleteDates.includes(date);
                      return (
                        <Button
                          key={date}
                          type="button"
                          variant={isSelected ? "default" : "outline"}
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => {
                            if (isSelected) {
                              setSlotsToDeleteDates((prev) => prev.filter((d) => d !== date));
                            } else {
                              setSlotsToDeleteDates((prev) => [...prev, date]);
                            }
                          }}
                        >
                          {format(new Date(date), "d MMM", { locale: dateLocale })}
                        </Button>
                      );
                    })}
                  </div>
                )}
                {availableDatesForDelete.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {tr(`Выбрано дат: ${slotsToDeleteDates.length} из ${availableDatesForDelete.length}`, `Таңдалған күндер: ${slotsToDeleteDates.length} / ${availableDatesForDelete.length}`, `Dates selected: ${slotsToDeleteDates.length} of ${availableDatesForDelete.length}`)}
                  </p>
                )}
              </div>

              <div className="flex gap-2 pt-2 border-t">
                <Button variant="outline" className="flex-1" onClick={() => setIsManagingSlots(false)}>
                  {t("cancel")}
                </Button>
                <Button
                  variant="destructive"
                  className="flex-1"
                  disabled={slotsToDeleteDates.length === 0 || deleteMultipleSlots.isPending}
                  onClick={() => {
                    const targetSchedule = schedules[0];
                    if (targetSchedule) {
                      const isAll = slotsToDeleteDates.length === availableDatesForDelete.length;
                      deleteMultipleSlots.mutate({
                        scheduleId: targetSchedule.id,
                        dates: isAll ? "all" : slotsToDeleteDates,
                      });
                      setIsManagingSlots(false);
                    }
                  }}
                >
                  {deleteMultipleSlots.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : (tr("Удалить слоты", "Слоттарды жою", "Delete slots"))}
                </Button>
              </div>
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      {/* Delete Schedule Confirmation */}
      <AlertDialog open={!!deletingSchedule} onOpenChange={(open) => { if (!open) setDeletingSchedule(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr("Удалить расписание?", "Кестені жою керек пе?", "Delete schedule?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tr(`Вы уверены, что хотите удалить "${deletingSchedule?.title}"? Все связанные слоты будут также удалены.`, `"${deletingSchedule?.title}" жойғыңыз келетініне сенімдісіз бе? Барлық байланысты слоттар да жойылады.`, `Are you sure you want to delete "${deletingSchedule?.title}"? All its slots will be deleted too.`)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deletingSchedule && deleteSchedule.mutate(deletingSchedule.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteSchedule.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Cancel Booking Confirmation with Reasons */}
      <CancellationReasonDialog
        isOpen={!!cancelingBooking}
        onClose={() => setCancelingBooking(null)}
        onConfirm={handleCancelBookingWithReason}
        isPending={teacherCancelBooking.isPending}
      />

      {/* Delete Time Slot Confirmation */}
      <AlertDialog open={!!deletingSlot} onOpenChange={(open) => { if (!open) setDeletingSlot(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr("Удалить слот?", "Слотты жою керек пе?", "Delete slot?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tr(`Вы уверены, что хотите удалить слот ${deletingSlot?.start_time.slice(0, 5)} - ${deletingSlot?.end_time.slice(0, 5)}?`, `${deletingSlot?.start_time.slice(0, 5)} - ${deletingSlot?.end_time.slice(0, 5)} слотын жойғыңыз келетініне сенімдісіз бе?`, `Are you sure you want to delete the slot ${deletingSlot?.start_time.slice(0, 5)} - ${deletingSlot?.end_time.slice(0, 5)}?`)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deletingSlot && deleteTimeSlot.mutate(deletingSlot.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteTimeSlot.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Time Slot WITH Bookings - CancellationReasonDialog */}
      <CancellationReasonDialog
        isOpen={!!deletingSlotWithBookings}
        onClose={() => setDeletingSlotWithBookings(null)}
        onConfirm={(reasons, comment) => {
          if (deletingSlotWithBookings) {
            deleteSlotWithBookings.mutate({ slotId: deletingSlotWithBookings.id, reasons, comment });
          }
        }}
        isPending={deleteSlotWithBookings.isPending}
        title={tr("Отменить записи и удалить слот?", "Жазбаларды жойып, слотты өшіру керек пе?", "Cancel bookings and delete slot?")}
      />

      {/* Expand Slot Confirmation */}
      <AlertDialog open={!!expandingSlot} onOpenChange={(open) => { if (!open) setExpandingSlot(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr("Добавить место в слот?", "Слотқа орын қосу керек пе?", "Add a spot to the slot?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {(() => {
                if (!expandingSlot) return "";
                const currentMax = expandingSlot.slot.max_participants ?? expandingSlot.schedule.max_participants ?? 1;
                const newMax = currentMax + 1;
                return tr(`Максимальное количество участников для слота ${expandingSlot.slot.start_time.slice(0, 5)} - ${expandingSlot.slot.end_time.slice(0, 5)} будет увеличено с ${currentMax} до ${newMax}.`, `${expandingSlot.slot.start_time.slice(0, 5)} - ${expandingSlot.slot.end_time.slice(0, 5)} слотындағы қатысушылардың максималды саны ${currentMax}-ден ${newMax}-ге дейін артады.`, `Max participants for the slot ${expandingSlot.slot.start_time.slice(0, 5)} - ${expandingSlot.slot.end_time.slice(0, 5)} will increase from ${currentMax} to ${newMax}.`);
              })()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => expandingSlot && expandSlot.mutate(expandingSlot)}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {expandSlot.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : tr("Добавить место", "Орын қосу", "Add spot")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Schedule Dialog */}
      <Dialog open={isDeletingSchedule} onOpenChange={(open) => { if (!open) { setIsDeletingSchedule(false); setSelectedScheduleForDelete(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("Удалить расписание", "Кестені жою", "Delete schedule")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <Label>{tr("Выберите расписание для удаления", "Жою үшін кестені таңдаңыз", "Select a schedule to delete")}</Label>
            {schedules.length === 0 ? (
              <p className="text-muted-foreground text-center py-4">
                {tr("Нет расписаний", "Кестелер жоқ", "No schedules")}
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {schedules.map((schedule) => (
                  <Button
                    key={schedule.id}
                    variant="outline"
                    className="w-full justify-start gap-3 h-auto py-3"
                    onClick={() => {
                      setSelectedScheduleForDelete(schedule);
                      setConfirmDeleteSchedule(true);
                    }}
                  >
                    <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                      {schedule.event_type === "group" ? (
                        <Users className="w-4 h-4 text-primary" />
                      ) : (
                        <User className="w-4 h-4 text-primary" />
                      )}
                    </div>
                    <div className="text-left">
                      <p className="font-medium">{schedule.title}</p>
                      <p className="text-xs text-muted-foreground">{schedule.product?.title}</p>
                    </div>
                  </Button>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirm Delete Schedule AlertDialog */}
      <AlertDialog open={confirmDeleteSchedule} onOpenChange={setConfirmDeleteSchedule}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {tr("Удалить расписание?", "Кестені жою керек пе?", "Delete schedule?")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {tr(`Вы уверены, что хотите удалить расписание "${selectedScheduleForDelete?.title}"? Все слоты и записи будут удалены. Это действие нельзя отменить.`, `"${selectedScheduleForDelete?.title}" кестесін жойғыңыз келетініне сенімдісіз бе? Барлық слоттар мен жазбалар жойылады. Бұл әрекетті болдырмау мүмкін емес.`, `Are you sure you want to delete the schedule "${selectedScheduleForDelete?.title}"? All slots and bookings will be deleted. This cannot be undone.`)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (selectedScheduleForDelete) {
                  deleteSchedule.mutate(selectedScheduleForDelete.id);
                  setConfirmDeleteSchedule(false);
                  setIsDeletingSchedule(false);
                  setSelectedScheduleForDelete(null);
                }
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteSchedule.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Edit Schedule Title Dialog */}
      <Dialog open={!!editingSchedule} onOpenChange={(open) => {
        if (!open) {
          setEditingSchedule(null);
          setEditScheduleTitle("");
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {tr("Редактировать название", "Атауын өңдеу", "Edit title")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label>{tr("Название расписания", "Кесте атауы", "Schedule title")}</Label>
              <Input
                value={editScheduleTitle}
                onChange={(e) => setEditScheduleTitle(e.target.value)}
                placeholder={tr("Введите название", "Атауын енгізіңіз", "Enter a title")}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setEditingSchedule(null);
                  setEditScheduleTitle("");
                }}
              >
                {t("cancel")}
              </Button>
              <Button
                onClick={() => {
                  if (editingSchedule && editScheduleTitle.trim()) {
                    updateScheduleTitle.mutate({
                      id: editingSchedule.id,
                      title: editScheduleTitle.trim(),
                    });
                  }
                }}
                disabled={!editScheduleTitle.trim() || updateScheduleTitle.isPending}
              >
                {updateScheduleTitle.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  t("save")
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* View/Edit Lesson Link Dialog */}
      <Dialog open={!!viewingLinkSlot} onOpenChange={(open) => { if (!open) setViewingLinkSlot(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("Ссылка на урок", "Сабаққа сілтеме", "Lesson link")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <div className="p-4 bg-muted rounded-lg">
              <p className="text-sm text-muted-foreground mb-1">
                {viewingLinkSlot?.date && format(new Date(viewingLinkSlot.date), "d MMMM", { locale: dateLocale })}, {viewingLinkSlot?.start_time.slice(0, 5)} - {viewingLinkSlot?.end_time.slice(0, 5)}
              </p>
              <a 
                href={safeHref(viewingLinkSlot?.lesson_link) || "#"} 
                target="_blank" 
                rel="noopener noreferrer"
                className="text-blue-600 hover:underline break-all"
              >
                {viewingLinkSlot?.lesson_link}
              </a>
            </div>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => {
                  if (viewingLinkSlot?.lesson_link) {
                    navigator.clipboard.writeText(viewingLinkSlot.lesson_link);
                    toast.success(tr("Ссылка скопирована!", "Сілтеме көшірілді!", "Link copied!"));
                  }
                }}
              >
                <Copy className="w-4 h-4 mr-2" />
                {tr("Копировать", "Көшіру", "Copy")}
              </Button>
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => {
                  const newLink = prompt(tr("Введите новую ссылку:", "Жаңа сілтемені енгізіңіз:", "Enter a new link:"), viewingLinkSlot?.lesson_link || "");
                  if (newLink !== null && viewingLinkSlot) {
                    updateSlotLink.mutate({ slotId: viewingLinkSlot.id, link: newLink || null });
                    setViewingLinkSlot(null);
                  }
                }}
              >
                <Pencil className="w-4 h-4 mr-2" />
                {tr("Изменить", "Өзгерту", "Edit")}
              </Button>
            </div>
            <Button
              variant="destructive"
              className="w-full"
              onClick={() => {
                if (viewingLinkSlot) {
                  updateSlotLink.mutate({ slotId: viewingLinkSlot.id, link: null });
                  setViewingLinkSlot(null);
                }
              }}
            >
              <Trash2 className="w-4 h-4 mr-2" />
              {tr("Удалить ссылку", "Сілтемені жою", "Delete link")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {/* Reschedule Slot Dialog */}
      <MoveLessonDialog
        target={moveTarget}
        creds={studentCreds()}
        onClose={() => setMoveTarget(null)}
        onMoved={invalidateSlotsAndBookings}
      />

      <RescheduleSlotDialog
        isOpen={!!reschedulingSlot}
        onClose={() => setReschedulingSlot(null)}
        onConfirm={async (data) => {
          if (!reschedulingSlot) return;
          try {
            await rescheduleRequestMutation.mutateAsync({
              slotId: reschedulingSlot.slot.id,
              scheduleId: reschedulingSlot.schedule.id,
              newDate: data.newDate,
              newStartTime: data.newStartTime,
              newEndTime: data.newEndTime,
              reasons: data.reasons,
              comment: data.comment,
              requestedBy: "teacher",
              teacherId: teacherId,
            });
            toast.success(tr("Запрос на перенос отправлен ученику", "Ауыстыру сұранысы оқушыға жіберілді", "Reschedule request sent to the student"));
            setReschedulingSlot(null);
          } catch {
            toast.error(tr("Ошибка при отправке запроса", "Сұраныс жіберу кезінде қате", "Failed to send the request"));
          }
        }}
        slot={reschedulingSlot?.slot || null}
        isPending={rescheduleRequestMutation.isPending}
      />
      {/* Edit Slot Time Dialog (unbooked) */}
      <EditSlotTimeDialog
        isOpen={!!editingSlotTime}
        onClose={() => setEditingSlotTime(null)}
        onConfirm={async (data) => {
          if (!editingSlotTime) return;
          try {
            await editSlotTimeMutation.mutateAsync({
              slotId: editingSlotTime.id,
              newStartTime: data.newStartTime,
              newEndTime: data.newEndTime,
              maxParticipants: data.maxParticipants,
            });
            toast.success(t("timeUpdated"));
            setEditingSlotTime(null);
          } catch {
            toast.error(tr("Ошибка", "Қате", "Error"));
          }
        }}
        slot={editingSlotTime}
        isPending={editSlotTimeMutation.isPending}
      />
    </div>
  );
};


export default TeacherScheduleTab;

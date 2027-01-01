import { useEffect, useRef, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { reasonText as localReason } from "@/lib/cancellationReasons";
import { useLanguage } from "@/contexts/LanguageContext";
import { playBookingSound, playCancellationSound } from "@/hooks/useNotificationPermission";
import { setAppBadge } from "@/lib/appBadge";
// Push notifications are now sent ONLY from the server via database triggers
// DO NOT call showBrowserNotification here - it causes duplicate notifications!
interface BookingPayload {
  id: string;
  simple_user_id: string;
  schedule_id: string;
  time_slot_id: string;
  created_at: string;
  status?: string;
}

// Store deleted booking info before it's gone
interface DeletedBookingInfo {
  userName: string;
  productTitle: string;
  date: string;
  time: string;
  bookingId: string;
}

// Global set to track processed booking IDs to prevent duplicates
const processedBookingInserts = new Set<string>();
const processedBookingDeletes = new Set<string>();

// Clean up old entries after 30 seconds
const cleanupProcessedIds = (set: Set<string>, id: string) => {
  setTimeout(() => {
    set.delete(id);
  }, 30000);
};

export const useRealtimeBookingNotifications = (
  productIds: string[],
  enabled: boolean = true,
  currentBadgeCount: number = 0
) => {
  const queryClient = useQueryClient();
  const { language } = useLanguage();
  const productIdsRef = useRef<string[]>(productIds);
  const bookingCacheRef = useRef<Map<string, DeletedBookingInfo>>(new Map());
  const badgeCountRef = useRef<number>(currentBadgeCount);
  
  // Keep badge count ref updated
  useEffect(() => {
    badgeCountRef.current = currentBadgeCount;
  }, [currentBadgeCount]);
  
  // Keep productIds ref updated
  useEffect(() => {
    productIdsRef.current = productIds;
  }, [productIds]);

  const fetchBookingDetails = useCallback(async (bookingId: string) => {
    try {
      const { data: booking, error } = await supabase
        .from("simple_bookings")
        .select(`
          *,
          time_slot:time_slots(*),
          schedule:schedules(
            *,
            product:products(*)
          ),
          user:simple_users(*)
        `)
        .eq("id", bookingId)
        .single();

      if (error || !booking) return null;
      
      // Cache the booking info for potential DELETE events
      const info: DeletedBookingInfo = {
        userName: booking.user?.name || ({ ru: "Ученик", kk: "Оқушы", en: "Student" }[language]),
        productTitle: booking.schedule?.product?.title || "",
        date: booking.time_slot?.date || "",
        time: booking.time_slot?.start_time || "",
        bookingId: bookingId,
      };
      bookingCacheRef.current.set(bookingId, info);
      
      return booking;
    } catch {
      return null;
    }
  }, [language]);

  // Pre-cache existing bookings for DELETE notifications
  useEffect(() => {
    if (!enabled || productIds.length === 0) return;
    
    const cacheExistingBookings = async () => {
      // Only fetch schedules where teacher_id is null (creator's own schedules)
      const { data: schedules } = await supabase
        .from("schedules")
        .select("id")
        .in("product_id", productIds)
        .is("teacher_id", null);
      
      if (!schedules?.length) return;
      
      const scheduleIds = schedules.map(s => s.id);
      
      const { data: bookings } = await supabase
        .from("simple_bookings")
        .select(`
          id,
          time_slot:time_slots(date, start_time),
          schedule:schedules(product:products(title)),
          user:simple_users(name)
        `)
        .in("schedule_id", scheduleIds)
        .eq("status", "confirmed");
      
      bookings?.forEach((booking: any) => {
        const info: DeletedBookingInfo = {
          userName: booking.user?.name || ({ ru: "Ученик", kk: "Оқушы", en: "Student" }[language]),
          productTitle: booking.schedule?.product?.title || "",
          date: booking.time_slot?.date || "",
          time: booking.time_slot?.start_time || "",
          bookingId: booking.id,
        };
        bookingCacheRef.current.set(booking.id, info);
      });
    };
    
    cacheExistingBookings();
  }, [enabled, productIds, language]);

  useEffect(() => {
    if (!enabled || productIds.length === 0) return;

    console.log("Setting up realtime booking notifications for products:", productIds);

    const channel = supabase
      .channel("creator-booking-notifications")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "simple_bookings",
        },
        async (payload) => {
          console.log("New booking received:", payload);
          
          const newBooking = payload.new as BookingPayload;
          
          // Skip if we already processed this booking
          if (processedBookingInserts.has(newBooking.id)) {
            console.log("Already processed booking insert:", newBooking.id);
            return;
          }
          processedBookingInserts.add(newBooking.id);
          cleanupProcessedIds(processedBookingInserts, newBooking.id);
          
          // Fetch full booking details
          const bookingDetails = await fetchBookingDetails(newBooking.id);
          
          if (!bookingDetails) return;
          
          const productId = bookingDetails.schedule?.product_id;
          const teacherId = bookingDetails.schedule?.teacher_id;
          
          // Check if this booking is for one of the creator's products
          if (!productIdsRef.current.includes(productId)) {
            console.log("Booking is not for creator's product, ignoring");
            return;
          }
          
          // IMPORTANT: Only notify creator for their own schedules (teacher_id = null)
          // Teacher schedules have their own notification flow
          if (teacherId !== null) {
            console.log("Booking is for teacher's schedule, not notifying creator");
            return;
          }

          // Play notification sound
          playBookingSound();

          // Show toast notification
          const userName = bookingDetails.user?.name || ({ ru: "Ученик", kk: "Оқушы", en: "Student" }[language]);
          const productTitle = bookingDetails.schedule?.product?.title || "";
          const date = bookingDetails.time_slot?.date || "";
          const time = bookingDetails.time_slot?.start_time || "";

          const title = { ru: "Новая запись!", kk: "Жаңа жазба!", en: "New booking!" }[language];
          const description = language === "ru" 
            ? `${userName} записался на "${productTitle}" на ${date} в ${time}`
            : language === "en"
            ? `${userName} booked "${productTitle}" for ${date} at ${time}`
            : `${userName} "${productTitle}" сабағына ${date} күні ${time} уақытына жазылды`;

          toast.success(title, {
            description,
            duration: 10000,
          });

          // Push notifications are sent ONLY from server via database triggers
          // DO NOT add showBrowserNotification here - it causes duplicate notifications!

          // Update app badge
          const newBadgeCount = badgeCountRef.current + 1;
          setAppBadge(newBadgeCount);

          // Invalidate bookings and notifications queries to refresh data
          queryClient.invalidateQueries({ queryKey: ["creator-simple-bookings"] });
          queryClient.invalidateQueries({ queryKey: ["app-notifications", "creator"] });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "simple_bookings",
        },
        async (payload) => {
          console.log("Booking cancelled:", payload);
          
          const deletedBooking = payload.old as BookingPayload;
          
          // Skip if we already processed this deletion
          if (processedBookingDeletes.has(deletedBooking.id)) {
            console.log("Already processed booking delete:", deletedBooking.id);
            return;
          }
          processedBookingDeletes.add(deletedBooking.id);
          cleanupProcessedIds(processedBookingDeletes, deletedBooking.id);
          
          // Get cached info about the deleted booking
          const cachedInfo = bookingCacheRef.current.get(deletedBooking.id);
          
          if (!cachedInfo) {
            console.log("No cached info for deleted booking - not for creator's schedules");
            return;
          }

          console.log("Creator: Found cached booking info, showing cancellation notification");

          // Fetch cancellation details (reasons and comment) from booking_cancellations table
          const { data: cancellationData } = await supabase
            .from("booking_cancellations")
            .select("cancellation_reasons, cancellation_comment")
            .eq("booking_id", cachedInfo.bookingId)
            .single();

          const reasons = cancellationData?.cancellation_reasons || [];
          const comment = cancellationData?.cancellation_comment || "";

          // Play cancellation sound
          playCancellationSound();

          // Build description with reasons/comment
          let description = language === "ru" 
            ? `${cachedInfo.userName} отменил запись на "${cachedInfo.productTitle}" на ${cachedInfo.date} в ${cachedInfo.time}`
            : language === "en"
            ? `${cachedInfo.userName} cancelled the booking for "${cachedInfo.productTitle}" on ${cachedInfo.date} at ${cachedInfo.time}`
            : `${cachedInfo.userName} "${cachedInfo.productTitle}" сабағына ${cachedInfo.date} күні ${cachedInfo.time} жазбасын жойды`;

          // Add reasons or comment to description
          if (comment) {
            description += `\n"${comment}"`;
          } else if (reasons.length > 0) {
            description += `\n${reasons.map((r: string) => localReason(r, language)).join(", ")}`;
          }

          const title = { ru: "Запись отменена", kk: "Жазба жойылды", en: "Booking cancelled" }[language];

          toast.warning(title, {
            description,
            duration: 10000,
          });

          // Push notifications are sent ONLY from server via database triggers
          // DO NOT add showBrowserNotification here - it causes duplicate notifications!

          // Remove from cache
          bookingCacheRef.current.delete(deletedBooking.id);

          // Update app badge
          const newBadgeCount = badgeCountRef.current + 1;
          setAppBadge(newBadgeCount);

          // Invalidate queries to refresh data - include schedule and notification queries
          queryClient.invalidateQueries({ queryKey: ["creator-simple-bookings"] });
          queryClient.invalidateQueries({ queryKey: ["creator-cancellations"] });
          queryClient.invalidateQueries({ queryKey: ["creator-cancellations-count"] });
          queryClient.invalidateQueries({ queryKey: ["creator-schedule-bookings"] });
          queryClient.invalidateQueries({ queryKey: ["creator-week-slots"] });
          queryClient.invalidateQueries({ queryKey: ["time-slots"] });
          queryClient.invalidateQueries({ queryKey: ["app-notifications", "creator"] });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "booking_reschedules",
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["student-moved-lessons-for-teacher"] });
          queryClient.invalidateQueries({ queryKey: ["app-notifications", "creator"] });
        }
      )
      .subscribe((status) => {
        console.log("Realtime subscription status:", status);
      });

    return () => {
      console.log("Cleaning up realtime subscription");
      supabase.removeChannel(channel);
    };
  }, [enabled, productIds, fetchBookingDetails, queryClient, language]);
};

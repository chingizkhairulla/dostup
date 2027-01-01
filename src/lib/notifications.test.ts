import assert from "node:assert/strict";
import test from "node:test";
import {
  appRowToUnified,
  cleanPersonName,
  formatNotifDate,
  isNotificationNew,
  isTechnicalName,
  mergeUnifiedNotifications,
} from "./notifications.ts";

test("never exposes technical codes as person names", () => {
  assert.equal(isTechnicalName("buyer:12345"), true);
  assert.equal(isTechnicalName("creator:abc"), true);
  assert.equal(isTechnicalName("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(isTechnicalName("—"), true);
  assert.equal(cleanPersonName("buyer:123", "aizhan"), "aizhan");
  assert.equal(cleanPersonName("550e8400-e29b-41d4-a716-446655440000", "creator:foo"), "");
  assert.equal(cleanPersonName("Ерлан Бериков", "erlan"), "Ерлан Бериков");
});

test("formats dates with short month and weekday", () => {
  assert.equal(formatNotifDate("2026-12-29", "ru"), "29 дек., Вт");
  assert.equal(formatNotifDate("2026-12-29", "en"), "Dec 29, Tue");
});

test("builds localized cards without person for non-person events", () => {
  const seats = appRowToUnified(
    {
      id: "1",
      product_id: "p1",
      kind: "seats_free",
      title: "Места освободились",
      body: "Old body",
      params: { product: "Python для начинающих", name: "ShouldBeIgnored" },
      created_at: "2026-12-31T10:00:00Z",
    },
    "creator",
    "ru",
  );
  assert.equal(seats.title, "Места освободились");
  assert.equal(seats.subtitle, "Python для начинающих");
  assert.equal(seats.tone, "orange");
  assert.equal(seats.icon, "bell");

  const cancel = appRowToUnified(
    {
      id: "2",
      product_id: "p1",
      kind: "booking_cancelled",
      title: "Запись отменена",
      body: "",
      params: {
        name: "buyer:abc",
        nickname: "ali_k",
        product: "Python",
        date: "2026-12-26",
        time: "20:30:00",
        reason: "хочу перенести запись",
        bookingId: "b1",
      },
      created_at: "2026-12-31T11:00:00Z",
    },
    "creator",
    "ru",
  );
  assert.equal(cancel.subtitle, "ali_k · Python");
  assert.equal(cancel.tone, "red");
  assert.equal(cancel.icon, "cancel");
  assert.equal(cancel.reason, "хочу перенести запись");
});

test("deduplicates merged notifications and sorts newest first", () => {
  const older = appRowToUnified(
    {
      id: "legacy",
      product_id: "p1",
      kind: "booking_created",
      title: "Новая запись",
      body: "",
      params: { bookingId: "b1", product: "Course" },
      created_at: "2026-12-31T09:00:00Z",
    },
    "creator",
    "ru",
  );
  const newer = appRowToUnified(
    {
      id: "app",
      product_id: "p1",
      kind: "booking_created",
      title: "Новая запись",
      body: "",
      params: { bookingId: "b1", product: "Course" },
      created_at: "2026-12-31T10:00:00Z",
    },
    "creator",
    "ru",
  );
  const separate = appRowToUnified(
    {
      id: "sep",
      product_id: "p1",
      kind: "waitlist_left",
      title: "Вышел из листа ожидания",
      body: "",
      params: { name: "Айжан", product: "Course" },
      created_at: "2026-12-31T11:00:00Z",
    },
    "creator",
    "ru",
  );

  const merged = mergeUnifiedNotifications([older, newer, separate]);
  assert.deepEqual(
    merged.map((m) => m.id),
    ["app-sep", "app-app"],
  );
});

test("distinguishes new and read notifications by snapshot date", () => {
  const snapshot = new Date("2026-12-31T10:00:00Z");
  assert.equal(isNotificationNew("2026-12-31T10:00:01Z", snapshot), true);
  assert.equal(isNotificationNew("2026-12-31T09:59:59Z", snapshot), false);
});

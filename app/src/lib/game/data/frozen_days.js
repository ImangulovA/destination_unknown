// Released days, frozen: day index -> mystery rank, exactly as the old rule gave them (pool of 508 = top-500 core +
// 8 famous ext cities, one 508-day cycle, commit 5ca51c1). Rule (Amal 04.12.26): a day whose date is <= 2026-12-05
// never changes, because players may have played it and progress is keyed by day index. Day 0 = 2026-12-05.
// The start city is not stored: pickStart(day, mystery) is unchanged, so it stays the same too (tests/daily.test.mjs).
export const FROZEN_DAYS = { 0: 55 }; // 2026-12-05 Мюнхен (start Макао)

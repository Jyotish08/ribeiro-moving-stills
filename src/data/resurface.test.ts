import { describe, expect, it } from "vitest";
import { artworks, type Artwork } from "./artworks";
import {
  formatResurfaceBannerText,
  getDueResurfacePiece,
  isMemoSealed,
  nextResurfaceStep,
} from "./resurface";

const basePiece: Artwork = {
  ...artworks[0],
  id: "test-piece",
  title: "Static Bloom",
  dateCreated: "2026-01-01",
  audioUrl: "/audio/static-bloom.mp3",
  audioMeta: {
    durationSeconds: 30,
    recordedAt: "2026-01-01T02:07:00",
  },
  revisitMemos: undefined,
  sealedUntil: undefined,
  lastResurfacedAt: undefined,
  resurfaceStep: undefined,
};

describe("isMemoSealed", () => {
  it("returns unsealed when sealedUntil is missing or invalid", () => {
    const now = new Date("2026-11-25T12:00:00");
    expect(isMemoSealed({}, now)).toEqual({ sealed: false, daysRemaining: 0 });
    expect(isMemoSealed({ sealedUntil: "not-a-date" }, now)).toEqual({ sealed: false, daysRemaining: 0 });
  });

  it("returns unsealed when sealedUntil is today or in the past", () => {
    const now = new Date("2026-11-25T12:00:00");
    expect(isMemoSealed({ sealedUntil: "2026-11-25" }, now)).toEqual({ sealed: false, daysRemaining: 0 });
    expect(isMemoSealed({ sealedUntil: "2026-11-20" }, now)).toEqual({ sealed: false, daysRemaining: 0 });
  });

  it("returns sealed with daysRemaining when sealedUntil is in the future", () => {
    const now = new Date("2026-11-25T00:00:00");
    expect(isMemoSealed({ sealedUntil: "2027-05-25" }, now)).toEqual({ sealed: true, daysRemaining: 181 });
  });
});

describe("getDueResurfacePiece", () => {
  it("skips pieces without audio or with sealed memos", () => {
    const now = new Date("2026-06-01T12:00:00");
    const noAudio: Artwork = { ...basePiece, id: "no-audio", audioUrl: null };
    const sealed: Artwork = { ...basePiece, id: "sealed", sealedUntil: "2027-01-01" };
    expect(getDueResurfacePiece([noAudio, sealed], now)).toBeNull();
  });

  it("returns null before the 7-day interval has passed", () => {
    const now = new Date("2026-01-06T12:00:00");
    expect(getDueResurfacePiece([basePiece], now)).toBeNull();
  });

  it("returns the piece once 7 days have passed", () => {
    const now = new Date("2026-01-09T12:00:00");
    expect(getDueResurfacePiece([basePiece], now)?.id).toBe("test-piece");
  });

  it("picks the most overdue piece among multiple due pieces", () => {
    const now = new Date("2026-05-01T12:00:00");
    const newer: Artwork = { ...basePiece, id: "newer", dateCreated: "2026-04-01" };
    const older: Artwork = { ...basePiece, id: "older", dateCreated: "2026-01-15" };
    const step2: Artwork = { ...basePiece, id: "step2", dateCreated: "2026-01-01", resurfaceStep: 2 };
    // `older` is at step 0 (7d) -> ~99d overdue; `step2` is at step 2 (90d) -> ~30d overdue
    expect(getDueResurfacePiece([newer, step2, older], now)?.id).toBe("older");
  });

  it("uses the latest revisit memo as the anchor date", () => {
    const now = new Date("2026-02-05T12:00:00");
    const revisited: Artwork = {
      ...basePiece,
      revisitMemos: [
        { id: "r1", audioUrl: "data:audio/webm;base64,A", durationSec: 5, recordedAt: "2026-02-01T10:00:00" },
      ],
    };
    expect(getDueResurfacePiece([revisited], now)).toBeNull();
  });

  it("respects recent snooze/dismissal and resurfaces after the next interval", () => {
    const snoozedAt = "2026-01-10T12:00:00";
    const snoozed: Artwork = {
      ...basePiece,
      lastResurfacedAt: snoozedAt,
      resurfaceStep: nextResurfaceStep(0), // step 1 = 30 days
    };
    // 10 days after snooze -> not due
    expect(getDueResurfacePiece([snoozed], new Date("2026-01-20T12:00:00"))).toBeNull();
    // 31 days after snooze -> due
    expect(getDueResurfacePiece([snoozed], new Date("2026-02-10T12:00:00"))?.id).toBe("test-piece");
  });

  it("caps resurfaceStep at 3 (365 days)", () => {
    expect(nextResurfaceStep(undefined)).toBe(1);
    expect(nextResurfaceStep(0)).toBe(1);
    expect(nextResurfaceStep(1)).toBe(2);
    expect(nextResurfaceStep(2)).toBe(3);
    expect(nextResurfaceStep(3)).toBe(3);
  });
});

describe("formatResurfaceBannerText", () => {
  it("formats an editorial prompt with days, title, and time", () => {
    const now = new Date("2026-04-01T12:00:00");
    expect(formatResurfaceBannerText(basePiece, now)).toBe(
      "90 days since you made Static Bloom at 2 AM — listen back?",
    );
  });
});

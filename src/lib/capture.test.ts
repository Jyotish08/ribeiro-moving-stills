import { describe, expect, it } from "vitest";
import { buildSparkInput } from "./capture";

const empty = { title: "", drive: "", take: null, media: null, liveUrl: null };
const now = new Date(2026, 10, 24, 21, 15);

describe("Quick Spark capture", () => {
  it("always saves a Spark", () => {
    expect(buildSparkInput(empty, now).status).toBe("spark");
  });
  it("generates the fallback title from the local capture time", () => {
    expect(buildSparkInput(empty, now).title).toBe("Spark — Nov 24, 9:15 PM");
  });
  it("uses today's local date and exact capture timestamp without a memo", () => {
    const input = buildSparkInput(empty, now);
    expect(input.dateCreated).toBe("2026-11-24");
    expect(input.audioMeta.recordedAt).toBe(now.toISOString());
  });
  it("keeps an optional title", () => {
    expect(buildSparkInput({ ...empty, title: "  First thought  " }, now).title).toBe("First thought");
  });
  it("preserves the original take and its recording timestamp", () => {
    const take = { audioUrl: "data:audio/webm;base64,abc", recordedAt: "2026-11-24T15:43:00Z", durationSeconds: 12, mimeType: "audio/webm" };
    const input = buildSparkInput({ ...empty, take }, now);
    expect(input.audioUrl).toBe(take.audioUrl);
    expect(input.audioMeta.recordedAt).toBe("2026-11-24T15:43:00Z");
    expect(input.audioMeta.durationSeconds).toBe(12);
  });
});
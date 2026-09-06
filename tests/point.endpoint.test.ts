import { describe, expect, it } from "vitest";
import point from "../netlify/functions/point";

describe("point endpoint validation", () => {
  it("rejects missing or empty coordinates instead of coercing them to zero", async () => {
    const missing = await point(new Request("https://example.test/api/point?model=icon&lat=42"));
    const empty = await point(new Request("https://example.test/api/point?model=icon&lat=42&lon="));
    expect(missing.status).toBe(400);
    expect(empty.status).toBe(400);
  });
});

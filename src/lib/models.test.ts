import { describe, expect, it } from "vitest";
import { isModelId } from "./models";

describe("model ids", () => {
  it("only accepts own forecast model keys", () => {
    expect(isModelId("consensus")).toBe(true);
    expect(isModelId("constructor")).toBe(false);
    expect(isModelId("__proto__")).toBe(false);
    expect(isModelId("gfs")).toBe(false);
  });
});

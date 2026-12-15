import { describe, expect, it } from "vitest";
import { imageType, listingSchema, isSameOrigin } from "./validation";

const valid = { title: "Evening dress", categoryId: "adf0fa85-1ca8-4fac-b292-ae30dc54bb95", serviceAreaId: "0987ce23-b0cd-45ef-a383-6d9203419911", size: "34", replacementValueCents: 200000 };

describe("marketplace submission", () => {
  it("accepts a listing without a description", () => {
    const r = listingSchema.safeParse(valid);
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({ description: "", size: 34 });
  });
  it("accepts half sizes and rejects missing or odd sizes and bad values", () => {
    expect(listingSchema.safeParse({ ...valid, size: "7.5" }).success).toBe(true);
    expect(listingSchema.safeParse({ ...valid, size: "" }).success).toBe(false);
    expect(listingSchema.safeParse({ ...valid, size: "7.3" }).success).toBe(false);
    expect(listingSchema.safeParse({ ...valid, replacementValueCents: -10 }).success).toBe(false);
  });
  it("checks image signatures rather than claimed content type", () => {
    expect(imageType(new Uint8Array([255, 216, 255, 0]))).toBe("image/jpeg");
    expect(imageType(new TextEncoder().encode("<svg>"))).toBeNull();
  });
  it("rejects cross-origin mutations", () => {
    expect(isSameOrigin(new Request("http://localhost:3000/api/listings", { headers: { origin: "http://evil.test" } }))).toBe(false);
    expect(isSameOrigin(new Request("http://localhost:3000/api/listings", { headers: { origin: "http://localhost:3000" } }))).toBe(true);
  });
});

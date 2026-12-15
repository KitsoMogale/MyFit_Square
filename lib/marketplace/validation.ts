import { z } from "zod";
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => { const parsed = new Date(`${value}T00:00:00.000Z`); return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0,10) === value; }, "Enter a valid date");
// Listings ask only for what renters need: title, category, size and value. Description is optional.
export const listingSchema = z.object({
 title: z.string().trim().min(3).max(100), description: z.string().trim().max(3000).optional().default(""),
 categoryId: z.string().uuid(), serviceAreaId: z.string().uuid(),
 size: z.coerce.number().positive("Enter the size.").max(100).refine(v => Number.isInteger(v * 2), "Use whole or half sizes, for example 34 or 7.5."),
 replacementValueCents: z.coerce.number().int().min(100).max(100000000),
});
export const reviewSchema = z.object({ decision: z.enum(["APPROVED","REJECTED"]), verifiedValueCents: z.coerce.number().int().min(100).max(100000000), notes: z.string().trim().min(5).max(1000) });
export function isSameOrigin(request: Request) { const origin=request.headers.get("origin"); return !!origin && origin === new URL(request.url).origin; }
export function imageType(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
 if(bytes.length>=3 && bytes[0]===255 && bytes[1]===216 && bytes[2]===255) return "image/jpeg";
 if(bytes.length>=8 && [137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x)) return "image/png";
 if(bytes.length>=12 && String.fromCharCode(...bytes.slice(0,4))==="RIFF" && String.fromCharCode(...bytes.slice(8,12))==="WEBP") return "image/webp";
 return null;
}

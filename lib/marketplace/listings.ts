import { prisma } from "@/lib/db";
export const publicListingSelect = { id:true, title:true, description:true, size:true, companyOwned:true, replacementValueCents:true, category:{select:{name:true,slug:true}}, serviceArea:{select:{name:true}}, images:{where:{kind:"PHOTO"},select:{id:true},orderBy:{createdAt:"asc" as const}} };
export async function getPublishedListings(category?: string, query?: string) { return prisma.item.findMany({where:{status:"APPROVED",serviceArea:{active:true}, ...(category ? {category:{slug:category}} : {}), ...(query ? {OR:[{title:{contains:query,mode:"insensitive"}},{description:{contains:query,mode:"insensitive"}}]} : {})},select:publicListingSelect,orderBy:{createdAt:"desc"}}); }
/** Who an item is shown as listed by. Company items show the brand, never the admin who added them. */
export function listedBy(item:{companyOwned:boolean}) { return item.companyOwned ? "MyFit Square" : "a MyFit Square member"; }
export function money(cents:number) {return new Intl.NumberFormat("en-ZA",{style:"currency",currency:"ZAR"}).format(cents/100);}

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/authorization";
import { prisma } from "@/lib/db";
import { imageType, isSameOrigin, listingSchema } from "@/lib/marketplace/validation";
import { PRICED_CATEGORIES } from "@/lib/booking/pricing";
import { whiteBackground } from "@/lib/images/white-background";
export const runtime="nodejs";
export const maxDuration=120;
export async function POST(request: Request) {
 const user=await getCurrentUser(); if(!user) return NextResponse.json({error:"Sign in required."},{status:401});
 if(!isSameOrigin(request)) return NextResponse.json({error:"Invalid origin."},{status:403});
 const size=Number(request.headers.get("content-length") || 0); if(!size || size>9_000_000) return NextResponse.json({error:"Upload is too large."},{status:413});
 let form:FormData; try {form=await request.formData();} catch {return NextResponse.json({error:"Invalid submission."},{status:400});}
 const fields=Object.fromEntries([...form.entries()].filter(([,v])=>typeof v==="string")); const parsed=listingSchema.safeParse(fields);
 if(!parsed.success) return NextResponse.json({error:parsed.error.issues[0]?.message || "Check the listing details."},{status:400});
 const photos=form.getAll("photos"); const evidence=form.get("evidence");
 if(photos.length<1 || photos.length>3 || !(evidence instanceof File)) return NextResponse.json({error:"Add 1 to 3 item photos and one image of value evidence."},{status:400});
 const uploads=[...photos.map(file=>({file,kind:"PHOTO"})),{file:evidence,kind:"EVIDENCE"}]; const images:{kind:string;contentType:string;data:Uint8Array<ArrayBuffer>}[]=[];
 for(const {file,kind} of uploads) {if(!(file instanceof File) || file.size===0 || file.size>2_000_000) return NextResponse.json({error:"Each image must be under 2 MB."},{status:400}); const bytes=new Uint8Array(await file.arrayBuffer()); const contentType=imageType(bytes); if(!contentType) return NextResponse.json({error:"Use JPEG, PNG or WebP images."},{status:400}); images.push({kind,contentType,data:bytes});}
 const {availableFrom,availableUntil,...data}=parsed.data;
 const [category,area]=await Promise.all([prisma.category.findFirst({where:{id:data.categoryId,slug:{in:[...PRICED_CATEGORIES]}}}),prisma.serviceArea.findFirst({where:{id:data.serviceAreaId,active:true}})]);
 if(!category || !area) return NextResponse.json({error:"Choose a valid category and active service area."},{status:400});
 // Company-owned items are uploaded by administrators and published straight away; the company keeps 100% of their rental.
 const companyOwned=form.get("companyOwned")==="on";
 if(companyOwned&&!user.roles.some(r=>r.role==="ADMIN")) return NextResponse.json({error:"Only administrators can add company-owned items."},{status:403});
 // Item photos get a plain white background (done locally). Value evidence is kept exactly as uploaded.
 for(const image of images) if(image.kind==="PHOTO") Object.assign(image,await whiteBackground(image.data).then(({data,contentType})=>({data,contentType})).catch(()=>({})));
 const item=await prisma.$transaction(async tx=>{const created=await tx.item.create({data:{...data,ownerId:user.id,companyOwned,status:companyOwned?"APPROVED":"PENDING_REVIEW",...(companyOwned?{reviewedAt:new Date(),reviewedById:user.id,reviewNotes:"Company-owned item added by an administrator."}:{}),availableFrom:new Date(`${availableFrom}T00:00:00.000Z`),availableUntil:new Date(`${availableUntil}T00:00:00.000Z`),images:{create:images}},select:{id:true}}); await tx.auditLog.create({data:{actorId:user.id,action:companyOwned?"COMPANY_ITEM_ADDED":"LISTING_SUBMITTED",entityType:"Item",entityId:created.id}}); return created;});
 return NextResponse.json({id:item.id},{status:201});
}

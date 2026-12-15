import { prisma } from "@/lib/db";

/**
 * Maps a verified Firebase sign-in to a MyFit Square user.
 * Callers must pass only identities with a verified email (see eligibleFirebaseIdentity).
 */
export async function resolveFirebaseAccount(claims:{uid:string;email:string;name?:unknown}) {
 const email=claims.email.trim().toLowerCase();
 const existing=await prisma.user.findUnique({where:{firebaseUid:claims.uid}});
 if(existing)return {id:existing.id,name:existing.name,email:existing.email};
 const byEmail=await prisma.user.findUnique({where:{email}});
 if(byEmail){
  // Re-link after a Firebase project change: a Firebase-created account (no local password) whose old
  // Firebase link was cleared is claimed by the first verified sign-in with the same email.
  // Accounts still linked to another UID, and local password accounts, are never taken over by email.
  if(byEmail.firebaseUid!==null||byEmail.passwordHash)return null;
  const linked=await prisma.user.updateMany({where:{id:byEmail.id,firebaseUid:null},data:{firebaseUid:claims.uid}});
  return linked.count===1?{id:byEmail.id,name:byEmail.name,email:byEmail.email}:null;
 }
 try {const created=await prisma.user.create({data:{firebaseUid:claims.uid,email,name:typeof claims.name==="string"?claims.name.slice(0,100):null,roles:{create:{role:"CUSTOMER"}}}});return {id:created.id,name:created.name,email:created.email};}catch{return null;}
}

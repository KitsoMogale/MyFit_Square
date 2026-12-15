import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { prisma } from "@/lib/db";
import { credentialsSchema } from "@/lib/validation";
import { firebaseAdminAuth } from "@/lib/firebase/admin";
import { eligibleFirebaseIdentity } from "@/lib/firebase/identity";
import { resolveFirebaseAccount } from "@/lib/firebase/accounts";

export const { handlers, auth, signIn, signOut } = NextAuth({
  // Stay signed in for 30 days; the session is renewed while the site is in use.
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60, updateAge: 24 * 60 * 60 },
  pages: { signIn: "/login" },
  providers: [
    Credentials({id:"legacy",name:"Existing local account",credentials:{email:{},password:{}},async authorize(input){const parsed=credentialsSchema.safeParse(input);if(!parsed.success)return null;const user=await prisma.user.findUnique({where:{email:parsed.data.email}});if(!user?.passwordHash||!(await compare(parsed.data.password,user.passwordHash)))return null;return {id:user.id,name:user.name,email:user.email};}}),
    Credentials({id:"firebase",name:"Firebase",credentials:{idToken:{}},async authorize(input){
      if(typeof input?.idToken!=="string"||input.idToken.length>8192)return null;
      let claims; try{claims=await firebaseAdminAuth().verifyIdToken(input.idToken);}catch{return null;}
      if(!eligibleFirebaseIdentity(claims)||!claims.email)return null;
      return resolveFirebaseAccount({uid:claims.uid,email:claims.email,name:claims.name});
    }}),
  ],
  callbacks:{jwt({token,user}){if(user?.id)token.sub=user.id;return token;},session({session,token}){if(session.user&&token.sub)session.user.id=token.sub;return session;}},
});

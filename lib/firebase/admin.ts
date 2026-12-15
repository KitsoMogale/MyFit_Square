import "server-only";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
export function firebaseAdminAuth(){const projectId=process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;if(!projectId)throw new Error("Firebase project is not configured.");const app=getApps().find(a=>a.name==="myfit-auth")??initializeApp({projectId},"myfit-auth");return getAuth(app);}

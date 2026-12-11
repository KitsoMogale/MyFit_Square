# Firebase sign-in

MyFit Square uses Firebase Authentication for new email/password and Google sign-ins. PostgreSQL remains the source of application roles and marketplace data. Images and private evidence still use the development database; Firebase Storage and Cloudinary are not configured.

## Configuration

In Firebase Authentication, enable Email/Password and Google under Sign-in method. In Authentication settings, add `localhost` under Authorized domains for local testing; add each real deployment domain before using Google sign-in there. In the project web-app settings, copy the public web configuration values into the `NEXT_PUBLIC_FIREBASE_*` variables in `.env.local` (see `.env.example`). Restart the development server after changes. Do not place service-account keys, passwords or private keys in the repository. Set Firebase password policy to at least 12 characters in the Firebase console before launch.

Email/password registration sends an email verification link. The user must verify before signing in. Google sign-in uses a popup. The browser gives a Firebase ID token to MyFit Square's Auth.js credentials endpoint; the server verifies its signature, project, expiry, recent sign-in time and verified email, then creates a local CUSTOMER account linked by Firebase UID. Server authorization uses current database roles, not client-provided role claims. Firebase token verification here does not perform a revocation check and does not use privileged service-account credentials. Configure revocation handling, abuse controls and an account-recovery flow before production.

## Existing accounts

Existing MyFit Square password accounts remain accessible through the existing-local-account option on the login page. Firebase users are not automatically connected to older accounts just because their email addresses match; this avoids granting an existing account's privileges based only on an email match. A verified, authenticated linking or migration process must be built before moving real users. Existing accounts and listing records are not deleted. New local-password registration is disabled.

## Security and production

Firebase web configuration values are public identifiers, not server credentials. Restrict the API key as appropriate in Google Cloud without breaking Firebase Authentication, configure authorized domains, and verify email templates and password policies. Google sign-in can fail when popups are blocked or the current domain is not authorized. Do not treat email verification as government identity verification. Public bookings remain closed.

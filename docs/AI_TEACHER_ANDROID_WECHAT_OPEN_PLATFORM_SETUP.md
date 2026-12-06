# SOC THINK Teacher Android: WeChat Open Platform Setup

The teacher Android app must use the **WeChat OpenSDK mobile-app flow**. Do not send a phone user to the website QR-login page.

## 1. Register the correct WeChat application

In WeChat Open Platform, create/register an **Android mobile application** for package:

- Android application ID: `dev.socthink.assistant`
- Callback component: `dev.socthink.assistant.wxapi.WXEntryActivity`

Use the same WeChat Open Platform account that owns the existing SOC THINK website application and Official Account application. The Android app must be associated with that same Open Platform account so WeChat can return a common UnionID. If the Android authorization response has no UnionID, the backend intentionally rejects it rather than silently creating a second SOC THINK account.

Do not reuse:
- `WECHAT_WEBSITE_APPID`: this is the website QR-connect application.
- `WECHAT_OPEN_APPID`: this is currently used by the Official Account OAuth flow.

They are different WeChat application types and are not substitutes for the Android mobile AppID.

## 2. Configure the Android build

Set the public Android AppID at build time:

- `WECHAT_ANDROID_APP_ID`

This AppID is embedded in the APK and is not a secret. The build validates the expected WeChat AppID format and uses the pinned Tencent OpenSDK Android artifact.

The Android package name and signing certificate configured in WeChat Open Platform must match the APK that will be installed. Use the release signing certificate for production; do not register a temporary debug certificate as the permanent production identity.

## 3. Configure the server

Set these values in the central SOC THINK server's protected systemd environment:

- `WECHAT_ANDROID_APPID`: the Android mobile application's AppID.
- `WECHAT_ANDROID_SECRET`: the Android mobile application's AppSecret; server-side only, never embed it in the APK.

Keep the existing website and Official Account credentials unchanged.

## 4. Production gates

Before enabling the native login endpoint:

1. Apply platform migrations `016_ai_teacher_native_codes.sql` `017_ai_teacher_native_sessions.sql` and `018_ai_teacher_wechat_attempts.sql` using the authorized database migration owner.
2. Configure the shared central-to-teacher backend key on both services.
3. Configure the central subject-signing key.
4. Enable `SOCTHINK_AI_TEACHER_ENABLED=1` and `SOCTHINK_AI_TEACHER_NATIVE_ENABLED=1`.
5. Set `SOCTHINK_AI_TEACHER_SELF_REGISTER` deliberately. Leave it disabled unless teacher self-enrollment is the intended onboarding policy.
6. Deploy the PostgreSQL-backed teacher API and its Nginx routes.
7. Verify a real WeChat Android authorization, UnionID account match, native session exchange, restart recovery, logout and revocation.

The backend rejects native login if the Android AppID/secret are missing, if UnionID is absent, if account identity conflicts, or if native-session migrations/configuration are unavailable.


### Native attempt protocol
Before starting OpenSDK, Android sends state and SHA-256 verifier challenge to the teacher backend. The central service registers a five-minute PostgreSQL attempt. Exchange supplies code, state and verifier; atomic deletion must succeed before contacting WeChat. Wrong verifier, unregistered/expired state, and replay fail without provider calls. A failed provider call requires a new attempt. This application-side binding is not provider-side PKCE. Public endpoints still require deployment-level rate limiting.

### Teacher registration and consent
Android-created identities have zero/unrecorded parent-terms and guardian-confirmation timestamps; linking an existing account preserves its existing consent fields. With self-registration disabled, unknown Android identities are rejected before an account row is written. Central identity alone confers no teacher access. Product self-enrollment is still gated by the existing explicit feature flag and grants only the personal teacher role. Keep that flag off in production until the actual teacher terms/privacy acceptance UI and receipt are verified; this change does not implement or infer consent.

### Versioned teacher login consent
Migration 019 adds attempt consent version and server timestamp plus a separate immutable account/version receipt. Native issue requires explicit true and the current version; an expired or pre-migration attempt cannot mint a receipt. Only verified active WeChat identities get receipts, before any teacher self-enrollment. The Android and central disclosure text must match the version. This is a teacher login disclosure, not permission to record students. Candidate legal text is not a complete production privacy policy; finalize retention, deletion/export, processor list and contact channel before pilot activation. Existing browser login flows retain their prior behavior; production self-enrollment stays disabled.

## Independent teacher email login (R135)
The teacher native authentication feature no longer depends on WeChat configuration.
Use migration 020 in the central platform database; do not apply it to the
teacher business database. The mailer uses the existing central SMTP/Resend
adapter. Teacher email challenges are HMAC protected, ten-minute, one-use
and device-verifier-bound. Consent version is teacher-20261206-v2.

Production SMTP onboarding:
1. Owner selects a dedicated, existing sender at socthink.cn. In Tencent enterprise
   mail, permit client SMTP access and obtain a revocable client authorization code.
2. An authorized operator runs:
   python3 ops/release/prepare_teacher_email_env.py --output /path/to/new/private-staging.env --test-recipient authorized-test-mailbox@example.test
   Replace the example recipient with a real authorized test mailbox. The script
   prompts for sender and credential in the local terminal, verifies TLS and SMTP
   authentication, and writes a new mode-0600 staging file only after success.
   Never paste credentials into chat, Git, or command arguments. Omit the optional
   test recipient for authentication-only verification.
3. Verify receipt in the target mailbox. SMTP acceptance is not proof of delivery.
4. Approved production deployment integrates the protected file into the existing
   central service; retain the previous environment, release and rollback records.
   Do not activate teacher native or self-registration flags until the actual
   service account, central/teacher runtime, policy and endpoint tests are ready.
   Never enable development outbox in production.
5. Do not rotate the email-code key during active OTP requests unless invalidation
   is intentional. Do not change existing MX/SPF records merely to enable SMTP.

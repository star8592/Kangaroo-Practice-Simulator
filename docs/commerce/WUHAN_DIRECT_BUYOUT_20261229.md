# Wuhan 2027 middle-school English listening/speaking — direct web purchase

One product: wuhan_2027_speaking_buyout_v1, 3990 CNY minor units, one-time,
content ID english-speaking:wuhan-2027, existing exam-item entitlement ledger.
Customer: /assessments/english-speaking/wuhan-buyout .
Existing payment API performs the official Native checkout; no card, XHS,
second merchant, credential duplication or fake payment pathway.

## Release order
1. Publish the purchase page and the existing `/api/platform/billing/me` handler
   from main using the existing publisher; verify production release SHA and
   the read-only account-entitlement response. No new Next API route is added.
   Draft SKU SQL is deliberately not auto-applied and does not enable sales.
2. Publish matching AccentLab exam UI candidate (branch
   feat/wuhan-direct-buyout-access-20261229) using its existing rollback-capable publisher.
   Start checks the same-origin `/api/platform/billing/me` entitlement response.
   The same existing endpoint validates Nginx `auth_request` requests via the
   internal original-URI header, including direct entry and region-picker entry.
   Apply the exact-route nginx candidate as part of normal release after nginx -t
   and rollback copy. Production upstream 127.0.0.1:3000 and auth_request module
   were verified on 2026-12-29. Test Wuhan direct entry and other city paths.
3. Validate browser: anonymous, unpaid, authentic paid, cross-account, revoked,
   disabled/re-enabled. Activate enforcement only after guard paths agree; no
   production flags have been changed by this branch. Seed draft and attest
   actual delivery and content rights before enabling the one SKU.
4. Existing verified merchant checkout and owner-approved controlled purchase
   establish real payment + actual exam use + My Account replay, then allow customers.
   Keep the existing reconciliation worker running. Never fabricate payment.
5. Rollback: disable only Wuhan SKU to pause new orders while continuing to
   honor existing grants, then rollback release if necessary. Turning off
   enforcement intentionally restores historical preview, not revocation.

## Scope / limitations
Historical publicly served exam bundles are not confidential; the application
entry and start flow enforces account access, not DRM against extraction of
already-public JS/audio. A verified deployed browser + entry-gate test is still
required. Do not claim that public exam assets have become private. Any stronger
paid-only content needs authenticated delivery and an independent asset review.
This branch does not alter other city products, teacher workflows or XHS code.

## Evidence
Production audit: official payment configuration + reconciliation enabled,
one paid historic ledger row, no Wuhan SKU. No actual charge made.
Isolated PostgreSQL CI: disabled draft, wrong amount, pending, synthetic verified
receipt, idempotency, purchaser/stranger, duplicate order, refund, direct-entry
authorization and other-city preservation. The site-page audit registers the
noindex buyout page; the Next/Rust boundary stays at zero new business routes.
Source unit, TypeScript, existing
Native boundary/transport/flags and digital-policy tests passed.
Real customer payment remains unverified.


## Production Rust runtime

The existing catalogue API remains on loopback port 37871. Commerce runs as a separate systemd process on 127.0.0.1:37872 with a dedicated service identity, no catalogue-file access, its own HMAC/key-ring environment file, and the existing restricted billing DB role. The installer refuses pre-existing state and rolls back an unsuccessful install. All activation flags remain OFF by default. See ops/payment/PRODUCTION_ACTIVATION.md.

# Wuhan 2027 middle-school English listening/speaking — direct web purchase

One product: wuhan_2027_speaking_buyout_v1, 3990 CNY minor units, one-time,
content ID english-speaking:wuhan-2027, existing exam-item entitlement ledger.
Customer: /assessments/english-speaking/wuhan-buyout .
Existing payment API performs the official Native checkout; no card, XHS,
second merchant, credential duplication or fake payment pathway.

## Release order
1. Publish central Next APIs/purchase page from main using existing publisher and
   verify production release SHA and read-only access/authorize endpoint.
   Draft SKU SQL is deliberately not auto-applied and does not enable sales.
2. Publish matching AccentLab exam UI candidate (branch
   feat/wuhan-direct-buyout-access-20261229) using its existing rollback-capable publisher.
   Start checks the same-origin authorize endpoint, including region-picker entry.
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
Isolated PostgreSQL: disabled draft, wrong amount, pending, official-receipt
fixture, idempotency, purchaser/stranger, duplicate order, refund, direct-entry
authorization and other-city preservation. Source unit, TypeScript, existing
Native boundary/transport/flags and digital-policy tests passed.
Real customer payment remains unverified.

import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "keai-access-test-"));
process.env.SOCTHINK_USER_DATA_DIR = dataDir;

async function main() {
try {
  const parentAuth = await import("../src/lib/parent-auth");
  const auth = await import("../src/lib/auth");

  const makeParent = (suffix: string) => parentAuth.createParent({
    email: `keai-access-${suffix}@example.test`,
    name: "数学成长测试家长",
    passwordHash: parentAuth.hashPassword(crypto.randomBytes(24).toString("base64url")),
    termsAcceptedAt: Date.now(),
    guardianConfirmedAt: Date.now(),
  });

  const owner = makeParent("owner");
  const other = makeParent("other");
  const scopeId = auth.familyPracticeScopeId(owner.id);
  const familyToken = auth.createFamilyPracticeSessionToken(owner.id);

  assert.equal(auth.familySessionBelongsToParent(familyToken, owner.id)?.id, scopeId);
  assert.equal(auth.familySessionBelongsToParent(familyToken, other.id), null);

  const caregiverToken = auth.createKeaiShareToken(owner.id, scopeId, "caregiver");
  const teacherToken = auth.createKeaiShareToken(owner.id, scopeId, "teacher");
  assert.deepEqual(auth.keaiShareGrantFromToken(caregiverToken), {
    role: "caregiver", parentId: owner.id, scopeId,
  });
  assert.deepEqual(auth.keaiShareGrantFromToken(teacherToken), {
    role: "teacher", parentId: owner.id, scopeId,
  });
  assert.equal(auth.keaiShareGrantFromToken(caregiverToken)?.scopeId, scopeId);

  parentAuth.rotateParentKeaiAccessVersion(owner.id);
  assert.equal(auth.keaiShareGrantFromToken(caregiverToken), null);
  assert.equal(auth.keaiShareGrantFromToken(teacherToken), null);
  assert.equal(auth.familySessionBelongsToParent(familyToken, owner.id)?.id, scopeId,
    "revoking share grants must not log the parent out");

  const publicParent = parentAuth.parentFromSessionToken(parentAuth.createParentSessionToken(owner.id));
  assert.ok(publicParent);
  assert.equal("keaiAccessVersion" in publicParent, false,
    "private share-revocation metadata must never be serialized");
  const parentLookup = parentAuth.parentByEmail("keai-access-owner@example.test");
  assert.ok(parentLookup);
  assert.equal("keaiAccessVersion" in parentLookup, false,
    "parent lookup helpers must not expose private share-revocation metadata");

  console.log("KEAI_ACCESS_AUTH_TESTS=PASS");
} finally {
  fs.rmSync(dataDir, { recursive: true, force: true });
}
}
void main();

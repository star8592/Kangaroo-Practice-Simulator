import assert from "node:assert/strict";
import {recoverActivationCode,sealActivationCode} from "../src/lib/activation-vault";

process.env.SOCTHINK_ACTIVATION_ENCRYPTION_KEY_V1="11".repeat(32);
process.env.SOCTHINK_ACTIVATION_LOOKUP_KEY_V1="22".repeat(32);
const issued=sealActivationCode("order-bound-id-1",1);
assert.match(issued.code,/^[a-f0-9]{32}$/);
assert.equal(issued.sealed.length,60);
assert.equal(issued.lookup.length,32);
assert.equal(recoverActivationCode("order-bound-id-1",1,issued.sealed,issued.lookup),issued.code);
assert.throws(()=>recoverActivationCode("different-order",1,issued.sealed,issued.lookup));
const tampered=Buffer.from(issued.sealed);
tampered[17]^=0x40;
assert.throws(()=>recoverActivationCode("order-bound-id-1",1,tampered,issued.lookup));
assert.throws(()=>recoverActivationCode("order-bound-id-1",2,issued.sealed,issued.lookup));
console.log("ACTIVATION_VAULT=PASS AES-256-GCM AAD binding HMAC lookup tamper detection key versioning");

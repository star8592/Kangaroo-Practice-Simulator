import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const dir = process.env.SOCTHINK_KEAI_DATA_DIR?.trim()
  ? path.resolve(process.env.SOCTHINK_KEAI_DATA_DIR)
  : path.join(process.cwd(), "private", "keai");
const file = path.join(dir, "access-codes.json");
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

if (fs.existsSync(file)) {
  console.log("KEAI_ACCESS_ALREADY_INITIALIZED");
  process.exit(0);
}

const roles = ["caregiver", "parent", "teacher"];
const codes = Object.fromEntries(roles.map((role) => [role, crypto.randomBytes(24).toString("base64url")]));
const hashes = Object.fromEntries(roles.map((role) => [role, crypto.createHash("sha256").update(codes[role]).digest("hex")]));
const temporary = file + "." + process.pid + ".tmp";
fs.writeFileSync(temporary, JSON.stringify(hashes, null, 2), { flag: "wx", mode: 0o600 });
fs.renameSync(temporary, file);
console.log("KEAI_ACCESS_CODES_CREATED_ONCE");
console.log(JSON.stringify(codes, null, 2));

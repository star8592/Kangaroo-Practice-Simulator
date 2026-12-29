import {createCipheriv,createDecipheriv,createHmac,randomBytes,timingSafeEqual} from "node:crypto";

function key(name:string):Buffer {
  const raw=process.env[name]?.trim()||"";
  if(!/^[a-f0-9]{64}$/i.test(raw))throw new Error("ACTIVATION_KEY_MISCONFIGURED");
  return Buffer.from(raw,"hex");
}
export function activationKeys(version:number) {
  if(!Number.isInteger(version)||version<1||version>4)throw new Error("ACTIVATION_KEY_VERSION");
  return {
    encryption:key(`SOCTHINK_ACTIVATION_ENCRYPTION_KEY_V${version}`),
    lookup:key(`SOCTHINK_ACTIVATION_LOOKUP_KEY_V${version}`)
  };
}
export function sealActivationCode(orderBinding:string,version:number) {
  const keys=activationKeys(version);
  const code=randomBytes(16).toString("hex");
  const nonce=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",keys.encryption,nonce);
  cipher.setAAD(Buffer.from(orderBinding,"utf8"));
  const encrypted=Buffer.concat([cipher.update(code,"utf8"),cipher.final()]);
  const sealed=Buffer.concat([nonce,encrypted,cipher.getAuthTag()]);
  const lookup=createHmac("sha256",keys.lookup).update(code,"utf8").digest();
  return {code,sealed,lookup};
}
export function recoverActivationCode(orderBinding:string,version:number,sealed:Buffer,lookup:Buffer):string {
  const keys=activationKeys(version);
  if(sealed.length!==60||lookup.length!==32)throw new Error("ACTIVATION_CODE_CORRUPT");
  const nonce=sealed.subarray(0,12);
  const encrypted=sealed.subarray(12,44);
  const tag=sealed.subarray(44,60);
  const decipher=createDecipheriv("aes-256-gcm",keys.encryption,nonce);
  decipher.setAAD(Buffer.from(orderBinding,"utf8"));
  decipher.setAuthTag(tag);
  const code=Buffer.concat([decipher.update(encrypted),decipher.final()]).toString("utf8");
  const actual=createHmac("sha256",keys.lookup).update(code,"utf8").digest();
  if(actual.length!==lookup.length||!timingSafeEqual(actual,lookup))throw new Error("ACTIVATION_CODE_CORRUPT");
  return code;
}

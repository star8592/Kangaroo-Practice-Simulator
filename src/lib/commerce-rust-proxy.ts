import {createHmac} from "node:crypto";

type ProxyResult={status:number;body:Record<string,unknown>};

export async function proxyCommerceRust(path:string,payload:Record<string,unknown>):Promise<ProxyResult>{
  if(!["/internal/commerce/issue-code","/internal/commerce/issue-test-code","/internal/commerce/issue-gift-code","/internal/commerce/revoke-gift-code","/internal/commerce/redeem","/internal/commerce/revoke-code","/internal/commerce/lookup-activation"].includes(path))
    return {status:400,body:{error:"INVALID_INTERNAL_PATH"}};
  const rawKey=process.env.SOCTHINK_COMMERCE_INTERNAL_HMAC_KEY?.trim()||"";
  if(!/^[a-f0-9]{64}$/i.test(rawKey))return {status:503,body:{error:"COMMERCE_INTERNAL_AUTH_UNAVAILABLE"}};
  let base:URL;
  try{
    base=new URL(process.env.SOCTHINK_RUST_COMMERCE_INTERNAL_URL||"http://127.0.0.1:37872");
    if(base.protocol!=="http:"||!["127.0.0.1","localhost","[::1]","::1"].includes(base.hostname)||
      base.username||base.password||base.search||base.hash||!(base.pathname==="/"||base.pathname===""))
      throw new Error("not a loopback URL");
  }catch{return {status:503,body:{error:"COMMERCE_INTERNAL_URL_INVALID"}}}
  const body=JSON.stringify(payload);
  if(Buffer.byteLength(body,"utf8")>8192)return {status:413,body:{error:"REQUEST_TOO_LARGE"}};
  const timestamp=Math.floor(Date.now()/1000).toString();
  const signature=createHmac("sha256",Buffer.from(rawKey,"hex"))
    .update(timestamp+"\n"+path+"\n"+body,"utf8").digest("hex");
  try{
    const response=await fetch(new URL(path,base),{
      method:"POST",cache:"no-store",signal:AbortSignal.timeout(6000),
      headers:{"content-type":"application/json","x-socthink-timestamp":timestamp,"x-socthink-signature":signature},
      body
    });
    let result:unknown;
    try{result=await response.json()}catch{result={error:"COMMERCE_RESPONSE_INVALID"}}
    return {status:response.status,body:result&&typeof result==="object"?result as Record<string,unknown>:{error:"COMMERCE_RESPONSE_INVALID"}};
  }catch{return {status:503,body:{error:"COMMERCE_INTERNAL_UNAVAILABLE"}}}
}

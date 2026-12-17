import {isSiteOwner} from "@/lib/site-owner";
import {NextRequest,NextResponse} from "next/server";
import {createParentSessionToken,parentFromSessionToken,PARENT_SESSION_COOKIE,PARENT_SESSION_TTL_SECONDS} from "@/lib/parent-auth";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 const u=parentFromSessionToken(req.cookies.get(PARENT_SESSION_COOKIE)?.value);
 // Nginx internal auth_request probe for the private HongGuo sub-application.
 // It reuses the existing WeChat owner binding and does not add a new API route.
 // The header is only a selector; possession of the valid owner session remains mandatory.
 if(req.headers.get("x-socthink-private-resource-auth")==="hongguo"){
  const headers={"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","X-Content-Type-Options":"nosniff"};
  if(!u)return new NextResponse(null,{status:401,headers});
  if(!isSiteOwner(u))return new NextResponse(null,{status:403,headers});
  return new NextResponse(null,{status:204,headers});
 }
 if(!u)return NextResponse.json({error:"not logged in"},{status:401,headers:{"Cache-Control":"no-store"}});
 const r=NextResponse.json({user:u,siteAdmin:isSiteOwner(u)},{headers:{"Cache-Control":"no-store"}});
 r.cookies.set(PARENT_SESSION_COOKIE,createParentSessionToken(u.id),{
  httpOnly:true,sameSite:"strict",secure:req.nextUrl.protocol==="https:",path:"/",
  domain:req.nextUrl.hostname==="socthink.cn"||req.nextUrl.hostname.endsWith(".socthink.cn")?".socthink.cn":undefined,
  maxAge:PARENT_SESSION_TTL_SECONDS,
 });
 return r;
}

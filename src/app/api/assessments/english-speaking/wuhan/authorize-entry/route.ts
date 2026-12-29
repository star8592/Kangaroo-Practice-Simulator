import {NextRequest,NextResponse} from "next/server";
import {GET as authorize} from "../authorize/route";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0",Vary:"Cookie"};
// The internal nginx location overwrites this header with the original URI.
// This endpoint exposes no content or grant. Browser start checks use the
// strict /authorize endpoint, never this forwarding-specific one.
export async function GET(req:NextRequest){
  const original=req.headers.get("x-socthink-exam-original-uri");
  if(!original||!original.startsWith("/"))return new NextResponse(null,{status:403,headers});
  let url:URL;
  try{url=new URL(original,"https://socthink.cn");}catch{return new NextResponse(null,{status:403,headers});}
  if(url.origin!=="https://socthink.cn"||url.pathname!=="/english/pronunciation/app/exam-simulator")
    return new NextResponse(null,{status:403,headers});
  if(!url.searchParams.getAll("paper").includes("wuhan-2027"))
    return new NextResponse(null,{status:204,headers});
  return authorize(req);
}

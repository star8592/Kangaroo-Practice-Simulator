import {NextRequest,NextResponse} from "next/server";
import {GET as access} from "../access/route";
import {wuhanExamDeliveryEnforced} from "@/lib/wuhan-exam-commerce";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0",Vary:"Cookie"};
// The reverse proxy uses this same-origin subrequest before serving a paid
// Wuhan application entry. Disabled delivery preserves the historical preview.
export async function GET(req:NextRequest){
  if(!wuhanExamDeliveryEnforced())return new NextResponse(null,{status:204,headers});
  const response=await access(req);
  if(!response.ok)return new NextResponse(null,{status:503,headers});
  const status=await response.json();
  return new NextResponse(null,{status:status.owned===true?204:status.authenticated?403:401,headers});
}

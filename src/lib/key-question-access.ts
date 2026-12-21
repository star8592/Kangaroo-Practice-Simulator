import type {NextRequest} from "next/server";
import type {PublicStudent} from "./auth";
import {userFromRequest} from "./auth";
import {parentFromSessionToken,PARENT_SESSION_COOKIE} from "./parent-auth";
import {familyOwnsStudent} from "./family-store";
import {billingConfigured,verifiedParentsForStudent,verifiedKeyQuestionMembershipForParent} from "./billing-ledger";
import {familyPracticeScopeId} from "./auth";

export async function keyQuestionMembershipOwner(request:NextRequest,user:PublicStudent|null=userFromRequest(request)){
  if(!user||user.role==="admin")return {user,ownerId:null as string|null,membership:null,billingAvailable:billingConfigured()};
  const configured=billingConfigured();
  if(!configured)return {user,ownerId:null as string|null,membership:null,billingAvailable:false};
  const parent=parentFromSessionToken(request.cookies.get(PARENT_SESSION_COOKIE)?.value);
  const owners:string[]=[];
  if(parent?.active&&(user.id===familyPracticeScopeId(parent.id)||familyOwnsStudent(parent.id,user.id)))
    owners.push(parent.id);
  if(user.role==="student"&&owners.length===0){
    try{
      const linked=await verifiedParentsForStudent(user.id);
      for(const id of linked)if(familyOwnsStudent(id,user.id)&&!owners.includes(id))owners.push(id);
    }catch{
      return {user,ownerId:null as string|null,membership:null,billingAvailable:false};
    }
  }
  for(const ownerId of owners){
    try{
      const membership=await verifiedKeyQuestionMembershipForParent(ownerId);
      if(!membership.available)return {user,ownerId:null as string|null,membership:null,billingAvailable:false};
      if(membership.active)return {user,ownerId,membership,billingAvailable:true};
    }catch{
      return {user,ownerId:null as string|null,membership:null,billingAvailable:false};
    }
  }
  return {user,ownerId:null as string|null,membership:null,billingAvailable:true};
}

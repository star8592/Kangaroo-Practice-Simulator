import type {Metadata} from "next";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import ArithmeticDashboard from "@/components/ArithmeticDashboard";
import {SESSION_COOKIE,userFromSessionToken} from "@/lib/auth";
export const metadata:Metadata={title:"数学计算训练｜SOC THINK",description:"进入原有1—12年级数学计算、口算与巧算训练。",alternates:{canonical:"/math/training/calculation"}};
export default async function MathCalculationTraining(){const jar=await cookies();const user=userFromSessionToken(jar.get(SESSION_COOKIE)?.value);if(!user)redirect('/api/auth/guest/start?next=/math/training/calculation');return <ArithmeticDashboard user={user}/>;}

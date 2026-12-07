import type { Metadata } from "next";
import {TEACHER_LOGIN_TERMS,TEACHER_LOGIN_CONSENT_VERSION} from "@/lib/ai-teacher-login-policy";

export const metadata: Metadata = {
  title: "用户协议 | SOC THINK",
  description: "阅读 SOC THINK 考试测评、数字资料、在线学习服务的用户使用条款。",
  alternates: { canonical: "/terms" },
};

import Link from "next/link";
export default function TermsPage(){
  return <div className="legal-page">
    <h1>用户协议</h1>
    <p>SOCTHINK 提供考试、数字资料、在线测评及学习服务。网站通过微信账号提供便捷使用，未成年人应在监护人指导下使用及购买付费商品。</p>
    <h2>账号与安全</h2>
    <p>请妥善保管微信账号及设备，不得冒用他人身份。线上学习和数字商品购买采用同一个已验证的微信买家账号，不要求额外创建学生或家庭账户。</p>
    <h2>商品、履约及售后</h2>
    <p>付费考试、试卷和下载资料均须在购买前展示实际内容、价格、格式、适用范围及交付方式。数字内容按约交付／服务开始履行后不支持无理由退款；不提供用户自助退款。法定异常依法处理，详见 <Link href="/digital-purchase-policy">数字商品购买与售后规则</Link>。</p>
    <p>商品不能正常交付、与说明严重不符或存在依法应承担责任的问题，用户仍可依法主张相应权利；不得用格式条款排除法律规定的消费者权益。</p>
    <h2>合理使用</h2>
    <p>不得破坏服务、绕过授权、批量抓取受保护题库或传播无权分发的受版权保护资料。</p>
  <h2>学情助手教师使用补充条款</h2><p>{TEACHER_LOGIN_TERMS}</p><p>版本：{TEACHER_LOGIN_CONSENT_VERSION}（试点候选说明）</p></div>;
}

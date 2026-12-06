import type { Metadata } from "next";
import {TEACHER_LOGIN_PRIVACY,TEACHER_LOGIN_CONSENT_VERSION} from "@/lib/ai-teacher-login-policy";

export const metadata: Metadata = {
  title: "隐私政策 | SOC THINK",
  description: "了解 SOC THINK 考试与学习平台如何处理账号、训练记录及必要的安全信息。",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage(){return <div className="legal-page"><h1>隐私政策</h1><p>Socthink 仅为提供账号、学习训练、学习报告和安全保障而处理必要信息。</p><h2>家长账号</h2><p>家长邮箱用于注册验证、登录安全和密码找回。验证码仅短期有效，服务端只保存验证码哈希。</p><h2>学生数据</h2><p>学生档案可能包含姓名或昵称、年级、学校（可选）、训练记录、答题行为与学习分析。学生无需提供个人邮箱。</p><h2>安全措施</h2><p>密码与 PIN 使用单向哈希保存；登录会话使用 HttpOnly Cookie；敏感认证操作设有限流和一次性验证码。</p><p>正式商用前，本政策将继续补充数据保存期限、删除/导出机制、第三方处理者与联系渠道。</p><h2>学情助手教师隐私补充说明</h2><p>{TEACHER_LOGIN_PRIVACY}</p><p>版本：{TEACHER_LOGIN_CONSENT_VERSION}（试点候选说明）</p></div>}

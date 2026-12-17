import type { Metadata } from "next";
import KeaiApp from "./KeaiApp";

export const metadata: Metadata = {
  title: "小小数字探险家 · Little Number Lab",
  description: "为学龄前儿童设计的互动数学探索：数数、数量关系、数字顺序与个性化练习。",
  robots: { index: false, follow: false },
};

export default function KeaiPage() {
  return <KeaiApp />;
}

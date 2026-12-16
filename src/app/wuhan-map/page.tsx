import type { Metadata } from "next";
import WuhanMarketMapClient from "@/components/WuhanMarketMapClient";

export const metadata: Metadata = {
  title: "武汉教培市场动态地图 | SOC THINK",
  description: "以官方名单、机构主体、校区、课程和市场证据为基础的武汉教育培训市场地理情报平台。",
  alternates: { canonical: "/wuhan-map" },
  robots: { index: false, follow: false, noarchive: true }
};

export default function WuhanMarketMapPage() {
  return <WuhanMarketMapClient />;
}

import type { Metadata } from "next";
import KeaiDashboard from "../KeaiDashboard";

export const metadata: Metadata = {
  title: "可爱数学成长中心 · Little Number Lab",
  robots: { index: false, follow: false },
};

export default function KeaiDashboardPage() {
  return <KeaiDashboard />;
}

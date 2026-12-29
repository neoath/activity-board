import type { Metadata } from "next";
import { ActivityBoardApp } from "@/components/ActivityBoardApp";

export const metadata: Metadata = {
  title: "工作负载只读视图 — Activity Board",
  description: "实时查看个人工作排期、每日工时水位与来源负载分布（只读分享页）。",
};

export default function PublicSharePage() {
  return <ActivityBoardApp mode="public" />;
}

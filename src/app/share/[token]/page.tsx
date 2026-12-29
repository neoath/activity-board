import type { Metadata } from "next";
import { Suspense } from "react";
import { ActivityBoardApp } from "@/components/ActivityBoardApp";

export const metadata: Metadata = {
  title: "工作负载只读视图 — Activity Board",
  description: "实时查看个人工作排期、每日工时水位与来源负载分布（只读分享页）。",
};

async function TokenizedShareContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <ActivityBoardApp mode="public" shareToken={token} />;
}

export default function TokenizedPublicSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[var(--bg-canvas)] text-sm text-[var(--text-secondary)]">
          正在验证分享链接...
        </div>
      }
    >
      <TokenizedShareContent params={params} />
    </Suspense>
  );
}

import Link from "next/link";
import { Suspense } from "react";

import { ProjectDetail } from "@/components/project-detail";

export default function ProjectPage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-8 p-8">
      <header className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold tracking-tight">Project</h1>
        <Link href="/projects" className="text-sm underline">All projects</Link>
      </header>
      <Suspense fallback={<p className="text-zinc-600">Loading project…</p>}>
        <ProjectDetail />
      </Suspense>
    </main>
  );
}

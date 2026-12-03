import { Suspense } from "react";

import { AppHeader } from "@/components/app-header";
import { ProjectDetail } from "@/components/project-detail";

export default function ProjectPage() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
        <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
          <ProjectDetail />
        </Suspense>
      </main>
    </>
  );
}

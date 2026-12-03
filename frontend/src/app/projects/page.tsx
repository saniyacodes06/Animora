import { AppHeader } from "@/components/app-header";
import { ProjectList } from "@/components/project-list";

export default function ProjectsPage() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
        <div className="mb-10 flex flex-col gap-3">
          <p className="eyebrow">Library</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">My videos</h1>
          <p className="text-muted-foreground">Every idea you have turned into a script, in one place.</p>
        </div>
        <ProjectList />
      </main>
    </>
  );
}

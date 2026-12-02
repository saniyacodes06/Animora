import Link from "next/link";
import { ProjectList } from "@/components/project-list";

export default function ProjectsPage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-8 p-8">
      <header className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold tracking-tight">Projects</h1>
        <Link href="/" className="text-sm underline">Home</Link>
      </header>
      <ProjectList />
    </main>
  );
}

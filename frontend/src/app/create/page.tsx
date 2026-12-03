import { AppHeader } from "@/components/app-header";
import { CreateVideo } from "@/components/create-video";

export default function CreatePage() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
        <div className="mb-10 flex flex-col gap-3">
          <p className="eyebrow">New video</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">What would you like to explain?</h1>
          <p className="text-muted-foreground">
            Describe it in your own words, choose a few settings, then generate the script.
          </p>
        </div>
        <CreateVideo />
      </main>
    </>
  );
}

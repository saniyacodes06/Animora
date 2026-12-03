"use client";

import { Show, SignInButton } from "@clerk/nextjs";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { AppHeader } from "@/components/app-header";
import { Button } from "@/components/ui/button";

const SAMPLE_SCENES = [
  { title: "The threat", text: "Your body meets a virus it has never seen before." },
  { title: "The alarm", text: "Immune cells sound the alert and call for backup." },
  { title: "The memory", text: "Trained cells remember the threat for years." },
];

const STEPS = [
  { title: "Describe the idea", text: "Write the concept the way you would explain it to a friend." },
  { title: "Set the basics", text: "Choose language, length, audience and depth in a few clicks." },
  { title: "Review the script", text: "Get a structured script with narration and on-screen points." },
];

export default function Home() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        <section className="grid items-center gap-14 py-16 lg:grid-cols-[1fr_1.05fr] lg:py-24">
          <div className="flex flex-col gap-6">
            <p className="eyebrow">AI explainer videos</p>
            <h1 className="text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.5rem]">
              Explain any idea, <span className="text-primary">clearly.</span>
            </h1>
            <p className="max-w-md text-lg leading-relaxed text-muted-foreground">
              Describe a concept in your own words. Animora writes the script, plans the scenes and
              prepares a polished explainer video.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Show when="signed-in">
                <Button size="lg" className="h-11 rounded-full px-7" render={<Link href="/create" />}>
                  Create a video <ArrowRight />
                </Button>
              </Show>
              <Show when="signed-out">
                <SignInButton>
                  <Button size="lg" className="h-11 rounded-full px-7">
                    Sign in to start <ArrowRight />
                  </Button>
                </SignInButton>
              </Show>
            </div>
          </div>

          <div className="relative">
            <div className="surface p-7 sm:p-8">
              <div className="flex items-center justify-between">
                <p className="eyebrow text-[10px]">Script · Version 1</p>
                <span className="rounded-full bg-accent px-2.5 py-1 text-xs font-medium text-accent-foreground">
                  60 seconds
                </span>
              </div>
              <h2 className="mt-5 text-xl font-semibold tracking-tight">How a vaccine trains your immune system</h2>
              <ol className="mt-7 flex flex-col gap-6">
                {SAMPLE_SCENES.map((scene, i) => (
                  <li key={scene.title} className="flex gap-4">
                    <span className="mt-0.5 font-mono text-xs text-primary">0{i + 1}</span>
                    <div className="flex flex-col gap-1">
                      <p className="text-sm font-medium">{scene.title}</p>
                      <p className="text-sm leading-relaxed text-muted-foreground">{scene.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <div className="surface absolute -bottom-5 -left-3 hidden items-center gap-3 px-4 py-3 text-sm font-medium sm:flex">
              <span className="size-2 rounded-full bg-primary" />
              3 scenes planned
            </div>
          </div>
        </section>

        <section className="border-t border-border py-16">
          <div className="grid gap-10 md:grid-cols-3 md:gap-12">
            {STEPS.map((step, i) => (
              <div key={step.title} className="flex flex-col gap-3">
                <span className="font-mono text-xs text-primary">0{i + 1}</span>
                <h3 className="text-lg font-semibold tracking-tight">{step.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{step.text}</p>
              </div>
            ))}
          </div>
        </section>

        <footer className="flex items-center justify-between border-t border-border py-8 text-xs text-muted-foreground">
          <span>Animora</span>
          <span>AI explainer videos</span>
        </footer>
      </main>
    </>
  );
}

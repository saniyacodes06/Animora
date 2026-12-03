"use client";

import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export function AppHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-border/70 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex size-7 items-center justify-center rounded-md bg-primary text-[13px] font-semibold text-primary-foreground">
            A
          </span>
          <span className="text-[15px] font-semibold tracking-tight">Animora</span>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2">
          <Show when="signed-in">
            <Button variant="ghost" size="sm" className="text-muted-foreground" render={<Link href="/projects" />}>
              My videos
            </Button>
            <Button size="sm" className="rounded-full px-4" render={<Link href="/create" />}>
              New video
            </Button>
            <span className="ml-2">
              <UserButton />
            </span>
          </Show>
          <Show when="signed-out">
            <SignInButton>
              <Button size="sm" className="rounded-full px-4">
                Sign in
              </Button>
            </SignInButton>
          </Show>
        </nav>
      </div>
    </header>
  );
}

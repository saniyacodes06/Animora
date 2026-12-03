"use client";

import { useAuth } from "@clerk/nextjs";
import { Clapperboard, Download, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createVideo, downloadVideo, getVideo, type VideoJob } from "@/lib/projects-api";

const POLL_MS = 2000;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

// Renders the latest script into an MP4 and shows it once ready.
export function VideoPanel({ projectId }: { projectId: string }) {
  const { getToken } = useAuth();
  const [job, setJob] = useState<VideoJob | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Poll while the render runs. Stops when the job is done or failed.
  useEffect(() => {
    if (!job || job.status === "done" || job.status === "failed") return;
    const timer = setTimeout(async () => {
      try {
        const token = await getToken();
        if (!token) throw new Error("Your session has expired. Please sign in again.");
        setJob(await getVideo(token, projectId, job.id));
      } catch (err) {
        setError(messageOf(err));
      }
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [job, projectId, getToken]);

  // Load the MP4 once the render is done.
  useEffect(() => {
    if (job?.status !== "done") return;
    let cancelled = false;
    (async () => {
      try {
        const token = await getToken();
        if (!token) throw new Error("Your session has expired. Please sign in again.");
        const url = await downloadVideo(token, projectId, job.id);
        if (cancelled) URL.revokeObjectURL(url);
        else setVideoUrl(url);
      } catch (err) {
        if (!cancelled) setError(messageOf(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [job, projectId, getToken]);

  // Free the object URL when it is replaced or the panel closes.
  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  async function handleMake() {
    setBusy(true);
    setError(null);
    setVideoUrl(null);
    try {
      const token = await getToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      setJob(await createVideo(token, projectId));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  const rendering = job?.status === "queued" || job?.status === "rendering";

  return (
    <Card className="surface gap-0 py-0 ring-0">
      <CardHeader className="flex flex-row items-start justify-between gap-4 border-b border-border px-6 py-5 sm:px-7">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-base font-semibold">Video</CardTitle>
          <CardDescription>Turns the latest script into an MP4.</CardDescription>
        </div>
        <Button
          size="sm"
          onClick={handleMake}
          disabled={busy || rendering}
          className="shrink-0 rounded-full px-4"
        >
          {job?.status === "done" ? <RefreshCw /> : <Clapperboard />}
          {rendering ? "Rendering…" : job?.status === "done" ? "Make again" : "Make video"}
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-5 p-6 sm:p-7">
        {rendering && (
          <p className="text-sm text-muted-foreground">Rendering your video. This can take a few minutes.</p>
        )}
        {job?.status === "failed" && (
          <p className="text-sm text-destructive">The video could not be made: {job.error ?? "unknown error"}</p>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {job?.status === "done" && !videoUrl && (
          <p className="text-sm text-muted-foreground">Loading video…</p>
        )}
        {videoUrl && (
          <>
            <video src={videoUrl} controls className="w-full rounded-xl bg-black" />
            <div>
              <Button
                variant="outline"
                size="sm"
                className="rounded-full px-4"
                render={<a href={videoUrl} download="animora-video.mp4" />}
              >
                <Download /> Download MP4
              </Button>
            </div>
          </>
        )}
        {!job && !error && (
          <p className="text-sm text-muted-foreground">Generate a script first, then make the video.</p>
        )}
      </CardContent>
    </Card>
  );
}

import { AbsoluteFill, Audio, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { TransitionSeries, linearTiming } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { useEffect, useState } from "react";
// The same component the website uses for previews, so the video matches what the user saw.
import { SceneRenderer } from "../../frontend/src/features/video-templates/SceneRenderer";
import type { ScriptContent, TemplateData } from "../../frontend/src/features/video-templates/types";

export type VideoProps = { template: TemplateData; script: ScriptContent };

// Shorter than the silence after each narration clip (0.5 s), so a transition never cuts off a word.
export const TRANSITION_FRAMES = 10;
const CAMERA_PUSH = 0.07; // the frame slowly zooms in by 7% over each scene
const MUSIC_UNDER_SPEECH = 0.12;
const MUSIC_BETWEEN = 0.3;

// Cycled so two cuts in a row never look the same. A crossfade between two scenes with the same
// layout double-exposes their text, so those cuts use only the moving transitions.
const TRANSITIONS = [
  () => slide({ direction: "from-bottom" }),
  () => wipe({ direction: "from-left" }),
  () => fade(),
  () => slide({ direction: "from-right" }),
];
const MOVING = [TRANSITIONS[0], TRANSITIONS[3]];

const hasFlow = (template: TemplateData, type: string) => !!template.scenes[type]?.layers.some((l) => l.kind === "flow");

function transitionFor(template: TemplateData, script: ScriptContent, i: number) {
  const [a, b] = [script.scenes[i - 1].type, script.scenes[i].type];
  // Flow to flow is a match cut: the diagram is the same, so a dissolve only changes the lit node and labels.
  if (a === b && hasFlow(template, b)) return fade();
  return a === b ? MOVING[i % MOVING.length]() : TRANSITIONS[(i - 1) % TRANSITIONS.length]();
}

export function sceneFrames(script: ScriptContent, fps: number): number[] {
  return script.scenes.map((s) => Math.max(TRANSITION_FRAMES + 1, Math.round(s.duration * fps)));
}

/** Total length: the scenes overlap by one transition at each cut. */
export function totalFrames(script: ScriptContent, fps: number): number {
  const frames = sceneFrames(script, fps);
  return Math.max(1, frames.reduce((a, b) => a + b, 0) - TRANSITION_FRAMES * Math.max(0, frames.length - 1));
}

/** The captions of one scene, drawn above the transitions so they hard-cut instead of overlapping. */
function CaptionClip({ template, scene, templateId, offset }: { template: TemplateData; scene: ScriptContent["scenes"][number]; templateId: string; offset: number }) {
  const frame = useCurrentFrame() + offset; // frames since the scene itself started
  const { fps, width } = useVideoConfig();
  return (
    <AbsoluteFill>
      <SceneRenderer template={template} scene={scene} width={width} animate={false} elapsed={frame / fps}
        layers="captions" assetUrl={(p) => staticFile(`${templateId}/${p}`)} />
    </AbsoluteFill>
  );
}

function SceneClip({ template, scene, templateId, frames }: { template: TemplateData; scene: ScriptContent["scenes"][number]; templateId: string; frames: number }) {
  const frame = useCurrentFrame(); // relative to this scene's start
  const { fps, width } = useVideoConfig();
  // Flow scenes move their own camera; a push on top would jump at each match cut.
  const zoom = hasFlow(template, scene.type) ? 1 : 1 + CAMERA_PUSH * (frame / frames);
  return (
    <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: "50% 45%" }}>
      <SceneRenderer
        template={template}
        scene={scene}
        width={width}
        animate={false}
        elapsed={frame / fps}
        layers="no-captions"
        assetUrl={(p) => staticFile(`${templateId}/${p}`)}
      />
    </AbsoluteFill>
  );
}

/** Background music: ducked under the voice, louder between scenes, faded in and out. */
function MusicBed({ src, starts, frames, total }: { src: string; starts: number[]; frames: number[]; total: number }) {
  const { fps } = useVideoConfig();
  const pad = Math.round(0.5 * fps);
  return (
    <Audio
      src={src}
      loop
      volume={(f) => {
        const speaking = starts.some((s, i) => f >= s && f < s + frames[i] - pad);
        const level = speaking ? MUSIC_UNDER_SPEECH : MUSIC_BETWEEN;
        const fadeIn = interpolate(f, [0, fps], [0, 1], { extrapolateRight: "clamp" });
        const fadeOut = interpolate(f, [total - 1.5 * fps, total], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        return level * fadeIn * fadeOut;
      }}
    />
  );
}

export function TemplateVideo({ template, script }: VideoProps) {
  const { fps } = useVideoConfig();
  const [handle] = useState(() => delayRender("Loading template fonts"));
  // Fonts must be ready before the first frame is measured, or text is laid out with the fallback font.
  useEffect(() => {
    document.fonts.ready.then(() => continueRender(handle));
  }, [handle]);

  const frames = sceneFrames(script, fps);
  const starts = frames.map((_, i) => frames.slice(0, i).reduce((a, b) => a + b, 0) - i * TRANSITION_FRAMES);
  const music = template.manifest.music;

  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <TransitionSeries>
        {script.scenes.flatMap((scene, i) => {
          const items = [];
          if (i > 0) {
            items.push(
              <TransitionSeries.Transition
                key={`t${i}`}
                presentation={transitionFor(template, script, i)}
                timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
              />,
            );
          }
          items.push(
            <TransitionSeries.Sequence key={`s${i}`} durationInFrames={frames[i]}>
              <SceneClip template={template} scene={scene} templateId={script.templateId} frames={frames[i]} />
              {scene.audio && <Audio src={scene.audio} />}
            </TransitionSeries.Sequence>,
          );
          return items;
        })}
      </TransitionSeries>
      {script.scenes.map((scene, i) => {
        // Each scene's captions run from the middle of the cut into it to the middle of the cut out of it.
        const half = TRANSITION_FRAMES / 2;
        const from = i === 0 ? 0 : starts[i] + half;
        const to = i === script.scenes.length - 1 ? totalFrames(script, fps) : starts[i + 1] + half;
        return (
          <Sequence key={`c${i}`} from={from} durationInFrames={Math.max(1, to - from)}>
            <CaptionClip template={template} scene={scene} templateId={script.templateId} offset={from - starts[i]} />
          </Sequence>
        );
      })}
      {music && <MusicBed src={staticFile(`${script.templateId}/${music}`)} starts={starts} frames={frames} total={totalFrames(script, fps)} />}
    </AbsoluteFill>
  );
}

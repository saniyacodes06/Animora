import { AbsoluteFill, Audio, Sequence, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { useEffect, useState } from "react";
// The same component the website uses for previews, so the video matches what the user saw.
import { SceneRenderer } from "../../frontend/src/features/video-templates/SceneRenderer";
import type { ScriptContent, TemplateData } from "../../frontend/src/features/video-templates/types";

export type VideoProps = { template: TemplateData; script: ScriptContent };

function SceneClip({ template, scene, templateId }: { template: TemplateData; scene: ScriptContent["scenes"][number]; templateId: string }) {
  const frame = useCurrentFrame(); // relative to this scene's start
  const { fps, width } = useVideoConfig();
  return (
    <AbsoluteFill>
      <SceneRenderer
        template={template}
        scene={scene}
        width={width}
        animate={false}
        elapsed={frame / fps}
        assetUrl={(p) => staticFile(`${templateId}/${p}`)}
      />
    </AbsoluteFill>
  );
}

export function TemplateVideo({ template, script }: VideoProps) {
  const { fps } = useVideoConfig();
  const [handle] = useState(() => delayRender("Loading template fonts"));
  // Fonts must be ready before the first frame is measured, or text is laid out with the fallback font.
  useEffect(() => {
    document.fonts.ready.then(() => continueRender(handle));
  }, [handle]);

  let from = 0;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      {script.scenes.map((scene, i) => {
        const frames = Math.round(scene.duration * fps);
        const start = from;
        from += frames;
        return (
          <Sequence key={i} from={start} durationInFrames={frames}>
            <SceneClip template={template} scene={scene} templateId={script.templateId} />
            {scene.audio && <Audio src={scene.audio} />}
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
}

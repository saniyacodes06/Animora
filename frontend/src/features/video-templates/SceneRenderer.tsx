"use client";

// Draws one frame: the template's fixed layers plus the AI's slot content.
// Works for any template pack; nothing in here knows about template1.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Layer, SceneContent, TemplateData, TextStyle } from "./types";

type Props = {
  template: TemplateData;
  scene: SceneContent;
  /** Turns a pack-relative path ("backgrounds/cover.svg") into a URL. */
  assetUrl: (path: string) => string;
  /** Display width in CSS px. The frame keeps the template's aspect ratio. */
  width?: number;
  /** Play the enter animations. Off for thumbnails and still frames. */
  animate?: boolean;
  /** Seconds into this scene. Set by the video renderer, which then drives captions from time, not a timer. */
  elapsed?: number;
  /** Draw only the caption layer, or everything but it. The video draws captions above the scene transitions. */
  layers?: "all" | "captions" | "no-captions";
};

export function SceneRenderer({ template, scene, assetUrl, width = 360, animate = true, elapsed, layers = "all" }: Props) {
  const { manifest } = template;
  const def = template.scenes[scene.type];
  const { width: W, height: H } = manifest.canvas;
  const scale = width / W;

  if (!def) {
    return (
      <div style={{ width, height: H * scale, display: "grid", placeItems: "center", background: "#222", color: "#fff" }}>
        Unknown scene type: {scene.type}
      </div>
    );
  }

  return (
    <div style={{ width, height: H * scale, overflow: "hidden", position: "relative" }}>
      <TemplateFonts template={template} assetUrl={assetUrl} />
      <div
        style={{
          width: W,
          height: H,
          position: "absolute",
          left: 0,
          top: 0,
          transform: `scale(${scale})`,
          transformOrigin: "0 0",
        }}
      >
        {def.layers.map((layer, i) => (layers === "captions") !== (layer.kind === "caption") && layers !== "all" ? null : (
          <LayerView
            key={i}
            layer={layer}
            styles={manifest.styles}
            slots={scene.slots}
            scene={scene}
            assetUrl={assetUrl}
            animate={animate}
            elapsed={elapsed}
          />
        ))}
      </div>
    </div>
  );
}

function LayerView({
  layer,
  styles,
  slots,
  scene,
  assetUrl,
  animate,
  elapsed,
}: {
  layer: Layer;
  styles: Record<string, TextStyle>;
  slots: Record<string, string>;
  scene: SceneContent;
  assetUrl: (p: string) => string;
  animate: boolean;
  elapsed?: number;
}) {
  const [x, y, w, h] = layer.box;
  const box: CSSProperties = { position: "absolute", left: x, top: y, width: w, height: h };
  const enter = layer.enter && layer.enter !== "none" ? layer.enter : undefined;
  // Video renders pass the time in and get frame-exact motion; the browser preview uses CSS keyframes.
  const motion: CSSProperties =
    elapsed !== undefined
      ? enterMotion(enter, elapsed - (layer.delay ?? 0), layer.kind === "text" || (layer.kind === "image" && !!layer.slot))
      : animate && enter
        ? { animation: `anm-${enter} 0.7s cubic-bezier(.2,.8,.2,1) ${layer.delay ?? 0}s both` }
        : {};

  let content: ReactNode = null;

  if (layer.kind === "caption") {
    content = (
      <Caption
        narration={scene.narration}
        duration={scene.duration}
        maxWords={layer.maxWords ?? 3}
        style={styles[layer.style ?? ""] ?? {}}
        highlightStyle={styles[layer.highlight?.style ?? "highlight"]}
        width={w}
        height={h}
        animate={animate}
        elapsed={elapsed}
        wordStarts={scene.wordStarts}
      />
    );
  } else if (layer.kind === "flow") {
    // The flow moves its own camera, so it takes no enter motion.
    return (
      <div style={{ ...box, overflow: "hidden" }}>
        <FlowView layer={layer} slots={slots} style={styles[layer.style ?? ""] ?? {}}
          highlightStyle={styles.highlight} assetUrl={assetUrl} elapsed={elapsed} />
      </div>
    );
  } else if (layer.kind === "rect") {
    content = <div style={{ width: "100%", height: "100%", background: layer.fill ?? "transparent" }} />;
  } else if (layer.kind === "image") {
    const value = layer.slot ? slots[layer.slot] : undefined;
    if (layer.choices) {
      const keys = Object.keys(layer.choices);
      const pick = value && layer.choices[value] ? value : keys[0];
      content = (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={assetUrl(layer.choices[pick])} alt="" draggable={false}
          style={{ width: "100%", height: "100%", objectFit: "contain", objectPosition: "bottom", display: "block" }} />
      );
      return <div style={{ ...box, ...motion }}>{content}</div>;
    }
    const isUrl = !!value && /^(https?:|data:|\/)/.test(value);
    // An icon from the pack (the backend maps the AI's keyword to "components/icons/<name>.svg").
    const packAsset = !!value && value.startsWith("components/");
    const src = isUrl || packAsset ? value! : layer.src ?? layer.fallback;
    if (!src) return null;
    content = (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={isUrl ? src : assetUrl(src)}
        alt=""
        draggable={false}
        style={{ width: "100%", height: "100%", objectFit: isUrl ? "cover" : "contain", display: "block" }}
      />
    );
  } else {
    const text = layer.slot ? slots[layer.slot] : layer.text;
    if (!text) return null;
    const highlight = layer.highlight ? slots[layer.highlight.slot] : undefined;
    content = (
      <FitText
        text={text}
        highlight={highlight}
        style={styles[layer.style ?? ""] ?? {}}
        highlightStyle={styles[layer.highlight?.style ?? "highlight"]}
        width={w}
        height={h}
      />
    );
  }

  return <div style={{ ...box, ...motion }}>{content}</div>;
}

/**
 * Narration shown a few words at a time, current word boxed (TikTok-style).
 * Still frames show the first group with its last word boxed. When animating,
 * words advance evenly over the scene duration; the video renderer can swap
 * this timing for real word timestamps from the voiceover later.
 */
function Caption({
  narration,
  duration,
  maxWords,
  style,
  highlightStyle,
  width,
  height,
  animate,
  elapsed,
  wordStarts,
}: {
  narration: string;
  duration: number;
  maxWords: number;
  style: TextStyle;
  highlightStyle?: TextStyle;
  width: number;
  height: number;
  animate: boolean;
  elapsed?: number;
  wordStarts?: number[];
}) {
  const words = narration.split(/\s+/).filter(Boolean);
  const [timerIndex, setIndex] = useState(animate ? 0 : Math.min(maxWords, words.length) - 1);
  // Video renders pass the time in, so every frame is the same on every run.
  let index = timerIndex;
  if (elapsed !== undefined && words.length > 0) {
    if (wordStarts?.length === words.length) {
      // Word start times from the voice clip: the highlight follows the spoken word.
      index = 0;
      while (index + 1 < words.length && wordStarts[index + 1] <= elapsed) index++;
    } else {
      index = Math.min(words.length - 1, Math.floor((elapsed / duration) * words.length));
    }
  }
  useEffect(() => {
    if (!animate || elapsed !== undefined || words.length === 0) return;
    // Restart the word animation whenever the narration or timing changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIndex(0);
    const step = (duration * 1000) / words.length;
    const t = setInterval(() => setIndex((i) => (i + 1 < words.length ? i + 1 : i)), step);
    return () => clearInterval(t);
  }, [animate, duration, narration, elapsed]); // eslint-disable-line react-hooks/exhaustive-deps
  if (words.length === 0) return null;
  const start = Math.floor(Math.max(0, index) / maxWords) * maxWords;
  const group = words.slice(start, start + maxWords);
  const current = Math.max(0, index) - start;
  // Long words: scale down so the line never overflows (bold caps ≈ 0.62em per character).
  const chars = group.join(" ").length + 1;
  const fontSize = Math.min(style.size ?? 64, width / (chars * 0.62));
  return (
    <div style={{ width, height, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div
        style={{
          fontFamily: fontStack(style.font),
          fontWeight: style.weight,
          fontSize,
          color: style.color,
          letterSpacing: style.letterSpacing != null ? `${style.letterSpacing}em` : undefined,
          textTransform: style.transform ?? "none",
          lineHeight: style.lineHeight ?? 1.1,
          textAlign: "center",
          whiteSpace: "nowrap",
        }}
      >
        {group.map((word, i) => (
          <span key={start + i}>
            {i > 0 && " "}
            <span
              style={
                i === current
                  ? { background: highlightStyle?.background ?? "#F5C518", color: highlightStyle?.color, padding: `0 ${highlightStyle?.paddingX ?? 10}px`, borderRadius: 6 }
                  : undefined
              }
            >
              {word}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Text that shrinks from style.size down to style.minSize until it fits its box. */
function FitText({
  text,
  highlight,
  style,
  highlightStyle,
  width,
  height,
}: {
  text: string;
  highlight?: string;
  style: TextStyle;
  highlightStyle?: TextStyle;
  width: number;
  height: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const max = style.size ?? 48;
  const min = style.minSize ?? max;
  const boxed = !!style.border || !!style.background;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const overflows = () => el.scrollHeight > height + 1 || el.scrollWidth > width + 1;
    const fit = () => {
      let size = max;
      el.style.fontSize = `${size}px`;
      // Shrink to minSize. If it still doesn't fit (e.g. one very long word),
      // keep going down to half of minSize: smaller text beats clipped text.
      const floor = Math.max(8, Math.round(min * 0.5));
      while (size > floor && overflows()) {
        size = Math.max(floor, size - Math.max(1, Math.round(size * 0.04)));
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    document.fonts?.ready.then(fit);
  }, [text, highlight, max, min, width, height]);

  const align = style.align ?? "left";
  const outer: CSSProperties = {
    width: "100%",
    height: "100%",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start",
  };
  const inner: CSSProperties = {
    maxWidth: width,
    maxHeight: boxed ? undefined : height,
    fontFamily: fontStack(style.font),
    fontWeight: style.weight,
    fontSize: max,
    color: style.color,
    lineHeight: style.lineHeight ?? 1.15,
    letterSpacing: style.letterSpacing != null ? `${style.letterSpacing}em` : undefined,
    textAlign: align,
    textTransform: style.transform ?? "none",
    overflowWrap: "normal",
    wordBreak: "keep-all",
    whiteSpace: "pre-line", // the AI can use line breaks, e.g. a short list on a board
    ...(boxed
      ? {
          background: style.background,
          border: style.border ? `3px solid ${style.border}` : undefined,
          padding: `0.25em ${style.paddingX ?? 16}px`,
          whiteSpace: "nowrap",
        }
      : {}),
  };

  return (
    <div style={outer}>
      <div ref={ref} style={inner}>
        {withHighlight(text, highlight, highlightStyle)}
      </div>
    </div>
  );
}

function withHighlight(text: string, phrase: string | undefined, hs: TextStyle | undefined): ReactNode {
  if (!phrase) return text;
  const at = text.toLowerCase().indexOf(phrase.toLowerCase());
  if (at < 0) return text;
  // Punctuation right after the phrase goes inside the band; outside, the band's padding leaves "words ."
  const end = at + phrase.length + (/^[.,!?;:।]+/.exec(text.slice(at + phrase.length))?.[0].length ?? 0);
  return (
    <>
      {text.slice(0, at)}
      <span
        style={{
          // Marker band instead of a full box, so it doesn't cover the line above.
          background: `linear-gradient(to bottom, transparent 10%, ${hs?.background ?? "#000"} 10%, ${hs?.background ?? "#000"} 94%, transparent 94%)`,
          color: hs?.color ?? "#fff",
          padding: `0 ${hs?.paddingX ?? 12}px`,
          boxDecorationBreak: "clone",
          WebkitBoxDecorationBreak: "clone",
        }}
      >
        {text.slice(at, end)}
      </span>
      {text.slice(end)}
    </>
  );
}

/** @font-face rules for the pack's fonts, plus the enter animations. */
function TemplateFonts({ template, assetUrl }: { template: TemplateData; assetUrl: (p: string) => string }) {
  const faces = template.manifest.fonts
    .map(
      (f) =>
        `@font-face{font-family:"${f.family}";src:url("${assetUrl(f.src)}");font-weight:${f.weight};font-display:block}`,
    )
    .join("");
  return <style>{faces + KEYFRAMES}</style>;
}

const KEYFRAMES = `
@keyframes anm-fade{from{opacity:0}to{opacity:1}}
@keyframes anm-slide-up{from{opacity:0;transform:translateY(60px)}to{opacity:1;transform:none}}
@keyframes anm-zoom-in{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:none}}
@keyframes anm-pop{0%{opacity:0;transform:scale(.6)}70%{opacity:1;transform:scale(1.06)}100%{transform:none}}
`;

/** Latin glyphs come from the style's font; Devanagari falls through to the bundled Noto face. */
function fontStack(font: string | undefined): string | undefined {
  return font ? `"${font}", "Animora Devanagari", system-ui, sans-serif` : undefined;
}

// Flow diagram geometry, in template pixels inside the layer box.
const NODE = 300; // circle diameter
const NODE_GAP = 470; // centre to centre
const PAN_SECONDS = 0.9;
const OVERVIEW_SECONDS = 1.1; // the first scene of a flow shows the whole diagram before moving in
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/**
 * A row of icon nodes joined by arrows, with one node lit (slot <slot>Active). The camera starts on the
 * previous node and pans to the lit one while the arrow into it draws, so consecutive flow scenes read as
 * one continuous diagram. Without `elapsed` (previews) it shows the end state.
 */
function FlowView({ layer, slots, style, highlightStyle, assetUrl, elapsed }: {
  layer: Layer;
  slots: Record<string, string>;
  style: TextStyle;
  highlightStyle?: TextStyle;
  assetUrl: (p: string) => string;
  elapsed?: number;
}) {
  const key = layer.slot ?? "node";
  const [, , w, h] = layer.box;
  const nodes: { label: string; icon?: string }[] = [];
  for (let i = 1; i <= (layer.maxNodes ?? 4); i++) {
    const label = slots[`${key}${i}`];
    if (label) nodes.push({ label, icon: slots[`${key}${i}Icon`] });
  }
  if (nodes.length === 0) return null;
  const active = Math.min(nodes.length, Math.max(1, Number(slots[`${key}Active`]) || 1)) - 1;
  const t = elapsed ?? 99;
  const xs = nodes.map((_, i) => i * NODE_GAP);
  const span = xs[xs.length - 1];
  const overview = Math.min(1, w / (span + NODE + 120));

  // Camera: centre x of the view and zoom, in diagram coordinates.
  let camX: number, zoom: number;
  if (active === 0) {
    const p = easeInOut(clamp01((t - 0.3) / OVERVIEW_SECONDS));
    camX = span / 2 + (xs[0] - span / 2) * p;
    zoom = overview + (1 - overview) * p;
  } else {
    const p = easeInOut(clamp01(t / PAN_SECONDS));
    camX = xs[active - 1] + (xs[active] - xs[active - 1]) * p;
    zoom = 1;
  }
  const drawIn = active === 0 ? 1 : clamp01((t - 0.15) / PAN_SECONDS); // arrow into the lit node
  const pop = clamp01((t - (active === 0 ? OVERVIEW_SECONDS : PAN_SECONDS * 0.7)) / 0.45);
  const cy = h * 0.42;
  const ink = style.color ?? "#151515";
  const lit = highlightStyle?.background ?? "#F5C518";

  return (
    <div style={{ position: "absolute", left: w / 2, top: 0, width: 0, height: h,
      transform: `scale(${zoom}) translateX(${-camX}px)`, transformOrigin: `0 ${cy}px` }}>
      <svg style={{ position: "absolute", left: -NODE, top: 0, overflow: "visible" }} width={span + 2 * NODE} height={h}>
        {xs.slice(1).map((x, i) => {
          const x1 = xs[i] + NODE / 2 + 24 + NODE;
          const x2 = x - NODE / 2 - 34 + NODE;
          const len = x2 - x1;
          const shown = i + 1 < active ? 1 : i + 1 === active ? drawIn : 0;
          return (
            <g key={i}>
              <line x1={x1} y1={cy} x2={x2 + 20} y2={cy} stroke={ink} strokeOpacity={0.15} strokeWidth={10} strokeDasharray="4 22" strokeLinecap="round" />
              <line x1={x1} y1={cy} x2={x2} y2={cy} stroke={ink} strokeWidth={12} strokeLinecap="round"
                strokeDasharray={len} strokeDashoffset={len * (1 - shown)} />
              <path d={`M ${x2 - 6} ${cy - 30} L ${x2 + 30} ${cy} L ${x2 - 6} ${cy + 30} Z`} fill={ink} opacity={shown >= 0.98 ? 1 : 0} />
            </g>
          );
        })}
      </svg>
      {nodes.map((n, i) => {
        const isLit = i === active;
        const scale = isLit ? 0.9 + 0.1 * easeOutBack(pop) : 1;
        const iconSrc = n.icon && n.icon.startsWith("components/") ? assetUrl(n.icon) : undefined;
        return (
          <div key={i} style={{ position: "absolute", left: xs[i] - 210, top: cy - NODE / 2, width: 420,
            opacity: i > active ? 0.28 : 1, display: "flex", flexDirection: "column", alignItems: "center" }}>
            <div style={{ width: NODE, height: NODE, borderRadius: "50%", border: `12px solid ${ink}`,
              background: isLit ? lit : "#FFFFFF", display: "grid", placeItems: "center", transform: `scale(${scale})`,
              boxShadow: isLit ? `0 18px 0 ${ink}` : "none" }}>
              {iconSrc ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={iconSrc} alt="" draggable={false} style={{ width: NODE * 0.52, height: NODE * 0.52 }} />
              ) : (
                <span style={{ fontFamily: fontStack(style.font), fontWeight: 900, fontSize: 120, color: ink }}>{i + 1}</span>
              )}
            </div>
            <div style={{ width: 420, height: 170, marginTop: 34 }}>
              <FitText text={n.label} style={style} width={420} height={170} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

const ENTER_SECONDS = 0.6;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
// Overshoots a little, then settles: the "pop" feel without a physics spring.
const easeOutBack = (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);

/**
 * Enter animation and idle drift at time t (seconds since the layer's delay), as a pure function of time,
 * so every rendered frame is the same on every run. Elements that move keep a slow float after entering,
 * so no frame looks frozen.
 */
export function enterMotion(enter: string | undefined, t: number, float: boolean): CSSProperties {
  const idle = float ? Math.sin(Math.max(0, t) * 1.6) * 4 : 0;
  if (!enter) return idle ? { transform: `translateY(${idle}px)` } : {};
  if (t <= 0) return { opacity: 0 };
  const p = Math.min(1, t / ENTER_SECONDS);
  const e = easeOutCubic(p);
  switch (enter) {
    case "fade":
      return { opacity: e, transform: `translateY(${idle}px)` };
    case "slide-up":
      return { opacity: Math.min(1, p * 2), transform: `translateY(${(1 - e) * 90 + idle}px)` };
    case "zoom-in":
      return { opacity: Math.min(1, p * 2), transform: `translateY(${idle}px) scale(${0.8 + 0.2 * e})` };
    case "pop":
      return { opacity: Math.min(1, p * 3), transform: `translateY(${idle}px) scale(${0.5 + 0.5 * easeOutBack(p)})` };
    default:
      return {};
  }
}

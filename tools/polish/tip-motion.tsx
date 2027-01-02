import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LIVED_IN_PEOPLE } from "../../packages/demo/src/people.ts";
import { LIVED_IN_MANAGER_KEY, LIVED_IN_MANAGERS } from "../../packages/demo/src/stories.ts";
import {
  MANAGER_FACE_SIZE,
  ManagerFace,
} from "../../packages/panel/src/manager-face/manager-face.tsx";
import {
  AVATAR_SIZE,
  Avatar,
  MARK_PROVIDER,
  PROFILE,
  ProductMark,
  ProviderMark,
  surfaceAttributes,
  WorkingMark,
} from "../../packages/ui/src/index.ts";
import type { Theme } from "./driver.ts";
import { TIP_CLIP } from "./tip-clip-budget.ts";
import { MOTION_FRAME, MOTION_ZOOM } from "./tip-recipes.ts";

const MANAGER_NAME = "Infra";
const CHANNEL = "#eng";

const SLACK_COLORS = {
  dark: {
    edge: "#7a4a7c",
    body: "#1a1d21",
    text: "#f8f8f8",
    bar: "#4a4d52",
    mention: "#7fd0f5",
    mentionFill: "#1d4257",
  },
  light: {
    edge: "#3f0e40",
    body: "#ffffff",
    text: "#1d1c1d",
    bar: "#d5d5d8",
    mention: "#0b5c94",
    mentionFill: "#d9eefa",
  },
} as const satisfies Record<Theme, Record<string, string>>;

function infraFace() {
  const manager = LIVED_IN_MANAGERS.find(({ key }) => key === LIVED_IN_MANAGER_KEY.INFRA);

  if (manager === undefined) throw new Error("The lived-in fixture has no Infra & costs Manager");

  return manager.face;
}

function AppWindow({
  id,
  mark,
  name,
  place,
  children,
}: {
  id: string;
  mark: ReactNode;
  name: string;
  place: ReactNode;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <section id={id} className="window">
      <header>
        {mark}
        <strong>{name}</strong>
        <span className="place">{place}</span>
      </header>
      {children}
    </section>
  );
}

function SlackManagersScene(): React.JSX.Element {
  const { name, pictureUrl } = LIVED_IN_PEOPLE.CHARLES;
  const slackMark = <ProviderMark provider={MARK_PROVIDER.SLACK} />;
  const face = <ManagerFace face={infraFace()} size={MANAGER_FACE_SIZE.PROFILE} />;

  return (
    <>
      <AppWindow id="slack" mark={slackMark} name="Slack" place={CHANNEL}>
        <div className="row">
          <span className="seat">
            <Avatar name={name} src={pictureUrl} size={AVATAR_SIZE.CARD} decorative />
          </span>
          <div className="words">
            <span id="mention">@{MANAGER_NAME}</span>
            <span id="ask" className="bar" />
          </div>
        </div>
        <div id="reply" className="row">
          <span className="seat">{face}</span>
          <div className="words">
            <strong>{MANAGER_NAME}</strong>
            <span className="done">✓ CI fixed</span>
          </div>
        </div>
      </AppWindow>
      <AppWindow
        id="vespin"
        mark={<ProductMark inherit />}
        name="Vespin"
        place={
          <>
            {slackMark}
            {CHANNEL} thread
          </>
        }
      >
        <div className="row">
          <span className="seat">{face}</span>
          <div className="words">
            <strong>{MANAGER_NAME}</strong>
            <span id="working">
              <WorkingMark /> Fixing CI
            </span>
          </div>
        </div>
        <span id="fixed" className="done">
          ✓ CI fixed · replying to Slack
        </span>
      </AppWindow>
    </>
  );
}

function layout(theme: Theme): string {
  const slack = SLACK_COLORS[theme];

  return `
  html, body { margin: 0; }
  #stage { position: relative; width: ${MOTION_FRAME.WIDTH}px; height: ${MOTION_FRAME.HEIGHT}px; overflow: hidden; background: var(--ui-color-ground); color: var(--ui-color-text); font-family: var(--ui-font-sans); }
  #scene { position: absolute; left: 0; top: 0; width: ${TIP_CLIP.WIDTH}px; height: ${TIP_CLIP.HEIGHT}px; zoom: ${MOTION_ZOOM}; font-size: 22px; line-height: 1.2; }
  .window { position: absolute; left: 0; top: 0; box-sizing: border-box; overflow: hidden; border: 2px solid; border-radius: 16px; transform-origin: 0 0; box-shadow: 0 8px 28px rgb(0 0 0 / 35%); }
  .window strong { font-weight: 700; }
  .window header { display: flex; align-items: center; gap: 10px; height: 46px; padding: 0 14px; }
  .window header svg { width: 24px; height: 24px; flex: none; }
  .place { display: flex; align-items: center; gap: 6px; margin-left: auto; font-size: 19px; font-weight: 600; }
  .row { display: flex; align-items: center; gap: 12px; padding: 0 14px; }
  .words { display: flex; flex: 1; align-items: center; gap: 12px; white-space: nowrap; }
  .seat { display: flex; flex: none; width: 40px; height: 40px; }
  .seat > * { width: 100%; height: 100%; }
  .bar { flex: 1; height: 12px; border-radius: 6px; transform-origin: 0 50%; }
  .done { padding: 5px 12px; border-radius: 10px; background: var(--ui-color-complete-tint); color: var(--ui-color-complete); font-size: 20px; font-weight: 700; white-space: nowrap; }
  #slack { z-index: 1; width: 350px; height: 200px; border-color: ${slack.edge}; background: ${slack.body}; color: ${slack.text}; }
  #slack header { background: #3f0e40; color: #ffffff; }
  #slack .row { margin-top: 10px; }
  #slack #reply { margin-top: 24px; }
  #slack .bar { background: ${slack.bar}; }
  #mention { padding: 4px 10px; border-radius: 8px; background: ${slack.mentionFill}; color: ${slack.mention}; font-weight: 700; }
  #vespin { z-index: 2; width: 362px; height: 174px; border-color: var(--ui-color-accent); background: var(--ui-color-chip); }
  #vespin header { border-bottom: 1px solid var(--ui-color-chip-edge-strong); }
  #vespin header > svg { color: var(--ui-color-accent); }
  #vespin .place { padding: 4px 10px; border-radius: 999px; background: #3f0e40; color: #ffffff; font-size: 17px; }
  #vespin .place svg { width: 17px; height: 17px; }
  #vespin .row { margin-top: 12px; }
  #vespin .seat { width: 48px; height: 48px; }
  #vespin .words { font-size: 24px; }
  #working { --ui-working-mark-size: 22px; display: flex; align-items: center; gap: 8px; margin-left: auto; color: var(--ui-color-accent-text); font-size: 20px; font-weight: 700; }
  #fixed { position: absolute; left: 14px; right: 14px; bottom: 12px; text-align: center; }
`;
}

function timeline(seconds: number): string {
  return `
  window.__timelines = window.__timelines || {};
  const tl = gsap.timeline({ paused: true });
  const glide = "power3.inOut";
  const settle = "expo.out";
  const pop = "back.out(1.8)";
  const slackFront = { x: 16, y: 14, scale: 1.235 };
  const slackBack = { x: 12, y: 12, scale: 1 };
  const vespinFront = { x: 106, y: 114, scale: 1 };

  gsap.set("#slack", slackFront);
  tl.from("#mention", { opacity: 0, scale: 0.5, duration: 0.4, ease: pop }, 0.3);
  tl.from("#ask", { scaleX: 0, duration: 0.4, ease: "power2.out" }, 0.6);

  tl.to("#slack", { ...slackBack, duration: 0.7, ease: glide }, 1.3);
  tl.fromTo("#vespin", { x: 490, y: 150, scale: 1 }, { ...vespinFront, duration: 0.8, ease: settle }, 1.55);
  tl.to("#working .ui-working-mark-cell", { keyframes: { opacity: [0.3, 1, 0.3] }, duration: 0.6, stagger: { each: 0.05, repeat: 1 }, ease: "sine.inOut" }, 1.7);
  tl.to("#working", { opacity: 0, duration: 0.2 }, 2.9);
  tl.from("#fixed", { opacity: 0, scale: 0.8, duration: 0.4, ease: pop }, 2.95);

  tl.to("#vespin", { x: 400, y: 130, duration: 0.35, ease: "power2.in" }, 4.05);
  tl.set("#vespin", { zIndex: 0 }, 4.4);
  tl.to("#vespin", { x: 106, y: 114, duration: 0.45, ease: "power2.out" }, 4.4);
  tl.to("#fixed, #vespin .place", { opacity: 0, duration: 0.25 }, 4.25);
  tl.to("#slack", { ...slackFront, duration: 0.7, ease: glide }, 4.1);
  tl.from("#reply", { opacity: 0, y: 14, duration: 0.4, ease: pop }, 4.75);
  tl.to({}, { duration: 0.01 }, ${seconds - 0.01});
  window.__timelines["root"] = tl;`;
}

export function slackManagersMotion(theme: Theme, seconds: number, styles: string): string {
  const surface = Object.entries(surfaceAttributes(PROFILE.DESKTOP, theme))
    .map(([name, value]) => `${name}="${value}"`)
    .join(" ");

  return `<!doctype html>
<html lang="en" ${surface}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${MOTION_FRAME.WIDTH}, height=${MOTION_FRAME.HEIGHT}">
<title>Managers in Slack</title>
<style>${styles}</style>
<style>${layout(theme)}</style>
</head>
<body>
<div id="stage" data-composition-id="root" data-start="0" data-duration="${seconds}" data-width="${MOTION_FRAME.WIDTH}" data-height="${MOTION_FRAME.HEIGHT}">
  <div id="scene">${renderToStaticMarkup(<SlackManagersScene />)}</div>
</div>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
<script>${timeline(seconds)}
</script>
</body>
</html>
`;
}

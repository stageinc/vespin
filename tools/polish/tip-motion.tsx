import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LIVED_IN_PEOPLE } from "../../packages/demo/src/people.ts";
import {
  MANAGER_FACE_CHARACTER,
  MANAGER_FACE_COLOR,
  type ManagerFace as ManagerFaceValue,
} from "../../packages/features/src/manager-face.ts";
import {
  MANAGER_FACE_SIZE,
  ManagerFace,
} from "../../packages/panel/src/manager-face/manager-face.tsx";
import { ChannelMessage } from "../../packages/panel/src/tasks/channel-message.tsx";
import { PullRequestMark } from "../../packages/panel/src/tasks/pull-request-mark.tsx";
import {
  AVATAR_SIZE,
  Avatar,
  INLINE_REF_LOOK,
  InlineRef,
  MARK_PROVIDER,
  PROFILE,
  ProductMark,
  ProviderMark,
  surfaceAttributes,
  WorkingMark,
} from "../../packages/ui/src/index.ts";
import { PULL_REQUEST_STATE } from "../../packages/wire/src/agents/pull-request-state.ts";
import type { Theme } from "./driver.ts";
import { TIP_CLIP } from "./tip-clip-budget.ts";
import { MOTION_FRAME, MOTION_ZOOM } from "./tip-recipes.ts";

const MANAGER_NAME = "Infra";
const CHANNEL = "#eng";
const PULL_REQUEST = { number: 412, state: PULL_REQUEST_STATE.OPEN } as const;
const PULL_REQUEST_NAME = `#${PULL_REQUEST.number}`;

const MANAGER_FACE: ManagerFaceValue = {
  character: MANAGER_FACE_CHARACTER.BACKPACK,
  color: MANAGER_FACE_COLOR.TEAL,
  glyph: "layers",
};

const SLACK_COLORS = {
  dark: {
    edge: "#7a4a7c",
    body: "#1a1d21",
    text: "#f8f8f8",
    muted: "#ababad",
    tile: "#35373b",
    mention: "#7fd0f5",
    mentionFill: "#1d4257",
  },
  light: {
    edge: "#3f0e40",
    body: "#ffffff",
    text: "#1d1c1d",
    muted: "#616061",
    tile: "#ececee",
    mention: "#0b5c94",
    mentionFill: "#d9eefa",
  },
} as const satisfies Record<Theme, Record<string, string>>;

function SlackMessage({
  id,
  avatar,
  name,
  at,
  children,
}: {
  id: string;
  avatar: ReactNode;
  name: string;
  at: string;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <div id={id} className="message">
      <span className="seat">{avatar}</span>
      <div>
        <strong>{name}</strong> <time>{at}</time>
        <p>{children}</p>
      </div>
    </div>
  );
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
  const face = <ManagerFace face={MANAGER_FACE} size={MANAGER_FACE_SIZE.MESSAGE} />;

  return (
    <>
      <AppWindow id="slack" mark={slackMark} name="Slack" place={CHANNEL}>
        <SlackMessage
          id="ask"
          avatar={<Avatar name={name} src={pictureUrl} size={AVATAR_SIZE.CARD} decorative />}
          name={name}
          at="9:12 AM"
        >
          <span id="mention">@{MANAGER_NAME}</span> <span id="words">can you fix CI?</span>
        </SlackMessage>
        <SlackMessage id="reply" avatar={face} name={MANAGER_NAME} at="9:13 AM">
          Fixed CI in <span className="link">{PULL_REQUEST_NAME}</span>
        </SlackMessage>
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
        <div id="turn">
          <ChannelMessage avatar={face} name={MANAGER_NAME} at="9:13 AM">
            <div id="said">
              <p id="working">
                <WorkingMark /> Fixing CI
              </p>
              <p id="fixed">
                Fixed CI in{" "}
                <InlineRef
                  look={INLINE_REF_LOOK.PILL}
                  glyph={<PullRequestMark pullRequest={PULL_REQUEST} />}
                  label={PULL_REQUEST_NAME}
                  hint={false}
                />
              </p>
            </div>
          </ChannelMessage>
        </div>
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
  #scene p { margin: 0; white-space: nowrap; }
  .message { display: flex; gap: 12px; padding: 0 14px; }
  .message time { margin-left: 4px; color: ${slack.muted}; font-size: 15px; }
  .seat { display: flex; flex: none; align-items: center; justify-content: center; width: 44px; height: 44px; margin-top: 4px; border-radius: 9px; overflow: hidden; }
  .seat .ui-avatar { width: 100%; height: 100%; border-radius: inherit; }
  #reply .seat { background: ${slack.tile}; }
  #reply .ui-manager-face { --ui-manager-face-side: 30px; width: 30px; height: 30px; }
  #slack { z-index: 1; width: 350px; height: 200px; border-color: ${slack.edge}; background: ${slack.body}; color: ${slack.text}; }
  #slack header { background: #3f0e40; color: #ffffff; }
  #ask { margin-top: 10px; }
  #reply { margin-top: 14px; }
  #mention { display: inline-block; padding: 0 4px; border-radius: 5px; background: ${slack.mentionFill}; color: ${slack.mention}; font-weight: 600; }
  .link { color: ${slack.mention}; }
  #vespin { z-index: 2; width: 362px; height: 160px; border-color: var(--ui-color-accent); background: var(--ui-color-chip); }
  #vespin header { border-bottom: 1px solid var(--ui-color-chip-edge-strong); }
  #vespin header > svg { color: var(--ui-color-accent); }
  #vespin .place { padding: 4px 10px; border-radius: 999px; background: #3f0e40; color: #ffffff; font-size: 17px; }
  #vespin .place svg { width: 17px; height: 17px; }
  #turn { zoom: 1.7; padding: 6px 9px; }
  #said { display: grid; }
  #said > p { grid-area: 1 / 1; }
  #working { display: flex; align-items: center; gap: 6px; color: var(--ui-color-text-muted); }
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
  const vespinFront = { x: 106, y: 128, scale: 1 };

  gsap.set("#slack", slackFront);
  tl.from("#mention", { opacity: 0, scale: 0.5, duration: 0.4, ease: pop }, 0.3);
  tl.from("#words", { opacity: 0, duration: 0.3, ease: "power2.out" }, 0.6);

  tl.to("#slack", { ...slackBack, duration: 0.7, ease: glide }, 1.3);
  tl.fromTo("#vespin", { x: 490, y: 150, scale: 1 }, { ...vespinFront, duration: 0.8, ease: settle }, 1.55);
  tl.to("#working .ui-working-mark-cell", { keyframes: { opacity: [0.3, 1, 0.3] }, duration: 0.6, stagger: { each: 0.05, repeat: 1 }, ease: "sine.inOut" }, 1.7);
  tl.to("#working", { opacity: 0, duration: 0.2 }, 2.9);
  tl.from("#fixed", { opacity: 0, y: 6, duration: 0.35, ease: "power2.out" }, 3.05);

  tl.to("#vespin", { x: 400, y: 130, duration: 0.35, ease: "power2.in" }, 4.05);
  tl.set("#vespin", { zIndex: 0 }, 4.4);
  tl.to("#vespin", { x: 106, y: 128, duration: 0.45, ease: "power2.out" }, 4.4);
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

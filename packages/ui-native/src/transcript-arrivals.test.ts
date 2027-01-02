import { act, createElement, Fragment } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ArrivedRow, useArrivals } from "./transcript-arrivals.js";
import { TRANSCRIPT_ITEM, type TranscriptItem } from "./transcript-model.js";

const OPENED_AT = 1_000;

const ONE_FRAME_MS = 20;

const WHOLE_GLIDE_MS = 1_000;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ now: OPENED_AT });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function said(row: string, at: number): TranscriptItem {
  return {
    place: { message: row, row, member: undefined, piece: "line" },
    depth: 0,
    kind: TRANSCRIPT_ITEM.SAID,
    words: row,
    sender: undefined,
    received: true,
    by: undefined,
    at,
    stamp: undefined,
    joinsAbove: false,
    joinsBelow: false,
  };
}

const ASKED = [said("question", OPENED_AT - 1)];

const ANSWERED = [...ASKED, said("reply", OPENED_AT + 1)];

function Thread({
  items,
  cell,
}: {
  readonly items: readonly TranscriptItem[];
  readonly cell: string;
}) {
  const glide = useArrivals(items, true).glides.get("reply");

  return glide === undefined
    ? null
    : createElement(ArrivedRow, { key: cell, glide, children: undefined }, "reply");
}

function replyOpacity(thread: ReactTestRenderer): number {
  return thread.root.find(({ type }) => String(type) === "AnimatedView").props.style.opacity;
}

it("glides a reply in, and draws it whole when its row mounts again mid-glide", () => {
  let thread = create(createElement(Fragment));

  const draw = (items: readonly TranscriptItem[], cell: string) =>
    act(() => thread.update(createElement(Thread, { items, cell })));

  act(() => {
    thread = create(createElement(Thread, { items: ASKED, cell: "first" }));
  });

  draw(ANSWERED, "first");
  expect(replyOpacity(thread)).toBe(0);

  act(() => vi.advanceTimersByTime(ONE_FRAME_MS));
  expect(replyOpacity(thread)).toBeGreaterThan(0);
  expect(replyOpacity(thread)).toBeLessThan(1);

  draw(ANSWERED, "second");
  expect(replyOpacity(thread)).toBe(1);

  act(() => vi.advanceTimersByTime(WHOLE_GLIDE_MS));
  expect(replyOpacity(thread)).toBe(1);
});

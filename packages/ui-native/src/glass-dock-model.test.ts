import { describe, expect, it } from "vitest";
import { DEFAULT_DOCK_ROOM, heldWhile, resolvedDockRoom } from "./glass-dock-model.js";

describe("resolvedDockRoom", () => {
  it("seeds a cold bar kind with the default room height so first open needs no extra pass", () => {
    const kept = new Map<unknown, number>();
    const barKind = Symbol("composer");

    expect(resolvedDockRoom(kept, undefined, barKind, true)).toBe(DEFAULT_DOCK_ROOM);
  });

  it("returns the previously measured room height when warm", () => {
    const barKind = Symbol("composer");
    const kept = new Map<unknown, number>([[barKind, 96]]);

    expect(resolvedDockRoom(kept, undefined, barKind, true)).toBe(96);
  });

  it("ignores a stale measurement from a different bar kind", () => {
    const kept = new Map<unknown, number>();
    const previousKind = Symbol("composer");
    const nextKind = Symbol("mention-bar");

    expect(resolvedDockRoom(kept, { kind: previousKind, room: 120 }, nextKind, true)).toBe(
      DEFAULT_DOCK_ROOM,
    );
    expect(resolvedDockRoom(kept, { kind: nextKind, room: 56 }, nextKind, true)).toBe(56);
  });

  it("returns 0 when no bar is rendered", () => {
    const barKind = Symbol("composer");
    const kept = new Map<unknown, number>([[barKind, 96]]);

    expect(resolvedDockRoom(kept, { kind: barKind, room: 96 }, undefined, false)).toBe(0);
  });
});

describe("heldWhile", () => {
  it("runs at once while nothing is held", () => {
    const heights: number[] = [];

    heldWhile().run("bar", () => heights.push(96));
    expect(heights).toEqual([96]);
  });

  it("keeps only the newest of each measure until let go", () => {
    const heights: string[] = [];
    const held = heldWhile();

    expect(held.holding()).toBe(false);
    held.hold(true);
    expect(held.holding()).toBe(true);
    held.run("bar", () => heights.push("bar 200"));
    held.run("room", () => heights.push("room 210"));
    held.run("bar", () => heights.push("bar 400"));
    expect(heights).toEqual([]);

    held.hold(false);
    expect(held.holding()).toBe(false);
    expect(heights).toEqual(["bar 400", "room 210"]);

    held.hold(false);
    expect(heights).toEqual(["bar 400", "room 210"]);
  });
});

export const DEFAULT_DOCK_ROOM = 72;

export interface MeasuredDockRoom<Kind> {
  readonly kind: Kind;
  readonly room: number;
}

export function resolvedDockRoom<Kind>(
  kept: ReadonlyMap<Kind, number>,
  measured: MeasuredDockRoom<Kind> | undefined,
  kind: Kind,
  hasBar: boolean,
  defaultRoom: number = DEFAULT_DOCK_ROOM,
): number {
  if (!hasBar) return 0;

  if (measured !== undefined && measured.kind === kind) return measured.room;

  return kept.get(kind) ?? defaultRoom;
}

export interface HeldWhile {
  readonly holding: () => boolean;
  readonly hold: (held: boolean) => void;
  readonly run: (key: string, act: () => void) => void;
}

export function heldWhile(): HeldWhile {
  let holding = false;
  const waiting = new Map<string, () => void>();

  return {
    holding: () => holding,
    hold: (held) => {
      holding = held;

      if (held) return;
      const acts = [...waiting.values()];
      waiting.clear();

      for (const act of acts) act();
    },
    run: (key, act) => {
      if (holding) waiting.set(key, act);
      else act();
    },
  };
}

import { keepIdentity } from "@repo/wire";
import type { ChangeMessage } from "@tanstack/db";
import { heldOrder } from "./held-order.js";
import { movesBetween } from "./list-moves.js";
import type { HeardRows } from "./task-list-row-readers.js";

type Change<Row extends object> = ChangeMessage<Row, string>;

interface Listed {
  readonly id: string;
}

export interface ListedRows<Row extends object> extends HeardRows<Row> {
  readonly size: number;
  readonly moves: () => number;
  readonly keys: () => Iterable<string>;
  readonly values: () => Iterable<Row>;
}

export interface ListedRowsTaken<Row extends object> {
  readonly rows: ListedRows<Row>;
  readonly take: (list: readonly Row[]) => void;
}

export function listedRows<Row extends Listed>(): ListedRowsTaken<Row> {
  const byId = new Map<string, Row>();
  const hearers = new Set<(changes: readonly Change<Row>[]) => void>();
  let last: readonly Row[] = [];
  let moves = 0;

  const laid = (row: Row): readonly Change<Row>[] => {
    const was = byId.get(row.id);
    const now = was === undefined ? row : keepIdentity(was, row);

    if (now === was) return [];
    byId.set(row.id, now);

    return was === undefined
      ? [{ key: row.id, type: "insert", value: now }]
      : [{ key: row.id, type: "update", value: now, previousValue: was }];
  };

  const left = (id: string): readonly Change<Row>[] => {
    const was = byId.get(id);

    if (was === undefined) return [];
    byId.delete(id);

    return [{ key: id, type: "delete", value: was }];
  };

  const whole = (list: readonly Row[]): readonly Change<Row>[] => {
    const listed = new Set(list.map(({ id }) => id));
    const gone = [...byId.keys()].filter((id) => !listed.has(id));

    return [...gone.flatMap(left), ...list.flatMap(laid)];
  };

  return {
    rows: {
      get size() {
        return byId.size;
      },
      moves: () => moves,
      get: (id) => byId.get(id),
      keys: () => byId.keys(),
      values: () => byId.values(),
      subscribeChanges: (heard) => {
        hearers.add(heard);

        return { unsubscribe: () => hearers.delete(heard) };
      },
    },
    take: (list) => {
      if (list === last) return;
      const moved = movesBetween(last, list)?.moves;
      last = list;

      const changes =
        moved === undefined
          ? whole(list)
          : moved.flatMap(({ was, now }) => {
              if (now !== undefined) return laid(now);

              return was === undefined ? [] : left(was.id);
            });

      if (changes.length === 0) return;
      moves += 1;

      for (const heard of [...hearers]) heard(changes);
    },
  };
}

const NAMED_AGAIN_PAST = 100;

export interface RowsWindow<Row> {
  readonly read: () => readonly Row[];
  readonly listen: (heard: () => void) => () => void;
}

interface WindowAsked<Row> {
  readonly named: () => Iterable<string> | undefined;
  readonly holds: (row: Row) => boolean;
  readonly order: (one: Row, other: Row) => number;
}

function sameRows<Row>(one: readonly Row[], other: readonly Row[]): boolean {
  return one.length === other.length && one.every((row, at) => row === other[at]);
}

export function rowsWindow<Row extends Listed>(
  rows: ListedRows<Row>,
  { named, holds, order }: WindowAsked<Row>,
): RowsWindow<Row> {
  const hearers = new Set<() => void>();
  let held = heldOrder<Row>(order);
  let at: number | undefined;
  let drawn: readonly Row[] = [];
  let stop: (() => void) | undefined;

  const namedAgain = (): void => {
    held = heldOrder<Row>(order);
    at = rows.moves();

    for (const id of named() ?? rows.keys()) {
      const row = rows.get(id);

      if (row !== undefined && holds(row)) held.set(id, row);
    }
  };

  const read = (): readonly Row[] => {
    if (at === undefined || (stop === undefined && at !== rows.moves())) namedAgain();
    const next = held.entries();

    if (!sameRows(drawn, next)) drawn = next;

    return drawn;
  };

  const placed = (changes: readonly Change<Row>[]): boolean => {
    if (at === undefined) return true;

    if (changes.length > NAMED_AGAIN_PAST) {
      at = undefined;

      return true;
    }

    let moved = false;

    for (const change of changes) {
      const now = change.type !== "delete" && holds(change.value) ? change.value : undefined;

      if (now === held.get(change.key)) continue;
      moved = true;

      if (now === undefined) held.delete(change.key);
      else held.set(change.key, now);
    }

    return moved;
  };

  const heardMoves = (changes: readonly Change<Row>[]): void => {
    if (!placed(changes)) return;

    for (const heard of [...hearers]) heard();
  };

  return {
    read,
    listen: (heard) => {
      hearers.add(heard);

      if (stop === undefined) {
        if (at !== rows.moves()) at = undefined;
        const subscription = rows.subscribeChanges(heardMoves, { includeInitialState: false });
        stop = () => subscription.unsubscribe();
      }

      return () => {
        hearers.delete(heard);

        if (hearers.size > 0) return;
        stop?.();
        stop = undefined;
      };
    },
  };
}

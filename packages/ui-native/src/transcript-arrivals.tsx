import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Animated } from "react-native";
import { useReduceMotion } from "./accessibility.js";
import { useKept } from "./kept.js";
import { SPACE } from "./tokens/space.js";
import { arrivedSince, replyArrived } from "./transcript-arrivals-model.js";
import type { ChatThreadMark, TranscriptItem } from "./transcript-model.js";

const LIFT_SPRING = { toValue: 1, stiffness: 320, damping: 32, mass: 1, useNativeDriver: true };

const NUDGED_FROM = 0.5;

interface Glide {
  readonly begun: () => boolean;
  readonly begin: () => void;
}

export type Glides = ReadonlyMap<string, Glide>;

interface Arrivals {
  readonly items: readonly TranscriptItem[];
  readonly glides: Glides;
  readonly count: number;
}

const NO_GLIDES: Glides = new Map();

function newGlide(): Glide {
  let begun = false;

  return {
    begun: () => begun,
    begin: () => {
      begun = true;
    },
  };
}

export function useArrivals(
  items: readonly TranscriptItem[],
  follows: boolean,
): Pick<Arrivals, "glides" | "count"> {
  const reduceMotion = useReduceMotion();
  const animates = follows && !reduceMotion;
  const [openedAt] = useState(Date.now);

  const built = useMemo((): Arrivals => ({ items, glides: NO_GLIDES, count: 0 }), [items]);

  const keep = useCallback(
    (held: Arrivals, next: Arrivals): Arrivals => {
      if (held.items === next.items) return held;
      const { rows, grew } = arrivedSince(held.items, next.items, { openedAt, animates });

      if (!grew) return { ...held, items: next.items };
      const risen = rows.map(({ place }) => [place.row, newGlide()] as const);

      return {
        items: next.items,
        glides: risen.length === 0 ? held.glides : new Map([...held.glides, ...risen]),
        count: held.count + 1,
      };
    },
    [animates, openedAt],
  );

  const { glides, count } = useKept(built, keep);

  return { glides, count };
}

export function useReplyLift(thread: ChatThreadMark): Animated.Value {
  const reduceMotion = useReduceMotion();
  const [openedAt] = useState(Date.now);
  const [lift] = useState(() => new Animated.Value(1));
  const { root, replies, repliedAt } = thread;
  const seen = useRef({ root, replies });
  const rising = useRef(false);

  useLayoutEffect(() => {
    const was = seen.current;
    seen.current = { root, replies };

    if (was.root !== root) {
      if (rising.current) {
        rising.current = false;
        lift.setValue(1);
      }

      return;
    }

    if (reduceMotion) return;

    if (!replyArrived(was.replies, { replies, repliedAt }, openedAt)) return;
    lift.setValue(was.replies === 0 ? 0 : NUDGED_FROM);
    rising.current = true;
    Animated.spring(lift, LIFT_SPRING).start(({ finished }) => {
      if (finished) rising.current = false;
    });
  }, [root, replies, repliedAt, openedAt, reduceMotion, lift]);

  return lift;
}

export function Lifted({
  lift,
  children,
}: {
  readonly lift: Animated.Value;
  readonly children: ReactNode;
}) {
  const [style] = useState(() => ({
    opacity: lift,
    transform: [
      { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [SPACE.S4, 0] }) },
    ],
  }));

  return <Animated.View style={style}>{children}</Animated.View>;
}

export function ArrivedRow({
  glide,
  children,
}: {
  readonly glide: Glide;
  readonly children: ReactNode;
}) {
  const [lift] = useState(() => new Animated.Value(glide.begun() ? 1 : 0));

  useEffect(() => {
    if (glide.begun()) return;
    glide.begin();
    Animated.spring(lift, LIFT_SPRING).start();
  }, [glide, lift]);

  return <Lifted lift={lift}>{children}</Lifted>;
}

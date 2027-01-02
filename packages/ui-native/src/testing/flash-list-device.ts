import { createElement, type ReactNode, type Ref, useSyncExternalStore } from "react";
import type { ScaledSize } from "react-native";

const SCREEN_SCALE = 3;

export const PixelRatio = {
  getPixelSizeForLayoutSize: (size: number): number => Math.round(size * SCREEN_SCALE),
  roundToNearestPixel: (size: number): number => Math.round(size * SCREEN_SCALE) / SCREEN_SCALE,
};

let shownWindow: ScaledSize = {
  width: 0,
  height: 0,
  scale: SCREEN_SCALE,
  fontScale: 1,
};

const windowListeners = new Set<() => void>();

export const Dimensions = {
  get: (): ScaledSize => shownWindow,
  set: ({ window }: { readonly window: ScaledSize }): void => {
    shownWindow = window;

    for (const listener of windowListeners) listener();
  },
  addEventListener: (_change: "change", listener: () => void) => {
    windowListeners.add(listener);

    return { remove: () => windowListeners.delete(listener) };
  },
};

function followWindow(listener: () => void) {
  const following = Dimensions.addEventListener("change", listener);

  return () => {
    following.remove();
  };
}

export function useWindowDimensions(): ScaledSize {
  return useSyncExternalStore(followWindow, Dimensions.get);
}

export const Platform = { constants: { reactNativeVersion: { major: 0, minor: 88, patch: 1 } } };

type ViewProps = { readonly children?: ReactNode; readonly ref?: Ref<unknown> };

export function View({ children, ref }: ViewProps): ReactNode {
  return createElement("View", { ref }, children);
}

const SPRING_MS = { FRAME: 16, WHOLE: 400 } as const;

const FIRST_FRAME = 0.04;

class Value {
  #drawn: number;
  readonly #views = new Set<() => void>();
  #frames: readonly ReturnType<typeof setTimeout>[] = [];

  constructor(drawn: number) {
    this.#drawn = drawn;
  }

  readonly get = (): number => this.#drawn;

  readonly draw = (view: () => void) => {
    this.#views.add(view);

    return () => {
      this.#views.delete(view);

      if (this.#views.size === 0) this.stop();
    };
  };

  spring(toValue: number): void {
    this.#frames = [
      setTimeout(() => this.#set(FIRST_FRAME * toValue), SPRING_MS.FRAME),
      setTimeout(() => this.#set(toValue), SPRING_MS.WHOLE),
    ];
  }

  stop(): void {
    for (const frame of this.#frames) clearTimeout(frame);
  }

  interpolate(): Value {
    return this;
  }

  #set(drawn: number): void {
    this.#drawn = drawn;

    for (const view of this.#views) view();
  }
}

const OPAQUE = new Value(1);

function AnimatedView({
  style,
  ...props
}: ViewProps & { readonly style?: { readonly opacity?: unknown } | undefined }): ReactNode {
  const value = style?.opacity instanceof Value ? style.opacity : OPAQUE;
  const opacity = useSyncExternalStore(value.draw, value.get);

  return createElement("AnimatedView", { ...props, style: { opacity } });
}

export const AccessibilityInfo = {
  isReduceMotionEnabled: () => Promise.resolve(false),
  addEventListener: () => ({ remove: () => {} }),
};

export const ScrollView = View;

export const RefreshControl = View;

export const I18nManager = { isRTL: false };

export const Animated = {
  Value,
  View: AnimatedView,
  spring: (value: Value, { toValue }: { readonly toValue: number }) => ({
    start: () => value.spring(toValue),
    stop: () => value.stop(),
  }),
  ScrollView,
  createAnimatedComponent: <Component>(component: Component): Component => component,
  event: () => () => {},
};

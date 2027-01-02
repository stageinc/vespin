import {
  BAR_TITLE,
  NO_GROUND,
  useBarScheme,
  useColors,
  useReduceTransparency,
  useWindowSizeClass,
  WINDOW_SIZE_CLASS,
} from "@repo/ui-native";
import { type NativeStackNavigationProp, Stack, useNavigation } from "expo-router";
import { createContext, useContext, useEffect, useState } from "react";
import { deduplicatePushRouter } from "./stack-router.js";

export const SHORT_SHEET_DETENTS = [0.5, 1];

function shortOfFull(index: number): boolean {
  return index < SHORT_SHEET_DETENTS.length - 1;
}

const SheetHalf = createContext(true);

export function SheetStack() {
  const compact = useWindowSizeClass() === WINDOW_SIZE_CLASS.COMPACT;
  const sheet = useNavigation<NativeStackNavigationProp<Record<string, undefined>>>();
  const [half, setHalf] = useState(true);

  useEffect(() => {
    if (compact) setHalf(true);
  }, [compact]);

  useEffect(
    () => sheet.addListener("sheetDetentChange", (event) => setHalf(shortOfFull(event.data.index))),
    [sheet],
  );

  return (
    <SheetHalf value={half}>
      <Stack
        UNSTABLE_router={deduplicatePushRouter}
        screenOptions={{
          title: "",
          headerUserInterfaceStyle: useBarScheme(),
          contentStyle: { backgroundColor: NO_GROUND },
        }}
      />
    </SheetHalf>
  );
}

export function useGroupedPageOptions() {
  const colors = useColors();

  return {
    title: "",
    headerUserInterfaceStyle: useBarScheme(),
    headerTintColor: colors.TEXT,
    headerTitleStyle: { ...BAR_TITLE.SCREEN, color: colors.TEXT },
    headerBackButtonDisplayMode: "minimal",
    headerShadowVisible: false,
    contentStyle: { backgroundColor: colors.GROUPED },
  } as const;
}

export function useSheetAtHalf(): boolean {
  const compact = useWindowSizeClass() === WINDOW_SIZE_CLASS.COMPACT;
  const reduceTransparency = useReduceTransparency();
  const half = useContext(SheetHalf);

  return compact && half && !reduceTransparency;
}

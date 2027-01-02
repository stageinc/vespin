import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useAccessibilitySize, useScaledSize } from "./accessibility.js";
import type { FieldMenu } from "./button.js";
import { GLYPH } from "./glyph.js";
import { MenuButton } from "./menu-button.js";
import { NativeAvatar } from "./message-row.js";
import { borderedFill } from "./native-button.js";
import { NativeGlyph } from "./native-glyph.js";
import { RowWords } from "./native-row-parts.js";
import type { PageFollowing } from "./page-header.js";
import { Press } from "./press.js";
import { type MenuGroup, ROW_ACTION_TONE } from "./row-menu-model.js";
import { useBarScheme, useColors } from "./tokens/colors.js";
import {
  GLYPH_GAP,
  LAYOUT_SIZE,
  MARK_SIZE,
  RADIUS,
  SPACE,
  SPACE_OFF_GRID,
} from "./tokens/space.js";
import { ROLE_SIZE } from "./tokens/type.js";

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: GLYPH_GAP.COMPACT,
    minHeight: LAYOUT_SIZE.SMALL_SYSTEM_BUTTON.HEIGHT,
    paddingHorizontal: SPACE.S3,
    paddingVertical: SPACE.S1,
    borderRadius: RADIUS.PILL,
  },
  bounded: { maxWidth: "100%" },
  reaches: { marginVertical: -LAYOUT_SIZE.SMALL_SYSTEM_BUTTON.REACH },
  reach: { paddingVertical: LAYOUT_SIZE.SMALL_SYSTEM_BUTTON.REACH },
  faces: { flexDirection: "row", alignItems: "center" },
  overlaps: { marginLeft: -SPACE.S1 },
  more: { paddingLeft: SPACE_OFF_GRID.S1_5 },
});

function fieldMenuGroups(menu: FieldMenu): readonly MenuGroup[] {
  return [
    menu.choices,
    (menu.actions ?? []).map(({ label, symbol, destructive, disabled, onPress }) => ({
      label,
      symbol,
      disabled,
      tone: destructive ? ROW_ACTION_TONE.DESTRUCTIVE : ROW_ACTION_TONE.NEUTRAL,
      onPress,
    })),
  ];
}

function ChipWords({
  mark,
  label,
  pressable = true,
  opensMenu = false,
}: {
  readonly mark?: ReactNode;
  readonly label: string;
  readonly pressable?: boolean | undefined;
  readonly opensMenu?: boolean | undefined;
}) {
  const colors = useColors();
  const scheme = useBarScheme();
  const glyphSize = useScaledSize(MARK_SIZE.SMALL_GLYPH);
  const stacked = useAccessibilitySize();

  return (
    <View
      style={[
        styles.chip,
        { backgroundColor: pressable ? borderedFill(colors, scheme) : colors.FILL_STRONG },
      ]}
    >
      {mark}
      <RowWords weight="500" ink={colors.TEXT_BODY} lines={stacked ? undefined : 1} figures>
        {label}
      </RowWords>
      {opensMenu ? (
        <NativeGlyph glyph={GLYPH.FILTER_OPENS} size={glyphSize} color={colors.TEXT_MUTED} />
      ) : null}
    </View>
  );
}

export function NativeFieldChip({
  label,
  mark,
  menu,
}: {
  readonly label: string;
  readonly mark: ReactNode;
  readonly menu?: FieldMenu | undefined;
}) {
  if (menu === undefined) {
    return (
      <View accessible accessibilityLabel={label} style={styles.bounded}>
        <ChipWords mark={mark} label={label} pressable={false} />
      </View>
    );
  }

  return (
    <MenuButton
      label={`${menu.label}, ${label}`}
      groups={fieldMenuGroups(menu)}
      style={[styles.bounded, styles.reaches]}
    >
      <View style={styles.reach}>
        <ChipWords mark={mark} label={label} opensMenu />
      </View>
    </MenuButton>
  );
}

export function NativeFollowingChip({ label, faces, more, hint, heard, onPress }: PageFollowing) {
  const colors = useColors();

  return (
    <Press
      onPress={onPress}
      hitSlop={LAYOUT_SIZE.SMALL_SYSTEM_BUTTON.REACH}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityValue={{ text: heard }}
      accessibilityHint={hint}
      testID="following-chip"
      style={styles.bounded}
    >
      <ChipWords
        label={label}
        mark={
          faces.length === 0 ? null : (
            <View style={styles.faces}>
              {faces.map((face, at) => (
                <View key={at} style={at === 0 ? undefined : styles.overlaps}>
                  <NativeAvatar
                    name={face.name}
                    id={face.id}
                    picture={face.picture}
                    size={MARK_SIZE.FACE}
                  />
                </View>
              ))}
              {more === 0 ? null : (
                <View style={styles.more}>
                  <RowWords size={ROLE_SIZE.TIME} weight="500" ink={colors.TEXT_MUTED} figures>
                    {`+${more}`}
                  </RowWords>
                </View>
              )}
            </View>
          )
        }
      />
    </Press>
  );
}

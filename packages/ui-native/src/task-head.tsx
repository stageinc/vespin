import { TASK_PRIORITY_WORDS, TASK_STATUS_WORDS } from "@repo/features/task-standing-words";
import type { TaskPriority, TaskStatus } from "@repo/features/task-wire";
import { StyleSheet, View } from "react-native";
import { useAccessibilitySize } from "./accessibility.js";
import { type HeldAct, HeldMenu, heldItem } from "./held-menu.js";
import type { Face } from "./marks.js";
import { NativeAvatar } from "./message-row.js";
import { NativeFieldChip, NativeFollowingChip } from "./native-field-chip.js";
import { NativePriorityMark, NativeTaskStatusMark } from "./native-row-marks.js";
import { NativeUnassignedMark } from "./native-row-parts.js";
import { NativeText } from "./native-text.js";
import type { PageFollowing, StandingMenus } from "./page-header.js";
import { ReplayPrivate } from "./replay-private.js";
import { heardActs } from "./row-menu-model.js";
import { useColors } from "./tokens/colors.js";
import { LAYOUT_SIZE, MARK_SIZE, SPACE, SPACE_OFF_GRID } from "./tokens/space.js";
import { TEXT_SIZE } from "./tokens/type.js";
import { useUnderBar } from "./use-under-bar.js";

type TaskHeadProps = {
  readonly name: string;
  readonly nameActs: readonly HeldAct[];
  readonly status: TaskStatus | undefined;
  readonly priority: TaskPriority | undefined;
  readonly assignee: Face & { readonly nobody: boolean };
  readonly following?: PageFollowing | undefined;
  readonly menus?: StandingMenus | undefined;
  readonly onUnderBar?: ((under: boolean) => void) | undefined;
};

const styles = StyleSheet.create({
  head: {
    alignItems: "flex-start",
    gap: SPACE_OFF_GRID.S2_5,
    paddingHorizontal: LAYOUT_SIZE.CARD_HEAD.HORIZONTAL,
    paddingTop: LAYOUT_SIZE.CARD_HEAD.TOP,
    paddingBottom: LAYOUT_SIZE.CARD_HEAD.BOTTOM,
  },
  title: { fontSize: TEXT_SIZE.TITLE_3, fontWeight: "600" },
  lines: { alignItems: "flex-start", maxWidth: "100%", gap: SPACE.S4 },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    maxWidth: "100%",
    columnGap: SPACE.S2,
    rowGap: SPACE.S4,
  },
  stacked: { flexDirection: "column", flexWrap: "nowrap", alignItems: "flex-start" },
  shrinks: { flexShrink: 1, maxWidth: "100%" },
});

export function TaskHead({
  name,
  nameActs,
  status,
  priority,
  assignee,
  following,
  menus,
  onUnderBar,
}: TaskHeadProps) {
  const colors = useColors();
  const stacked = useAccessibilitySize();
  const onLayout = useUnderBar(onUnderBar);
  const acts = heardActs([nameActs.map(heldItem)]);
  const line = [styles.chips, stacked ? styles.stacked : undefined];

  return (
    <View style={[styles.head, { backgroundColor: colors.RAISED }]} onLayout={onLayout}>
      <HeldMenu acts={nameActs} ground={[colors.RAISED]}>
        <ReplayPrivate>
          <NativeText
            accessibilityRole="header"
            accessibilityActions={acts.map((act) => ({ name: act.name, label: act.name }))}
            onAccessibilityAction={({ nativeEvent }) =>
              acts.find((act) => act.name === nativeEvent.actionName)?.onPress()
            }
            testID="task-title"
            style={[styles.title, { color: colors.TEXT }]}
          >
            {name}
          </NativeText>
        </ReplayPrivate>
      </HeldMenu>
      <View style={styles.lines}>
        {status === undefined && priority === undefined ? null : (
          <View style={line}>
            {status === undefined ? null : (
              <NativeFieldChip
                label={TASK_STATUS_WORDS[status]}
                mark={<NativeTaskStatusMark status={status} />}
                menu={menus?.status}
              />
            )}
            {priority === undefined ? null : (
              <NativeFieldChip
                label={TASK_PRIORITY_WORDS[priority]}
                mark={<NativePriorityMark priority={priority} />}
                menu={menus?.priority}
              />
            )}
          </View>
        )}
        <View style={line}>
          <ReplayPrivate style={styles.shrinks}>
            <NativeFieldChip
              label={assignee.name}
              mark={
                assignee.nobody ? (
                  <NativeUnassignedMark size={MARK_SIZE.FACE} />
                ) : (
                  <NativeAvatar
                    name={assignee.name}
                    id={assignee.id}
                    picture={assignee.picture}
                    size={MARK_SIZE.FACE}
                  />
                )
              }
              menu={menus?.assignee}
            />
          </ReplayPrivate>
          {following === undefined ? null : <NativeFollowingChip {...following} />}
        </View>
      </View>
    </View>
  );
}

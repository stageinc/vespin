import { NEEDS_YOU } from "@repo/features/inbox-list-model";
import type { ManagerFace } from "@repo/features/manager-face";
import type { ModelProvider } from "@repo/features/models-wire";
import { sinceHeard } from "@repo/features/time-format";
import { useAccessibilitySize, useScaledSize, useVoiceOver } from "./accessibility.js";
import { FacedRow } from "./faced-row.js";
import { useAgeWhile } from "./minute.js";
import { NativeRowFrame } from "./native-row-frame.js";
import { NativeRowTime } from "./native-row-marks.js";
import { NativeAgentTile, RowWords } from "./native-row-parts.js";
import { ROW_TEST_ID, type RowActs } from "./row-look.js";
import { AGENT_UNREAD } from "./task-rows-look.js";
import { useColors } from "./tokens/colors.js";
import { MARK_SIZE, ROW_INSET } from "./tokens/space.js";
import { ROLE_SIZE } from "./tokens/type.js";

const LINES = { STANDARD: 1, ACCESSIBILITY: 3 } as const;

type MailRowProps = RowActs & {
  readonly id: string;
  readonly sender: string;
  readonly harness: ModelProvider | undefined;
  readonly face: ManagerFace | undefined;
  readonly title: string | undefined;
  readonly words: string;
  readonly unread: boolean;
  readonly needsYou: boolean;
  readonly at: number;
};

export function MailRow(props: MailRowProps) {
  const { sender, harness, face, title, words, unread, needsYou, at } = props;
  const colors = useColors();
  const lines = useAccessibilitySize() ? LINES.ACCESSIBILITY : LINES.STANDARD;
  const faceSize = useScaledSize(MARK_SIZE.MESSAGE_FACE);
  const now = useAgeWhile(at, useVoiceOver());

  return (
    <NativeRowFrame
      {...props}
      testId={ROW_TEST_ID.THREAD}
      heard={{
        label: title ?? sender,
        value: [
          unread && AGENT_UNREAD,
          needsYou && NEEDS_YOU.LABEL,
          title === undefined ? undefined : sender,
          words,
          sinceHeard(at, now),
        ],
      }}
      vertical={ROW_INSET.ACTIVITY_VERTICAL}
      rule={false}
      row={
        <FacedRow
          dot={{ unread, faded: false }}
          face={<NativeAgentTile harness={harness} face={face} size={faceSize} />}
          title={
            <RowWords size={ROLE_SIZE.WRITER} weight="700" ink={colors.TEXT} lines={lines}>
              {sender}
            </RowWords>
          }
          end={<NativeRowTime at={at} />}
        >
          {title === undefined ? null : (
            <RowWords
              size={ROLE_SIZE.ROW_TITLE}
              ink={unread ? colors.TEXT : colors.TEXT_BODY}
              lines={lines}
            >
              {title}
            </RowWords>
          )}
          {words === "" ? null : (
            <RowWords size={ROLE_SIZE.ROW_LINE} ink={colors.TEXT_MUTED} lines={lines}>
              {words}
            </RowWords>
          )}
        </FacedRow>
      }
    />
  );
}

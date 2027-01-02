export const WORDS_END = "\u2063";

export const SELECTABLE_ID = {
  WORDS: "selectable-words",
  CELL: "selectable-cell",
} as const;

export type SelectableId = (typeof SELECTABLE_ID)[keyof typeof SELECTABLE_ID];

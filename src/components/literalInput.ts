/** Keep WebKit's writing aids out of names, queries and other literal values. */
export const literalInput = {
  autoCorrect: "off",
  autoCapitalize: "none",
  autoComplete: "off",
  spellCheck: false,
  writingsuggestions: "false",
} as const;

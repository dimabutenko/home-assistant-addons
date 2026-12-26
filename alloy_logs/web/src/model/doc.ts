// What the parts of a block mean. A declaration of a type is such a description; the source text is explained from it (explain.ts).
// Facts are from the reference pages of Alloy v1.23.0.

export interface BlockDoc {
  hint: string;
  /** By attribute name. */
  attrs?: Record<string, string>;
  /** The nested blocks, by name. */
  blocks?: Record<string, BlockDoc>;
}

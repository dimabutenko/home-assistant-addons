// The hints of everything on the page that is not a part of a block: buttons, inputs, lines.

export interface Control {
  label: string;
  /** `noun`: what the chain it works on consists of. */
  hint: (noun: string) => string;
}

const control = (label: string, hint: Control['hint']): Control => ({ label, hint });

export const BUTTONS = {
  moveUp: control('Move up', (noun) => `Run this ${noun} one step earlier.`),
  moveDown: control('Move down', (noun) => `Run this ${noun} one step later.`),
  addBefore: control('Add before', (noun) => `Add a new ${noun} above this one.`),
  addAfter: control('Add after', (noun) => `Add a new ${noun} below this one.`),
  addInside: control('Add inside', (noun) => `Add a new ${noun} into this one.`),
  copy: control('Copy', (noun) => `Put a copy of this ${noun} below it.`),
  remove: control('Delete', (noun) => `Remove this ${noun}. Nothing is written until you save.`),
  detach: control('Detach', () => 'Put the stages of the block here in its place. Nothing is written until you save.'),
  addRule: control('Add rule', () => 'Add a rule at the end of the list.'),
  dryRun: control('Dry run', () => 'Try the stages on a log line that you enter, also before the changes are saved.'),
  addStage: control('Add stage', () => 'Add a stage at the end of the chain.'),
  makeBlock: control('Make block', () => 'Make a reusable block from stages, and put it in the places which are like them.'),
  deleteComponent: control('Delete', () => 'Remove this component and the references to it. You see the changes before anything is written.'),
  disconnect: control('Disconnect', () => 'Take this connection out of the configuration. Nothing is written until you save.'),
  addBlock: control('+ Add block', () => 'Create a new component in a file of its own.'),
  addNested: control('Add block', (noun) => `Add a ${noun} block.`),
  addRow: control('Add row', () => 'Add a name and its value.'),
  removeRow: control('×', () => 'Remove this row.'),
  removeBlock: control('Remove', (noun) => `Remove this ${noun} block. Nothing is written until you save.`),
  settings: control('Settings', () => 'Edit the settings in a form.'),
  edit: control('Edit', () => 'Edit the comment and the text of this part.'),
  form: control('Form', () => 'Edit the settings in a form.'),
  source: control('Code', () => 'Show the text as it is in the file.'),
  download: control('Download', () => 'Download all configuration files as a zip archive.'),
  review: control('Review changes', () => 'Compare the files with your changes, then save. Nothing is written before.'),
  undo: control('Undo', () => 'Take back the last change that is not saved.'),
  discardAll: control('Discard all', () => 'Forget all changes that are not saved.'),
  apply: control('Apply', () => 'Put this into the pending changes. It is not saved yet.'),
  add: control('Add', () => 'Put the new block into the pending changes. It is not saved yet.'),
  save: control('Save', () => 'Check the files with Alloy, write them and reload Alloy. On an error the old files stay.'),
};

export const INPUTS = {
  /** The window of the selector of stage.match. */
  selectorLabels: 'Conditions on the labels of the stream; all must hold, and Alloy needs at least one. The values of =~ and !~ '
    + 'are regexes that match the whole value.',
  selectorLines: 'Conditions on the line; all must hold. Each one is a regex that matches anywhere in the line.',
  selectorNoLabel: 'Alloy needs at least one label condition.',
  /** With several line conditions, the one that a selection in a line goes to. */
  selectorPick: 'Select a piece of a line to add it as a block to the line condition with the highlighted border.',
  /** Lines of the live debugging in the block editor. */
  sampleEnters: 'A line from the log is the one that enters this component: the stages above the match may have changed it.',
  sampleWaiting: 'No line has arrived yet. The page waits: a line appears as it enters the component.',
  sampleStopped: 'No line arrived. Read the log again or paste a line.',
  sampleOff: 'Live debugging is off: turn on the add-on option live_debugging and restart, or paste a line.',
  /** Matching in the block editor. */
  matchArriving: 'Lines appear as they enter the component.',
  matchPick: 'Select a piece of a line to add it as a block: it goes after the selected block, else at the end.',
  matchRule: 'A rule reads values of labels, not lines: paste values.',
  matchKeys: 'The expression is tried on names of keys, not on the line: paste names.',
  matchSkip: 'A number in a piece of text that matches is not hidden: paste texts.',
  matchReplace: 'What the groups in parentheses match is replaced, in every match.',
  matchNoGroup: 'Without a group in parentheses nothing is replaced: turn on capture on a block, or write ( ) in the text.',
  matchTemplate: 'The new text is a template: it is shown as written, not evaluated.',
  matchExtract: 'Each named captured piece becomes an extracted value.',
  matchNoName: 'Nothing is extracted: turn on capture on a block and give the value a name.',
  matchFirstline: 'A line that matches starts an entry; the lines after it that do not are joined to it.',
  wiring: 'Drag from the right dot of a block to the left dot of another one to connect them. Click a line to disconnect.',
  /** For a graph that can also be drawn top to bottom and used from the keyboard. */
  ports: 'Drag from the dot where lines leave a block to the dot where they enter another one. From the keyboard: on a '
    + 'block press C, choose the target with the arrows, press Enter. To disconnect, open a line: click, tap or Enter.',
  comment: 'A note for people, kept as // lines above the block. Alloy ignores it.',
  code: 'The text of the block in the Alloy configuration language.',
  label: 'The name of the new component. Other blocks refer to it by type and label.',
  usedBy: 'The source that is to apply these rules to its lines.',
  stageType: 'What the new stage does.',
  editRegex: 'Build and edit the expression as blocks.',
  editSelector: 'Build and edit the selector as conditions.',
  emptyString: 'Write "" into the file. This differs from leaving the field out, which means the default.',
  expression: 'This value is not a plain text but code, such as a reference or sys.env(...). It is written as it is.',
};

/** The mark of a block whose log lines are lost. */
export const NOWHERE = { label: 'sends nowhere', hint: 'No path leads from this block to a loki.write: its log lines are lost.' };

export const PENDING = 'Changes of stages or rules are collected here and written only when you save them.';

export interface LineKind {
  /** For the legend. */
  label: string;
  legend: string;
  hint: (from: string, to: string) => string;
}

/** The lines of the component graph: `data` carries log lines, `config` only a value. */
export const LINES: Record<'data' | 'config', LineKind> = {
  data: {
    label: 'Log lines flow',
    legend: 'A solid line carries log lines (or metrics) from one block to the next.',
    hint: (from, to) => `Log lines go from ${from} to ${to}.`,
  },
  config: {
    label: 'Takes the rules of',
    legend: 'A dashed line carries no log lines: the block on the right takes something, such as rules, from the block on the left.',
    hint: (from, to) => `${to} takes the rules or another value of ${from}. No log lines go this way.`,
  },
};

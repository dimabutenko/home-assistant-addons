/** One run of log text with the colour class it was printed in (`''` = default). */
export interface AnsiSegment {
  text: string;
  cls: string;
}

const NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];

/**
 * Split a line (or a whole log) with ANSI SGR escapes into segments. Only colours and bold are kept; every other escape
 * sequence is dropped, so the text can be rendered as plain text (never as HTML).
 */
export function parseAnsi(input: string): AnsiSegment[] {
  const out: AnsiSegment[] = [];
  let fg = '';
  let bold = false;
  let last = 0;
  const push = (text: string): void => {
    if (!text) return;
    const cls = [fg && `ansi-${fg}`, bold && 'ansi-bold'].filter(Boolean).join(' ');
    const prev = out[out.length - 1];
    if (prev && prev.cls === cls) prev.text += text;
    else out.push({ text, cls });
  };
  // CSI sequences: ESC [ params final-byte
  const re = /\u001b\[([0-9;?]*)([ -/]*[@-~])/g;
  for (let m = re.exec(input); m; m = re.exec(input)) {
    push(input.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[2] !== 'm') continue;
    const codes = m[1] === '' ? [0] : m[1].split(';').map((c) => Number(c) || 0);
    for (const c of codes) {
      if (c === 0) {
        fg = '';
        bold = false;
      } else if (c === 1) bold = true;
      else if (c === 22) bold = false;
      else if (c >= 30 && c <= 37) fg = NAMES[c - 30];
      else if (c >= 90 && c <= 97) fg = `bright-${NAMES[c - 90]}`;
      else if (c === 39) fg = '';
    }
  }
  push(input.slice(last).replace(/\u001b/g, ''));
  return out;
}

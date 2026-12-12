/**
 * Word timing from a CTC head and a word boundary head: forced alignment of a
 * transcript's labels on the CTC frames, then each word's start and end moved
 * to the frame where the boundary head places it. A port of transformers'
 * `CohereAsrV2Processor.align_word_timestamps` (torchaudio's `forced_align`
 * and `merge_tokens`, and its boundary placement), kept step for step.
 */

/**
 * A word with its start and end, in seconds from the start of the audio.
 * @category Speech / Types
 */
export type TimedWord = {
  /** The word as it is written in the transcript, punctuation included. */
  readonly text: string;
  /** Start of the word, in seconds. */
  readonly start: number;
  /** End of the word, in seconds. */
  readonly end: number;
};

/**
 * CTC forced alignment: the label each frame takes on the most likely path
 * that spells `targets`, blanks allowed between them. torchaudio's
 * `forced_align`, ties included: scores are summed in float32 as it does.
 * @param logProbs Log-probabilities, `frames` rows of `classes` values.
 * @param frames Number of frames.
 * @param classes Number of classes per frame, the blank included.
 * @param targets Labels to align, without the blank; at most `frames` labels
 * plus repeats (a repeated label needs a blank frame between).
 * @param blank The blank class.
 * @returns The class of every frame.
 */
export function forcedAlign(
  logProbs: Float32Array,
  frames: number,
  classes: number,
  targets: readonly number[],
  blank: number
): Int32Array {
  'worklet';
  const L = targets.length;
  const S = 2 * L + 1;
  let repeats = 0;
  for (let i = 1; i < L; i++) if (targets[i] === targets[i - 1]) repeats++;
  const label = (s: number) => (s % 2 === 0 ? blank : targets[Math.floor(s / 2)]!);
  const lp = (t: number, s: number) => logProbs[t * classes + label(s)]!;
  // Two rows of float32 alphas, as torchaudio keeps them.
  const alphas = [new Float32Array(S).fill(-Infinity), new Float32Array(S).fill(-Infinity)];
  const back = new Int8Array(frames * S);
  let start = frames - (L + repeats) > 0 ? 0 : 1;
  let end = S === 1 ? 1 : 2;
  for (let s = start; s < end; s++) alphas[0]![s] = lp(0, s);
  for (let t = 1; t < frames; t++) {
    if (frames - t <= L + repeats) {
      if (start % 2 === 1 && targets[Math.floor(start / 2)] !== targets[Math.floor(start / 2) + 1])
        start++;
      start++;
    }
    if (t <= L + repeats) {
      if (
        end % 2 === 0 &&
        end < 2 * L &&
        targets[Math.floor(end / 2) - 1] !== targets[Math.floor(end / 2)]
      )
        end++;
      end++;
    }
    const cur = alphas[t % 2]!;
    const prev = alphas[(t - 1) % 2]!;
    cur.fill(-Infinity);
    let s0 = start;
    if (start === 0) {
      cur[0] = prev[0]! + lp(t, 0);
      back[t * S] = 0;
      s0++;
    }
    for (let s = s0; s < end; s++) {
      const x0 = prev[s]!;
      const x1 = prev[s - 1]!;
      const x2 =
        s % 2 !== 0 && s !== 1 && targets[Math.floor(s / 2)] !== targets[Math.floor(s / 2) - 1]
          ? prev[s - 2]!
          : -Infinity;
      let best: number;
      let step: number;
      if (x2 > x1 && x2 > x0) {
        best = x2;
        step = 2;
      } else if (x1 > x0 && x1 > x2) {
        best = x1;
        step = 1;
      } else {
        best = x0;
        step = 0;
      }
      back[t * S + s] = step;
      cur[s] = best + lp(t, s);
    }
  }
  const last = alphas[(frames - 1) % 2]!;
  let s = S > 1 && !(last[S - 1]! > last[S - 2]!) ? S - 2 : S - 1;
  const path = new Int32Array(frames);
  for (let t = frames - 1; t >= 0; t--) {
    path[t] = label(s);
    s -= back[t * S + s]!;
  }
  return path;
}

/**
 * Runs of one label in a frame path, blanks dropped: torchaudio's
 * `merge_tokens`.
 * @param path The class of every frame.
 * @param blank The blank class.
 * @returns `[start, end)` frame spans, one per aligned label, in order.
 */
export function mergeTokens(path: Int32Array, blank: number): [number, number][] {
  'worklet';
  const spans: [number, number][] = [];
  let runStart = 0;
  for (let t = 1; t <= path.length; t++) {
    if (t === path.length || path[t] !== path[runStart]) {
      if (path[runStart] !== blank) spans.push([runStart, t]);
      runStart = t;
    }
  }
  return spans;
}

const UNREACHABLE = -1e18;

/**
 * Places every word's start and end, `start_1 < end_1 <= start_2 < ...`, each
 * word at least `minDuration` frames long and each boundary within `window`
 * frames of its anchor, maximizing the boundary scores minus `penalty` per
 * frame away from the anchors (transformers' `_place_word_boundaries`).
 * @param startScores Log-sigmoid score of a word starting at each frame.
 * @param endScores Log-sigmoid score of a word ending at each frame.
 * @param anchors Each word's `[start, end]` frames from the CTC alignment.
 * @param window Frames a boundary may move from its anchor.
 * @param penalty Score subtracted per frame moved.
 * @param minDuration Shortest word, in frames.
 * @returns Each word's `[start, end]` frames, or `null` when no placement
 * satisfies the constraints.
 */
export function placeWordBoundaries(
  startScores: Float64Array,
  endScores: Float64Array,
  anchors: readonly (readonly [number, number])[],
  window: number,
  penalty: number,
  minDuration: number
): [number, number][] | null {
  'worklet';
  if (anchors.length === 0) return [];
  const positions = startScores.length;
  let prevStart = 0;
  let prevValues: Float64Array | null = null;
  let prevBest = new Float64Array(0);
  let prevBestIndex = new Int32Array(0);
  const backs: ([number, Int32Array] | null)[] = [];
  for (let boundary = 0; boundary < 2 * anchors.length; boundary++) {
    const anchor = anchors[Math.floor(boundary / 2)]![boundary % 2]!;
    const low = Math.max(0, Math.floor(anchor - window));
    const high = Math.min(positions - 1, Math.ceil(anchor + window));
    if (low > high) return null;
    const source = boundary % 2 === 0 ? startScores : endScores;
    const values = new Float64Array(high - low + 1);
    if (prevValues === null) {
      for (let i = 0; i < values.length; i++) {
        values[i] = source[low + i]! - penalty * Math.abs(low + i - anchor);
      }
      backs.push(null);
    } else {
      // An end comes at least `minDuration` frames after its start, a start
      // no earlier than the previous end.
      const gap = boundary % 2 === 1 ? minDuration : 0;
      const index = new Int32Array(values.length);
      for (let i = 0; i < values.length; i++) {
        const position = low + i;
        const score = source[position]! - penalty * Math.abs(position - anchor);
        const latest = Math.min(position - gap, prevStart + prevValues.length - 1) - prevStart;
        const reachable = latest >= 0;
        const at = Math.max(latest, 0);
        const best = reachable ? prevBest[at]! : UNREACHABLE;
        values[i] = best > UNREACHABLE / 2 ? score + best : UNREACHABLE;
        index[i] = reachable ? prevBestIndex[at]! : 0;
      }
      backs.push([prevStart, index]);
    }
    let max = -Infinity;
    for (const v of values) if (v > max) max = v;
    if (max < UNREACHABLE / 2) return null;
    prevStart = low;
    prevValues = values;
    // Running maxima, and among equal ones the latest position.
    prevBest = new Float64Array(values.length);
    prevBestIndex = new Int32Array(values.length);
    for (let i = 0; i < values.length; i++) {
      prevBest[i] = i === 0 ? values[0]! : Math.max(prevBest[i - 1]!, values[i]!);
      const candidate = values[i]! >= prevBest[i]! ? i : 0;
      prevBestIndex[i] = i === 0 ? candidate : Math.max(prevBestIndex[i - 1]!, candidate);
    }
  }
  let argmax = 0;
  for (let i = 1; i < prevValues!.length; i++)
    if (prevValues![i]! > prevValues![argmax]!) argmax = i;
  let position = prevStart + argmax;
  const path = [position];
  let windowStart = prevStart;
  for (let boundary = 2 * anchors.length - 1; boundary > 0; boundary--) {
    const [start, index] = backs[boundary]!;
    position = start + index[position - windowStart]!;
    windowStart = start;
    path.push(position);
  }
  path.reverse();
  return anchors.map((_, word) => [path[2 * word]!, path[2 * word + 1]!]);
}

/**
 * Python's `str.casefold` for the languages these models write: lower case,
 * with `ß` as `ss` and every sigma as `σ`.
 * @param text Text, already NFKC-normalized.
 * @returns The case-folded text.
 */
export function casefold(text: string): string {
  'worklet';
  return Array.from(text, (c) => c.toLowerCase())
    .join('')
    .replace(/ß/g, 'ss')
    .replace(/ς/g, 'σ');
}

/**
 * Whether a character is a Chinese character or Japanese kana.
 * @param char One character.
 * @returns `true` for CJK ideographs, hiragana, katakana and their extensions.
 */
function isChineseOrJapaneseChar(char: string): boolean {
  'worklet';
  const c = char.codePointAt(0)!;
  return (
    (c >= 0x4e00 && c <= 0x9fff) ||
    (c >= 0x3400 && c <= 0x4dbf) ||
    (c >= 0x20000 && c <= 0x2a6df) ||
    (c >= 0x2a700 && c <= 0x2b73f) ||
    (c >= 0x2b740 && c <= 0x2b81f) ||
    (c >= 0x2b820 && c <= 0x2ceaf) ||
    (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0x2f800 && c <= 0x2fa1f) ||
    (c >= 0x3040 && c <= 0x30ff) ||
    (c >= 0x31f0 && c <= 0x31ff) ||
    (c >= 0xff66 && c <= 0xff9f)
  );
}

/**
 * Whether most letters of `text` are Chinese characters or kana: such text is
 * written without spaces, so it is timed token by token.
 * @param text A transcript.
 * @returns `true` when more than half of its letters are Chinese or Japanese.
 */
export function isChineseOrJapaneseScript(text: string): boolean {
  'worklet';
  const letters = Array.from(text).filter((c) => /\p{L}/u.test(c));
  return 2 * letters.filter(isChineseOrJapaneseChar).length > letters.length;
}

/**
 * The removals of Cohere's alignment tokenizer normalizer, applied in
 * JavaScript: whitespace runs to one space, an Arabic decimal separator
 * between digits to `.`, then every control, punctuation and symbol character
 * dropped except a `.` between digits. The native tokenizer applies the same
 * rules since libs 0.11.6 (`&&` class intersections); doing it here as well
 * keeps the labels pinned to Cohere's reference by the fixtures.
 * @param text A word, NFKC-normalized and case-folded.
 * @returns The text the word timestamp head labels.
 */
export function ctcLabelText(text: string): string {
  'worklet';
  return (
    text
      // eslint-disable-next-line no-control-regex -- the normalizer's own separator range
      .replace(/[\s\x1C-\x1F]+/gu, ' ')
      .replace(/(?<=[\p{Nd}\p{No}])٫(?=[\p{Nd}\p{No}])/gu, '.')
      .replace(/(?!\.)[\p{C}\p{P}\p{S}]|\.(?![\p{Nd}\p{No}])|(?<![\p{Nd}\p{No}])\./gu, '')
      .trim()
  );
}

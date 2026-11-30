import { RnExecuTorchError } from '../../../core/error';

/** Number of possible input bytes in each transition row. */
const BYTE_COUNT = 256;
/** Sentinel for a byte that cannot continue the document. */
const REJECT = -1;

/** Deterministic byte transitions and document-end flags for a compiled field map. */
export type StateMachine = {
  readonly startState: number;
  /** Indexed by state, then by byte. A transition of -1 rejects the byte. */
  readonly transitions: readonly Int32Array[];
  /** Indexed by state. A value of 1 means the document can end there. */
  readonly accepting: Uint8Array;
};

/** Inclusive bounds of a single-byte transition. */
type ByteRange = readonly [min: number, max: number];
/** A transition that consumes one byte in the range. */
type Edge = { readonly range: ByteRange; readonly target: number };
/** Intermediate graph node with byte-consuming edges and zero-byte branches. */
type State = { readonly edges: Edge[]; readonly branches: number[] };

/** Each key is required. Nested maps describe objects; string arrays describe choices. */
export type FieldMap = {
  readonly [key: string]: 'string' | readonly string[] | FieldMap;
};

// Converts an ASCII character or inclusive pair of characters to a byte range.
function ascii(first: string, last = first): ByteRange {
  return [first.charCodeAt(0), last.charCodeAt(0)];
}

/** Whitespace permitted between JSON tokens. */
const WHITESPACE = [ascii(' '), ascii('\t'), ascii('\r'), ascii('\n')];
/** ASCII bytes allowed inside an unescaped JSON string, excluding quote and backslash. */
const STRING_ASCII = [ascii(' ', '!'), ascii('#', '['), ascii(']', '\x7f')];
/** Characters that can follow a backslash in a single-character JSON escape. */
const SIMPLE_ESCAPES = ['"', '/', '\\', 'b', 'f', 'n', 'r', 't'].map((char) => ascii(char));
/** Hexadecimal digits accepted in a JSON Unicode escape. */
const HEX = [ascii('0', '9'), ascii('A', 'F'), ascii('a', 'f')];
/** Number of hexadecimal digits following a JSON Unicode escape marker. */
const UNICODE_ESCAPE_DIGITS = 4;
/** Range shared by ordinary UTF-8 continuation bytes. */
const CONTINUATION: ByteRange = [0x80, 0xbf];
/** Valid multibyte UTF-8 sequences from RFC 3629, section 4. */
const UTF8_SEQUENCES: readonly (readonly ByteRange[])[] = [
  [[0xc2, 0xdf], CONTINUATION],
  [[0xe0, 0xe0], [0xa0, 0xbf], CONTINUATION],
  [[0xe1, 0xec], CONTINUATION, CONTINUATION],
  [[0xed, 0xed], [0x80, 0x9f], CONTINUATION],
  [[0xee, 0xef], CONTINUATION, CONTINUATION],
  [[0xf0, 0xf0], [0x90, 0xbf], CONTINUATION, CONTINUATION],
  [[0xf1, 0xf3], CONTINUATION, CONTINUATION, CONTINUATION],
  [[0xf4, 0xf4], [0x80, 0x8f], CONTINUATION, CONTINUATION],
];

/**
 * Compiles a field map into a state machine over UTF-8 JSON bytes.
 * Every object contains exactly its declared fields.
 * Properties are emitted in schema order.
 * @param input The schema to compile.
 * @returns The initial state, byte transitions, and accepting states.
 * @throws {RnExecuTorchError} With code `INVALID_ARGUMENT` for invalid or unsupported schemas.
 */
export function compileStateMachine(input: FieldMap): StateMachine {
  const states: State[] = [];
  const ancestors = new Set<Record<string, unknown>>();

  // Adds a state with optional branches that consume no bytes.
  function addState(branches: number[] = []): number {
    return states.push({ edges: [], branches }) - 1;
  }

  // Adds an edge to the target for each inclusive byte range.
  function connect(state: number, target: number, ...ranges: ByteRange[]): void {
    for (const range of ranges) states[state]!.edges.push({ range, target });
  }

  // Consumes one byte from any of the ranges, then continues at the target.
  function match(target: number, ...ranges: ByteRange[]): number {
    const state = addState();
    connect(state, target, ...ranges);
    return state;
  }

  // Consumes zero or more matching bytes before continuing at the target.
  function repeat(target: number, ...ranges: ByteRange[]): number {
    const state = addState([target]);
    connect(state, state, ...ranges);
    return state;
  }

  // Allows optional JSON whitespace before the target.
  function whitespace(target: number): number {
    return repeat(target, ...WHITESPACE);
  }

  // Matches the exact UTF-8 bytes of a string.
  function literal(text: string, target: number): number {
    const bytes = encodeURIComponent(text).match(/%[\dA-F]{2}|./g) ?? [];
    for (let index = bytes.length - 1; index >= 0; index--) {
      const part = bytes[index]!;
      const byte = part[0] === '%' ? Number.parseInt(part.slice(1), 16) : part.charCodeAt(0);
      target = match(target, [byte, byte]);
    }
    return target;
  }

  // Matches a JSON literal or punctuation after optional whitespace.
  function token(text: string, target: number): number {
    return whitespace(literal(text, target));
  }

  // Builds a fixed sequence of required fields between braces.
  function compileObject(fields: FieldMap, target: number): number {
    if (
      !fields ||
      typeof fields !== 'object' ||
      Array.isArray(fields) ||
      (Object.getPrototypeOf(fields) !== Object.prototype && Object.getPrototypeOf(fields) !== null)
    ) {
      invalidSchema('Expected a field map.');
    }
    if (ancestors.has(fields)) invalidSchema('Recursive field maps are unsupported.');
    ancestors.add(fields);
    const entries = Object.entries(fields);
    let next = token('}', target);
    for (let index = entries.length - 1; index >= 0; index--) {
      const [key, child] = entries[index]!;
      const value = compileValue(child, next);
      const field = token(JSON.stringify(key), token(':', value));
      next = index === 0 ? field : token(',', field);
    }
    ancestors.delete(fields);
    return token('{', next);
  }

  // Matches a quoted JSON string with escapes and valid UTF-8.
  function compileString(target: number): number {
    const character = addState();
    connect(character, target, ascii('"'));
    connect(character, character, ...STRING_ASCII);

    const escape = match(character, ...SIMPLE_ESCAPES);
    let hex = character;
    for (let index = 0; index < UNICODE_ESCAPE_DIGITS; index++) hex = match(hex, ...HEX);
    connect(escape, hex, ascii('u'));
    connect(character, escape, ascii('\\'));

    for (const sequence of UTF8_SEQUENCES) {
      let next = character;
      for (let index = sequence.length - 1; index > 0; index--) {
        next = match(next, sequence[index]!);
      }
      connect(character, next, sequence[0]!);
    }
    return token('"', character);
  }

  // Compiles a free string, an enumerated string, or a nested object.
  function compileValue(value: FieldMap[string], target: number): number {
    if (value === 'string') return compileString(target);
    if (Array.isArray(value)) {
      if (!value.length) invalidSchema('A string choice must contain at least one value.');
      const choices = Array.from(value, (choice: unknown) => {
        if (typeof choice !== 'string') invalidSchema('Expected a string in the choice list.');
        return literal(JSON.stringify(choice), target);
      });
      return whitespace(addState(choices));
    }
    return compileObject(value as FieldMap, target);
  }

  const end = addState();
  const start = compileObject(input, whitespace(end));
  return buildTransitionTable(states, start, end);
}

// Reports why the compiler rejected a schema.
function invalidSchema(message: string): never {
  throw RnExecuTorchError('INVALID_ARGUMENT', `compileStateMachine: ${message}`);
}

// Converts the graph into a table with one destination for each state and byte.
function buildTransitionTable(states: State[], start: number, end: number): StateMachine {
  const subsets: number[][] = [];
  const ids = new Map<string, number>();

  // Follows branches that consume no bytes and reuses IDs for identical state sets.
  function intern(targets: Set<number>): number {
    for (const target of targets) {
      for (const branch of states[target]!.branches) targets.add(branch);
    }
    const subset = [...targets]
      .filter((state) => state === end || states[state]!.edges.length > 0)
      .sort((a, b) => a - b);
    const key = subset.join(',');
    const existing = ids.get(key);
    if (existing !== undefined) return existing;

    const id = subsets.push(subset) - 1;
    ids.set(key, id);
    return id;
  }

  const startState = intern(new Set([start]));
  const transitions: Int32Array[] = [];
  const accepting: number[] = [];
  for (const subset of subsets) {
    const targets: Set<number>[] = [];
    for (const state of subset) {
      for (const {
        range: [min, max],
        target,
      } of states[state]!.edges) {
        for (let byte = min; byte <= max; byte++) (targets[byte] ??= new Set()).add(target);
      }
    }
    const row = new Int32Array(BYTE_COUNT).fill(REJECT);
    targets.forEach((destinations, byte) => {
      row[byte] = intern(destinations);
    });
    transitions.push(row);
    accepting.push(Number(subset.includes(end)));
  }
  return { startState, transitions, accepting: Uint8Array.from(accepting) };
}

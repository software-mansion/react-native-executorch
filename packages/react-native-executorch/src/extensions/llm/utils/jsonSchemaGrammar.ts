// Byte-class determinization adapted from the ExecuTorch Gallery widget automaton.
// Copyright (c) 2026 Software Mansion. Licensed under the MIT License.
import { RnExecuTorchError } from '../../../core/error';

export const BYTE_COUNT = 256;
export const START_STATE = 0;
export const INVALID_STATE = -1;

export type ByteGrammar = {
  readonly transitions: Int32Array;
  readonly classes: Uint8Array;
  readonly stride: number;
  readonly accepting: Uint8Array;
};

type Fragment = { readonly start: number; readonly end: number };
type Edge = { readonly min: number; readonly max: number; readonly target: number };
type State = { readonly edges: Edge[]; readonly epsilon: number[] };
type Schema = Record<string, unknown>;
type Graph = ReturnType<typeof createGraph>;

const SCHEMA_TYPES = ['object', 'array', 'string', 'integer', 'number', 'boolean', 'null'];
const COMMON_KEYWORDS = ['type', 'title', 'description', '$schema'];

export function compileJsonSchema(schema: unknown): ByteGrammar {
  const graph = createGraph();
  const value = compileValue(graph, schema, new Set());
  const root = graph.sequence(whitespace(graph), value);
  return buildByteGrammar(graph.states, root);
}

function invalidSchema(message: string): never {
  throw RnExecuTorchError('INVALID_ARGUMENT', `compileJsonSchemaConstraints: ${message}`);
}

function asSchema(value: unknown): Schema {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return invalidSchema('Expected a schema object.');
  }
  return value as Schema;
}

function checkKeywords(schema: Schema, keywords: string[] = []): void {
  for (const key of Object.keys(schema)) {
    if (!COMMON_KEYWORDS.includes(key) && !keywords.includes(key)) {
      invalidSchema(`Unsupported schema keyword "${key}".`);
    }
  }
}

function compileValue(graph: Graph, value: unknown, parents: Set<Schema>): Fragment {
  const schema = asSchema(value);
  if (parents.has(schema)) invalidSchema('Recursive schemas are unsupported.');

  const { type } = schema;
  if (type !== undefined && (typeof type !== 'string' || !SCHEMA_TYPES.includes(type))) {
    invalidSchema('Expected a supported single schema type.');
  }
  if (Object.hasOwn(schema, 'enum')) return compileEnum(graph, schema);

  parents.add(schema);
  try {
    switch (type) {
      case 'object':
        return compileObject(graph, schema, parents);
      case 'array':
        return compileArray(graph, schema, parents);
      case 'string':
        checkKeywords(schema);
        return compileString(graph);
      case 'integer':
      case 'number':
        checkKeywords(schema);
        return compileNumber(graph, type === 'integer');
      case 'boolean':
        checkKeywords(schema);
        return graph.choice(lexeme(graph, 'true'), lexeme(graph, 'false'));
      case 'null':
        checkKeywords(schema);
        return lexeme(graph, 'null');
      default:
        return invalidSchema('Each schema must declare a type or enum.');
    }
  } finally {
    parents.delete(schema);
  }
}

function compileObject(graph: Graph, schema: Schema, parents: Set<Schema>): Fragment {
  checkKeywords(schema, ['properties', 'required', 'additionalProperties']);
  const properties = asSchema(schema.properties === undefined ? {} : schema.properties);
  const required = schema.required === undefined ? [] : schema.required;
  if (
    !Array.isArray(required) ||
    required.some((key) => typeof key !== 'string' || !Object.hasOwn(properties, key))
  ) {
    invalidSchema('required must list declared property names.');
  }
  if (
    schema.additionalProperties !== undefined &&
    typeof schema.additionalProperties !== 'boolean'
  ) {
    invalidSchema('additionalProperties must be a boolean.');
  }

  const { addState, connect, sequence } = graph;
  const open = lexeme(graph, '{');
  const close = lexeme(graph, '}');
  let beforeFirstField = open.end;
  let afterField = addState();

  for (const [key, childSchema] of Object.entries(properties)) {
    const nextBeforeFirstField = addState();
    const nextAfterField = addState();

    // A field can start directly after the opening brace or after a comma.
    const field = sequence(
      lexeme(graph, JSON.stringify(key)),
      lexeme(graph, ':'),
      compileValue(graph, childSchema, parents)
    );
    const comma = lexeme(graph, ',');
    connect(beforeFirstField, field.start);
    connect(afterField, comma.start);
    connect(comma.end, field.start);
    connect(field.end, nextAfterField);

    // Skipping an optional field preserves whether a comma is needed.
    if (!required.includes(key)) {
      connect(beforeFirstField, nextBeforeFirstField);
      connect(afterField, nextAfterField);
    }
    beforeFirstField = nextBeforeFirstField;
    afterField = nextAfterField;
  }

  connect(beforeFirstField, close.start);
  connect(afterField, close.start);
  return { start: open.start, end: close.end };
}

function compileArray(graph: Graph, schema: Schema, parents: Set<Schema>): Fragment {
  checkKeywords(schema, ['items']);
  const open = lexeme(graph, '[');
  const item = compileValue(graph, schema.items, parents);
  const comma = lexeme(graph, ',');
  const close = lexeme(graph, ']');

  // The first item is optional. A comma always starts another item.
  const { connect } = graph;
  connect(open.end, close.start);
  connect(open.end, item.start);
  connect(item.end, close.start);
  connect(item.end, comma.start);
  connect(comma.end, item.start);
  return { start: open.start, end: close.end };
}

function compileEnum(graph: Graph, schema: Schema): Fragment {
  checkKeywords(schema, ['enum']);
  const { type, enum: values } = schema;
  if (!Array.isArray(values) || values.length === 0) {
    invalidSchema('enum must be a nonempty array.');
  }

  const choices: Fragment[] = [];
  for (const entry of values) {
    const entryType = entry === null ? 'null' : typeof entry;
    if (
      !['string', 'boolean', 'number', 'null'].includes(entryType) ||
      (typeof entry === 'number' && !Number.isFinite(entry))
    ) {
      invalidSchema('enum entries must be JSON primitives.');
    }
    if (
      type !== undefined &&
      type !== entryType &&
      !(type === 'integer' && Number.isInteger(entry))
    ) {
      invalidSchema('enum entries must match the declared type.');
    }
    choices.push(lexeme(graph, JSON.stringify(entry)));
  }
  return graph.choice(...choices);
}

function whitespace(graph: Graph): Fragment {
  const { repeat, choice, range } = graph;
  return repeat(choice(range(9, 10), range(13), range(32)));
}

function lexeme(graph: Graph, value: string): Fragment {
  return graph.sequence(graph.literal(value), whitespace(graph));
}

function compileString(graph: Graph): Fragment {
  const { literal, sequence, choice, repeat, range } = graph;
  const hex = () => choice(range(48, 57), range(65, 70), range(97, 102));
  const escape = sequence(
    literal('\\'),
    choice(
      ...['"', '\\', '/', 'b', 'f', 'n', 'r', 't'].map(literal),
      sequence(literal('u'), hex(), hex(), hex(), hex())
    )
  );
  const character = choice(
    range(0x20, 0x21),
    range(0x23, 0x5b),
    range(0x5d, 0x7f),
    escape,
    utf8Character(graph)
  );
  return sequence(literal('"'), repeat(character), lexeme(graph, '"'));
}

function utf8Character(graph: Graph): Fragment {
  const { sequence, choice, range } = graph;
  const continuation = () => range(0x80, 0xbf);
  // The leading byte limits the next byte to exclude overlong sequences,
  // surrogate code points, and values beyond U+10FFFF.
  return choice(
    sequence(range(0xc2, 0xdf), continuation()),
    sequence(range(0xe0), range(0xa0, 0xbf), continuation()),
    sequence(choice(range(0xe1, 0xec), range(0xee, 0xef)), continuation(), continuation()),
    sequence(range(0xed), range(0x80, 0x9f), continuation()),
    sequence(range(0xf0), range(0x90, 0xbf), continuation(), continuation()),
    sequence(range(0xf1, 0xf3), continuation(), continuation(), continuation()),
    sequence(range(0xf4), range(0x80, 0x8f), continuation(), continuation())
  );
}

function compileNumber(graph: Graph, integer: boolean): Fragment {
  const { literal, sequence, choice, optional, repeat, range } = graph;
  const digit = () => range(48, 57);
  const digits = () => sequence(digit(), repeat(digit()));
  const whole = sequence(
    optional(literal('-')),
    choice(literal('0'), sequence(range(49, 57), repeat(digit())))
  );
  if (integer) return sequence(whole, whitespace(graph));

  const fraction = sequence(literal('.'), digits());
  const exponent = sequence(
    choice(literal('e'), literal('E')),
    optional(choice(literal('+'), literal('-'))),
    digits()
  );
  return sequence(whole, optional(fraction), optional(exponent), whitespace(graph));
}

// Graph fragments describe a byte range, a literal, or a composition of rules.
function createGraph() {
  const states: State[] = [];
  const addState = () => states.push({ edges: [], epsilon: [] }) - 1;

  const connect = (from: number, to: number): void => {
    states[from]!.epsilon.push(to);
  };

  const range = (min: number, max = min): Fragment => {
    const start = addState();
    const end = addState();
    states[start]!.edges.push({ min, max, target: end });
    return { start, end };
  };

  const literal = (value: string): Fragment => {
    const start = addState();
    let end = start;
    const encoded = encodeURIComponent(value);
    for (let index = 0; index < encoded.length; index++) {
      const escaped = encoded[index] === '%';
      const byte = escaped
        ? Number.parseInt(encoded.slice(index + 1, index + 3), 16)
        : encoded.charCodeAt(index);
      if (escaped) index += 2;

      const next = addState();
      states[end]!.edges.push({ min: byte, max: byte, target: next });
      end = next;
    }
    return { start, end };
  };

  const sequence = (first: Fragment, ...rest: Fragment[]): Fragment => {
    let end = first.end;
    for (const part of rest) {
      connect(end, part.start);
      end = part.end;
    }
    return { start: first.start, end };
  };

  const choice = (...parts: Fragment[]): Fragment => {
    const start = addState();
    const end = addState();
    for (const part of parts) {
      connect(start, part.start);
      connect(part.end, end);
    }
    return { start, end };
  };

  const optional = (part: Fragment): Fragment => {
    connect(part.start, part.end);
    return part;
  };

  const repeat = (part: Fragment): Fragment => {
    const start = addState();
    const end = addState();
    connect(start, end);
    connect(start, part.start);
    connect(part.end, part.start);
    connect(part.end, end);
    return { start, end };
  };

  return { states, addState, connect, range, literal, sequence, choice, optional, repeat };
}

function buildByteGrammar(states: State[], root: Fragment): ByteGrammar {
  // Follow transitions that consume no byte, retaining only states that can
  // consume the next byte or accept the document.
  const closures = states.map((_, start) => {
    const reachable = new Set([start]);
    for (const index of reachable) {
      for (const target of states[index]!.epsilon) reachable.add(target);
    }
    return [...reachable].filter((index) => index === root.end || states[index]!.edges.length > 0);
  });

  // Bytes with identical membership in every edge range share a column.
  const boundaries = new Set([0, BYTE_COUNT]);
  for (const { edges } of states) {
    for (const { min, max } of edges) {
      boundaries.add(min);
      boundaries.add(max + 1);
    }
  }
  const points = [...boundaries].sort((a, b) => a - b);
  const stride = points.length - 1;
  const classes = new Uint8Array(BYTE_COUNT);
  for (let column = 0; column < stride; column++) {
    classes.fill(column, points[column], points[column + 1]);
  }

  const initial = closures[root.start]!.sort((a, b) => a - b);
  const subsets = [initial];
  const lookup = new Map([[initial.join(','), START_STATE]]);
  const rows: Int32Array[] = [];
  const accepting: number[] = [];

  for (const subset of subsets) {
    const outgoing: Set<number>[] = [];
    for (const index of subset) {
      for (const { min, max, target } of states[index]!.edges) {
        for (let column = classes[min]!; column <= classes[max]!; column++) {
          const targets = (outgoing[column] ??= new Set());
          for (const member of closures[target]!) targets.add(member);
        }
      }
    }

    const row = new Int32Array(stride).fill(INVALID_STATE);
    for (let column = 0; column < stride; column++) {
      const members = outgoing[column];
      if (!members) continue;
      const targets = [...members].sort((a, b) => a - b);
      const key = targets.join(',');
      let next = lookup.get(key);
      if (next === undefined) {
        next = subsets.push(targets) - 1;
        lookup.set(key, next);
      }
      row[column] = next;
    }
    rows.push(row);
    accepting.push(Number(subset.includes(root.end)));
  }

  const transitions = new Int32Array(rows.length * stride);
  rows.forEach((row, index) => transitions.set(row, index * stride));
  return { transitions, classes, stride, accepting: Uint8Array.from(accepting) };
}

export function advanceByte(grammar: ByteGrammar, state: number, byte: number): number {
  'worklet';
  return grammar.transitions[state * grammar.stride + grammar.classes[byte]!]!;
}

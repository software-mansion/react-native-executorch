import { RnExecuTorchError } from '../../../core/error';

type Fragment = readonly [start: number, end: number];
type Edge = { min: number; max: number; target: number };
type State = { edges: Edge[]; epsilon: number[] };

export type ByteGrammar = {
  transitions: Int32Array;
  accepting: Uint8Array;
};

function invalid(message: string): never {
  throw RnExecuTorchError('INVALID_ARGUMENT', `compileJsonSchemaConstraints: ${message}`);
}

function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return invalid('Expected a schema object.');
  }
  return value as Record<string, unknown>;
}

function checkKeywords(schema: Record<string, unknown>, keywords: string[]): void {
  const supported = ['type', 'title', 'description', '$schema', ...keywords];
  for (const key of Object.keys(schema)) {
    if (!supported.includes(key)) invalid(`Unsupported schema keyword "${key}".`);
  }
}

const schemaTypes = ['object', 'array', 'string', 'integer', 'number', 'boolean', 'null'];

export function compileJsonSchema(schema: unknown): ByteGrammar {
  const states: State[] = [];
  const state = () => states.push({ edges: [], epsilon: [] }) - 1;
  const link = (from: number, to: number) => states[from]!.epsilon.push(to);

  const range = (min: number, max = min): Fragment => {
    const start = state();
    const end = state();
    states[start]!.edges.push({ min, max, target: end });
    return [start, end];
  };
  const sequence = (first: Fragment, ...rest: Fragment[]): Fragment => {
    let end = first[1];
    for (const part of rest) {
      link(end, part[0]);
      end = part[1];
    }
    return [first[0], end];
  };
  const choice = (...parts: Fragment[]): Fragment => {
    const start = state();
    const end = state();
    for (const [from, to] of parts) {
      link(start, from);
      link(to, end);
    }
    return [start, end];
  };
  const optional = (part: Fragment): Fragment => {
    link(part[0], part[1]);
    return part;
  };
  const repeat = ([start, end]: Fragment): Fragment => {
    const entry = state();
    const exit = state();
    link(entry, start);
    link(entry, exit);
    link(end, start);
    link(end, exit);
    return [entry, exit];
  };
  const literal = (value: string): Fragment => {
    const start = state();
    let end = start;
    const encoded = encodeURIComponent(value);
    for (let index = 0; index < encoded.length; index++) {
      const escaped = encoded[index] === '%';
      const byte = escaped
        ? Number.parseInt(encoded.slice(index + 1, index + 3), 16)
        : encoded.charCodeAt(index);
      if (escaped) index += 2;
      const next = state();
      states[end]!.edges.push({ min: byte, max: byte, target: next });
      end = next;
    }
    return [start, end];
  };
  const whitespace = () => repeat(choice(range(9, 10), range(13), range(32)));
  const punctuation = (value: string) => sequence(literal(value), whitespace());
  const digits = () => range(48, 57);
  const hex = () => choice(digits(), range(65, 70), range(97, 102));
  const continuation = () => range(0x80, 0xbf);

  const string = () => {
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
      sequence(range(0xc2, 0xdf), continuation()),
      sequence(range(0xe0), range(0xa0, 0xbf), continuation()),
      sequence(choice(range(0xe1, 0xec), range(0xee, 0xef)), continuation(), continuation()),
      sequence(range(0xed), range(0x80, 0x9f), continuation()),
      sequence(range(0xf0), range(0x90, 0xbf), continuation(), continuation()),
      sequence(range(0xf1, 0xf3), continuation(), continuation(), continuation()),
      sequence(range(0xf4), range(0x80, 0x8f), continuation(), continuation())
    );
    return sequence(literal('"'), repeat(character), punctuation('"'));
  };

  const number = (integer: boolean): Fragment => {
    const whole = sequence(
      optional(literal('-')),
      choice(literal('0'), sequence(range(49, 57), repeat(digits())))
    );
    if (integer) return sequence(whole, whitespace());
    return sequence(
      whole,
      optional(sequence(literal('.'), digits(), repeat(digits()))),
      optional(
        sequence(
          choice(literal('e'), literal('E')),
          optional(choice(literal('+'), literal('-'))),
          digits(),
          repeat(digits())
        )
      ),
      whitespace()
    );
  };

  const active = new Set<object>();
  const build = (value: unknown): Fragment => {
    const node = object(value);
    if (active.has(node)) invalid('Recursive schemas are unsupported.');
    active.add(node);
    try {
      return buildNode(node);
    } finally {
      active.delete(node);
    }
  };

  const buildObject = (node: Record<string, unknown>): Fragment => {
    checkKeywords(node, ['properties', 'required', 'additionalProperties']);
    const properties = object(node.properties === undefined ? {} : node.properties);
    const required = node.required === undefined ? [] : node.required;
    if (
      !Array.isArray(required) ||
      required.some((key) => typeof key !== 'string' || !Object.hasOwn(properties, key))
    ) {
      invalid('required must list declared property names.');
    }
    if (node.additionalProperties !== undefined && typeof node.additionalProperties !== 'boolean') {
      invalid('additionalProperties must be a boolean.');
    }

    const [start, open] = punctuation('{');
    let empty = open;
    let nonempty = state();
    for (const [key, child] of Object.entries(properties)) {
      const nextEmpty = state();
      const nextNonempty = state();
      if (!required.includes(key)) {
        link(empty, nextEmpty);
        link(nonempty, nextNonempty);
      }

      const property = sequence(punctuation(JSON.stringify(key)), punctuation(':'), build(child));
      const comma = punctuation(',');
      link(empty, property[0]);
      link(nonempty, comma[0]);
      link(comma[1], property[0]);
      link(property[1], nextNonempty);
      empty = nextEmpty;
      nonempty = nextNonempty;
    }

    const [close, end] = punctuation('}');
    link(empty, close);
    link(nonempty, close);
    return [start, end];
  };

  const buildNode = (node: Record<string, unknown>): Fragment => {
    const type = node.type;
    if (type !== undefined && (typeof type !== 'string' || !schemaTypes.includes(type))) {
      invalid('Expected a supported single schema type.');
    }
    if (Object.hasOwn(node, 'enum')) {
      checkKeywords(node, ['enum']);
      if (!Array.isArray(node.enum) || node.enum.length === 0)
        invalid('enum must be a nonempty array.');
      const parts = node.enum.map((entry) => {
        const entryType = entry === null ? 'null' : typeof entry;
        if (
          !['string', 'boolean', 'number', 'null'].includes(entryType) ||
          (typeof entry === 'number' && !Number.isFinite(entry))
        ) {
          return invalid('enum entries must be JSON primitives.');
        }
        if (
          type !== undefined &&
          type !== entryType &&
          !(type === 'integer' && Number.isInteger(entry))
        ) {
          return invalid('enum entries must match the declared type.');
        }
        return punctuation(JSON.stringify(entry));
      });
      return choice(...parts);
    }

    switch (type) {
      case 'object':
        return buildObject(node);
      case 'array': {
        checkKeywords(node, ['items']);
        const [start, open] = punctuation('[');
        const [itemStart, itemEnd] = build(node.items);
        const [commaStart, commaEnd] = punctuation(',');
        const [close, end] = punctuation(']');
        link(open, close);
        link(open, itemStart);
        link(itemEnd, close);
        link(itemEnd, commaStart);
        link(commaEnd, itemStart);
        return [start, end];
      }
      case 'string':
        checkKeywords(node, []);
        return string();
      case 'integer':
      case 'number':
        checkKeywords(node, []);
        return number(type === 'integer');
      case 'boolean':
        checkKeywords(node, []);
        return choice(punctuation('true'), punctuation('false'));
      case 'null':
        checkKeywords(node, []);
        return punctuation('null');
      default:
        return invalid('Each schema must declare a type or enum.');
    }
  };

  const [start, end] = sequence(whitespace(), build(schema));
  return buildByteGrammar(states, start, end);
}

function buildByteGrammar(states: State[], start: number, end: number): ByteGrammar {
  const closure = (initial: number): number[] => {
    const seen = new Set([initial]);
    for (const index of seen) {
      for (const target of states[index]!.epsilon) seen.add(target);
    }
    // Epsilon-only states have no effect on the next byte or acceptance.
    return [...seen].filter((index) => index === end || states[index]!.edges.length > 0);
  };
  const closures = states.map((_, index) => closure(index));
  const sets: number[][] = [];
  const indices = new Map<string, number>();
  const intern = (members: Iterable<number>) => {
    const set = [...members].sort((a, b) => a - b);
    const key = set.join(',');
    const previous = indices.get(key);
    if (previous !== undefined) return previous;
    const index = sets.push(set) - 1;
    indices.set(key, index);
    return index;
  };

  const transitions: number[] = [];
  const accepting: number[] = [];
  intern(closures[start]!);
  for (const set of sets) {
    accepting.push(Number(set.includes(end)));
    const edges = set.flatMap((index) => states[index]!.edges);
    for (let byte = 0; byte < 256; byte++) {
      const next = new Set<number>();
      for (const { min, max, target } of edges) {
        if (byte >= min && byte <= max) {
          for (const index of closures[target]!) next.add(index);
        }
      }
      transitions.push(next.size === 0 ? -1 : intern(next));
    }
  }
  return { transitions: Int32Array.from(transitions), accepting: Uint8Array.from(accepting) };
}

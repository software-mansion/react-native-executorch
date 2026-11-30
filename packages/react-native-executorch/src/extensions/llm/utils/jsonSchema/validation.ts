import { compile, Dialect } from '@corvus-dotnet/json-schema';

import { RnExecuTorchError } from '../../../../core/error';
import type { JsonSchema } from './types';

const DIALECTS: Readonly<Record<string, Dialect>> = {
  'http://json-schema.org/draft-07/schema': Dialect.Draft7,
  'https://json-schema.org/draft/2019-09/schema': Dialect.Draft201909,
};

const DEFAULT_DIALECT = 'https://json-schema.org/draft/2020-12/schema';

// Compile on the caller's runtime. Only the generated validator crosses into generation.
export function compileValidation(
  schema: JsonSchema,
  references?: Readonly<Record<string, JsonSchema>>
): string {
  const dialect =
    typeof schema === 'object' ? (schema.$schema ?? DEFAULT_DIALECT) : DEFAULT_DIALECT;
  const options = {
    // Unversioned externally supplied schemas use the same default as the root.
    defaultDialect:
      typeof dialect === 'string'
        ? (DIALECTS[dialect.replace(/#$/, '')] ?? Dialect.Draft202012)
        : Dialect.Draft202012,
    assertFormat: false,
    assertContent: false,
    resolveDocument: (uri: string) =>
      references && Object.hasOwn(references, uri) ? references[uri] : undefined,
  };
  if (typeof dialect !== 'string' || !compile({ $ref: dialect }, options)(schema)) {
    throw RnExecuTorchError('INVALID_ARGUMENT', 'Invalid JSON Schema for the selected dialect.');
  }
  return compile(schema, options).source;
}

// Instantiate Corvus's generated function with its synchronous JSON operations on this worklet.
export function loadValidation(source: string): (value: unknown) => boolean {
  'worklet';
  function equal(left: unknown, right: unknown): boolean {
    if (left === right) return true;
    if (
      !left ||
      !right ||
      typeof left !== 'object' ||
      typeof right !== 'object' ||
      Array.isArray(left) !== Array.isArray(right)
    )
      return false;
    const keys = Object.keys(left);
    return (
      keys.length === Object.keys(right).length &&
      keys.every(
        (key) =>
          Object.hasOwn(right, key) &&
          equal((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key])
      )
    );
  }

  function decimal(value: number) {
    const [mantissa, exponent] = String(value).toLowerCase().split('e');
    const fractionLength = mantissa!.split('.')[1]?.length ?? 0;
    return {
      digits: BigInt(mantissa!.replace('.', '')),
      power: Number(exponent ?? 0) - fractionLength,
    };
  }

  const runtime = {
    equal,
    includes: (values: unknown[], target: unknown) => values.some((value) => equal(value, target)),
    unique: (values: unknown[]) =>
      values.every((value, index) => values.findIndex((other) => equal(value, other)) === index),
    codePoints: (value: string) => Array.from(value).length,
    nameMap: (names: string[]) => new Map(names.map((name, index) => [name, index])),
    multipleOf(value: number, divisor: number) {
      if (!Number.isFinite(value)) return false;
      const left = decimal(value);
      const right = decimal(divisor);
      const shift = left.power - right.power;
      return (
        (left.digits * 10n ** BigInt(Math.max(0, shift))) %
          (right.digits * 10n ** BigInt(Math.max(0, -shift))) ===
        0n
      );
    },
    depthExceeded() {
      throw RnExecuTorchError(
        'EXECUTION_FAILED',
        'JSON Schema recursion exceeded the validation depth limit.'
      );
    },
  };
  // eslint-disable-next-line no-new-func
  return Function('R', '"use strict";\n' + source + '\nreturn validate;')(runtime);
}

/**
 * Matches JSON one byte at a time against the supported schema keywords. The matcher
 * tracks open containers, object keys, and array lengths to decide which bytes can follow.
 */

/*! @license
 * json.ts incorporates the JSON constraint engine from Hugging Face Transformers.js,
 * revision 9f35cd630ec6ffd407aaa3db2841467bee93727d, under the Apache License 2.0.
 * https://github.com/huggingface/transformers.js/blob/9f35cd630ec6ffd407aaa3db2841467bee93727d/packages/transformers-structured-output/src/engine/json.ts
 *
 * Local adaptations isolate generation state on a worklet, decode UTF-8 on Hermes,
 * track container sizes and keys incrementally, and reject unsupported schema keywords.
 *
 * Apache License
 *                            Version 2.0, January 2004
 *                         http://www.apache.org/licenses/
 *
 *    TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION
 *
 *    1. Definitions.
 *
 *       "License" shall mean the terms and conditions for use, reproduction,
 *       and distribution as defined by Sections 1 through 9 of this document.
 *
 *       "Licensor" shall mean the copyright owner or entity authorized by
 *       the copyright owner that is granting the License.
 *
 *       "Legal Entity" shall mean the union of the acting entity and all
 *       other entities that control, are controlled by, or are under common
 *       control with that entity. For the purposes of this definition,
 *       "control" means (i) the power, direct or indirect, to cause the
 *       direction or management of such entity, whether by contract or
 *       otherwise, or (ii) ownership of fifty percent (50%) or more of the
 *       outstanding shares, or (iii) beneficial ownership of such entity.
 *
 *       "You" (or "Your") shall mean an individual or Legal Entity
 *       exercising permissions granted by this License.
 *
 *       "Source" form shall mean the preferred form for making modifications,
 *       including but not limited to software source code, documentation
 *       source, and configuration files.
 *
 *       "Object" form shall mean any form resulting from mechanical
 *       transformation or translation of a Source form, including but
 *       not limited to compiled object code, generated documentation,
 *       and conversions to other media types.
 *
 *       "Work" shall mean the work of authorship, whether in Source or
 *       Object form, made available under the License, as indicated by a
 *       copyright notice that is included in or attached to the work
 *       (an example is provided in the Appendix below).
 *
 *       "Derivative Works" shall mean any work, whether in Source or Object
 *       form, that is based on (or derived from) the Work and for which the
 *       editorial revisions, annotations, elaborations, or other modifications
 *       represent, as a whole, an original work of authorship. For the purposes
 *       of this License, Derivative Works shall not include works that remain
 *       separable from, or merely link (or bind by name) to the interfaces of,
 *       the Work and Derivative Works thereof.
 *
 *       "Contribution" shall mean any work of authorship, including
 *       the original version of the Work and any modifications or additions
 *       to that Work or Derivative Works thereof, that is intentionally
 *       submitted to Licensor for inclusion in the Work by the copyright owner
 *       or by an individual or Legal Entity authorized to submit on behalf of
 *       the copyright owner. For the purposes of this definition, "submitted"
 *       means any form of electronic, verbal, or written communication sent
 *       to the Licensor or its representatives, including but not limited to
 *       communication on electronic mailing lists, source code control systems,
 *       and issue tracking systems that are managed by, or on behalf of, the
 *       Licensor for the purpose of discussing and improving the Work, but
 *       excluding communication that is conspicuously marked or otherwise
 *       designated in writing by the copyright owner as "Not a Contribution."
 *
 *       "Contributor" shall mean Licensor and any individual or Legal Entity
 *       on behalf of whom a Contribution has been received by Licensor and
 *       subsequently incorporated within the Work.
 *
 *    2. Grant of Copyright License. Subject to the terms and conditions of
 *       this License, each Contributor hereby grants to You a perpetual,
 *       worldwide, non-exclusive, no-charge, royalty-free, irrevocable
 *       copyright license to reproduce, prepare Derivative Works of,
 *       publicly display, publicly perform, sublicense, and distribute the
 *       Work and such Derivative Works in Source or Object form.
 *
 *    3. Grant of Patent License. Subject to the terms and conditions of
 *       this License, each Contributor hereby grants to You a perpetual,
 *       worldwide, non-exclusive, no-charge, royalty-free, irrevocable
 *       (except as stated in this section) patent license to make, have made,
 *       use, offer to sell, sell, import, and otherwise transfer the Work,
 *       where such license applies only to those patent claims licensable
 *       by such Contributor that are necessarily infringed by their
 *       Contribution(s) alone or by combination of their Contribution(s)
 *       with the Work to which such Contribution(s) was submitted. If You
 *       institute patent litigation against any entity (including a
 *       cross-claim or counterclaim in a lawsuit) alleging that the Work
 *       or a Contribution incorporated within the Work constitutes direct
 *       or contributory patent infringement, then any patent licenses
 *       granted to You under this License for that Work shall terminate
 *       as of the date such litigation is filed.
 *
 *    4. Redistribution. You may reproduce and distribute copies of the
 *       Work or Derivative Works thereof in any medium, with or without
 *       modifications, and in Source or Object form, provided that You
 *       meet the following conditions:
 *
 *       (a) You must give any other recipients of the Work or
 *           Derivative Works a copy of this License; and
 *
 *       (b) You must cause any modified files to carry prominent notices
 *           stating that You changed the files; and
 *
 *       (c) You must retain, in the Source form of any Derivative Works
 *           that You distribute, all copyright, patent, trademark, and
 *           attribution notices from the Source form of the Work,
 *           excluding those notices that do not pertain to any part of
 *           the Derivative Works; and
 *
 *       (d) If the Work includes a "NOTICE" text file as part of its
 *           distribution, then any Derivative Works that You distribute must
 *           include a readable copy of the attribution notices contained
 *           within such NOTICE file, excluding those notices that do not
 *           pertain to any part of the Derivative Works, in at least one
 *           of the following places: within a NOTICE text file distributed
 *           as part of the Derivative Works; within the Source form or
 *           documentation, if provided along with the Derivative Works; or,
 *           within a display generated by the Derivative Works, if and
 *           wherever such third-party notices normally appear. The contents
 *           of the NOTICE file are for informational purposes only and
 *           do not modify the License. You may add Your own attribution
 *           notices within Derivative Works that You distribute, alongside
 *           or as an addendum to the NOTICE text from the Work, provided
 *           that such additional attribution notices cannot be construed
 *           as modifying the License.
 *
 *       You may add Your own copyright statement to Your modifications and
 *       may provide additional or different license terms and conditions
 *       for use, reproduction, or distribution of Your modifications, or
 *       for any such Derivative Works as a whole, provided Your use,
 *       reproduction, and distribution of the Work otherwise complies with
 *       the conditions stated in this License.
 *
 *    5. Submission of Contributions. Unless You explicitly state otherwise,
 *       any Contribution intentionally submitted for inclusion in the Work
 *       by You to the Licensor shall be under the terms and conditions of
 *       this License, without any additional terms or conditions.
 *       Notwithstanding the above, nothing herein shall supersede or modify
 *       the terms of any separate license agreement you may have executed
 *       with Licensor regarding such Contributions.
 *
 *    6. Trademarks. This License does not grant permission to use the trade
 *       names, trademarks, service marks, or product names of the Licensor,
 *       except as required for reasonable and customary use in describing the
 *       origin of the Work and reproducing the content of the NOTICE file.
 *
 *    7. Disclaimer of Warranty. Unless required by applicable law or
 *       agreed to in writing, Licensor provides the Work (and each
 *       Contributor provides its Contributions) on an "AS IS" BASIS,
 *       WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
 *       implied, including, without limitation, any warranties or conditions
 *       of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
 *       PARTICULAR PURPOSE. You are solely responsible for determining the
 *       appropriateness of using or redistributing the Work and assume any
 *       risks associated with Your exercise of permissions under this License.
 *
 *    8. Limitation of Liability. In no event and under no legal theory,
 *       whether in tort (including negligence), contract, or otherwise,
 *       unless required by applicable law (such as deliberate and grossly
 *       negligent acts) or agreed to in writing, shall any Contributor be
 *       liable to You for damages, including any direct, indirect, special,
 *       incidental, or consequential damages of any character arising as a
 *       result of this License or out of the use or inability to use the
 *       Work (including but not limited to damages for loss of goodwill,
 *       work stoppage, computer failure or malfunction, or any and all
 *       other commercial damages or losses), even if such Contributor
 *       has been advised of the possibility of such damages.
 *
 *    9. Accepting Warranty or Additional Liability. While redistributing
 *       the Work or Derivative Works thereof, You may choose to offer,
 *       and charge a fee for, acceptance of support, warranty, indemnity,
 *       or other liability obligations and/or rights consistent with this
 *       License. However, in accepting such obligations, You may act only
 *       on Your own behalf and on Your sole responsibility, not on behalf
 *       of any other Contributor, and only if You agree to indemnify,
 *       defend, and hold each Contributor harmless for any liability
 *       incurred by, or claims asserted against, such Contributor by reason
 *       of your accepting any such warranty or additional liability.
 *
 *    END OF TERMS AND CONDITIONS
 *
 *    APPENDIX: How to apply the Apache License to your work.
 *
 *       To apply the Apache License to your work, attach the following
 *       boilerplate notice, with the fields enclosed by brackets "[]"
 *       replaced with your own identifying information. (Don't include
 *       the brackets!)  The text should be enclosed in the appropriate
 *       comment syntax for the file format. We also recommend that a
 *       file or class name and description of purpose be included on the
 *       same "printed page" as the copyright notice for easier
 *       identification within third-party archives.
 *
 *    Copyright [yyyy] [name of copyright owner]
 *
 *    Licensed under the Apache License, Version 2.0 (the "License");
 *    you may not use this file except in compliance with the License.
 *    You may obtain a copy of the License at
 *
 *        http://www.apache.org/licenses/LICENSE-2.0
 *
 *    Unless required by applicable law or agreed to in writing, software
 *    distributed under the License is distributed on an "AS IS" BASIS,
 *    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *    See the License for the specific language governing permissions and
 *    limitations under the License.
 */

import type { JsonSchema } from './constraints';

type Schema = boolean | Record<string, unknown>;
type Kind = 'null' | 'boolean' | 'number' | 'integer' | 'string' | 'array' | 'object';
type Scalar =
  | { kind: 'null'; value: null }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'number'; value: number; raw: string }
  | { kind: 'string'; value: string };
type Mode =
  | 'value'
  | 'array-value'
  | 'object-key'
  | 'colon'
  | 'after-value'
  | 'string'
  | 'key-string'
  | 'escape'
  | 'key-escape'
  | 'unicode'
  | 'key-unicode'
  | 'number'
  | 'literal'
  | 'done'
  | 'dead';

type ObjectFrame = {
  kind: 'object';
  schema: Schema;
  seen: ReadonlySet<string>;
  key?: string;
  childSchema?: Schema;
};

type ArrayFrame = {
  kind: 'array';
  schema: Schema;
  length: number;
};

type Frame = ObjectFrame | ArrayFrame;

type JsonState = {
  beforeWhitespace?: JsonState;
  mode: Mode;
  schema: Schema;
  stack: readonly Frame[];
  bytes?: readonly number[];
  // Code points started in the current string and UTF-8 continuation bytes
  // still expected (-1 once the byte sequence can no longer decode). Both are
  // pure functions of `bytes`, maintained incrementally so that length checks
  // do not have to re-decode the prefix on every byte.
  stringLength?: number;
  stringPending?: number;
  text?: string;
  literal?: string;
  literalValue?: null | boolean;
  index?: number;
  highSurrogate?: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  'worklet';
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isSchema(value: unknown): value is Schema {
  'worklet';
  return typeof value === 'boolean' || isRecord(value);
}

function resolveReference(input: JsonSchema, reference: string): Schema {
  'worklet';
  if (!reference.startsWith('#')) {
    throw new TypeError(
      `External JSON Schema reference ${JSON.stringify(reference)} is unsupported.`
    );
  }
  const pointer = decodeURIComponent(reference.slice(1));
  if (!pointer) return input;
  if (!pointer.startsWith('/')) {
    throw new TypeError(
      `JSON Schema reference ${JSON.stringify(reference)} must contain a JSON Pointer.`
    );
  }
  let current: unknown = input;
  for (const encoded of pointer.slice(1).split('/')) {
    const key = encoded.replace(/~1/g, '/').replace(/~0/g, '~');
    if ((!isRecord(current) && !Array.isArray(current)) || !Object.hasOwn(current, key)) {
      throw new TypeError(`JSON Schema reference ${JSON.stringify(reference)} does not resolve.`);
    }
    current = Array.isArray(current) ? current[Number(key)] : current[key];
  }
  if (!isSchema(current)) {
    throw new TypeError(
      `JSON Schema reference ${JSON.stringify(reference)} does not resolve to a schema.`
    );
  }
  return current;
}

// Build the incremental matcher on the runtime that owns this generation.
export function createJsonMatcher(input: JsonSchema) {
  'worklet';
  const DEAD: JsonState = { mode: 'dead', schema: false, stack: [] };

  const encoder = {
    encode(value: string) {
      const parts = encodeURIComponent(value).match(/%[0-9A-F]{2}|./g) ?? [];
      return Uint8Array.from(parts, (part) =>
        part.length === 1 ? part.charCodeAt(0) : parseInt(part.slice(1), 16)
      );
    },
  };
  const decoder = {
    decode(bytes: Uint8Array) {
      return decodeURIComponent(
        Array.from(bytes, (byte) => '%' + byte.toString(16).padStart(2, '0')).join('')
      );
    },
  };

  const propertyKeyBytes = new WeakMap<
    object,
    ReadonlyArray<{ key: string; bytes: Uint8Array }> | null
  >();
  const finiteStringCache = new WeakMap<
    object,
    ReadonlyArray<{ value: string; bytes: Uint8Array }> | null
  >();

  const SIMPLE_ESCAPES: Record<number, string> = {
    0x22: '"',
    0x2f: '/',
    0x5c: '\\',
    0x62: '\b',
    0x66: '\f',
    0x6e: '\n',
    0x72: '\r',
    0x74: '\t',
  };

  function stringCapacity(state: JsonState): number | undefined {
    if (
      state.mode !== 'string' ||
      state.highSurrogate !== undefined ||
      finiteStringValues(state.schema) !== null
    ) {
      return undefined;
    }
    if ((state.stringPending ?? 0) !== 0) return undefined;

    const maximum = directStringMaxLength(state.schema);
    if (maximum === undefined) return Infinity;
    return maximum - (state.stringLength ?? 0);
  }

  function transition(state: JsonState, byte: number): JsonState {
    if (state === DEAD) return DEAD;
    // A structural gap can consume one whitespace byte before it must advance.
    if (isWhitespace(byte) && allowsWhitespace(state.mode)) {
      if (!state.stack.length || state.beforeWhitespace) return DEAD;
      return { ...state, beforeWhitespace: state };
    }
    state = state.beforeWhitespace ?? state;

    switch (state.mode) {
      case 'value':
      case 'array-value':
        if (state.mode === 'array-value' && byte === 0x5d) {
          return (state.stack.at(-1) as ArrayFrame).length === 0 ? closeArray(state) : DEAD;
        }
        if (state.mode === 'array-value' && exceedsMaxItems(state.stack.at(-1) as ArrayFrame)) {
          return DEAD;
        }
        return startValue(state, byte);
      case 'object-key':
        if (byte === 0x7d) return topObject(state).seen.size === 0 ? closeObject(state) : DEAD;
        return byte === 0x22 && objectCanAddProperty(topObject(state))
          ? { ...state, mode: 'key-string', bytes: [], stringLength: 0, stringPending: 0 }
          : DEAD;
      case 'colon':
        return byte === 0x3a
          ? { ...state, mode: 'value', schema: topObject(state).childSchema! }
          : DEAD;
      case 'after-value':
        return afterValue(state, byte);
      case 'string':
      case 'key-string':
        return stringByte(state, byte);
      case 'escape':
      case 'key-escape':
        return escapeByte(state, byte);
      case 'unicode':
      case 'key-unicode':
        return unicodeByte(state, byte);
      case 'number':
        return numberByte(state, byte);
      case 'literal':
        return literalByte(state, byte);
      case 'done':
      case 'dead':
        return DEAD;
    }
  }

  function startValue(state: JsonState, byte: number): JsonState {
    const kind = byteKind(byte);
    if (kind === undefined) return DEAD;
    const schema = selectSchema(state.schema, kind);
    if (schema === null) return DEAD;

    if (byte === 0x22) {
      return { ...state, mode: 'string', schema, bytes: [], stringLength: 0, stringPending: 0 };
    }
    if (byte === 0x7b) {
      return {
        mode: 'object-key',
        schema,
        stack: [...state.stack, { kind: 'object', schema, seen: new Set<string>() }],
      };
    }
    if (byte === 0x5b) {
      return {
        mode: 'array-value',
        schema: itemSchema(schema, 0),
        stack: [
          ...state.stack,
          {
            kind: 'array',
            schema,
            length: 0,
          },
        ],
      };
    }
    if (byte === 0x74) {
      return { ...state, mode: 'literal', schema, literal: 'true', literalValue: true, index: 1 };
    }
    if (byte === 0x66) {
      return { ...state, mode: 'literal', schema, literal: 'false', literalValue: false, index: 1 };
    }
    if (byte === 0x6e) {
      return { ...state, mode: 'literal', schema, literal: 'null', literalValue: null, index: 1 };
    }
    const text = String.fromCharCode(byte);
    if (!integerPrefixViable(schema, text)) return DEAD;
    return { ...state, mode: 'number', schema, text };
  }

  function isAccepting(state: JsonState): boolean {
    if (state.mode === 'done') return true;
    return (
      state.mode === 'number' &&
      state.stack.length === 0 &&
      numberComplete(state.text!) &&
      allowsScalar(state.schema, { kind: 'number', value: Number(state.text), raw: state.text! })
    );
  }

  function stringByte(state: JsonState, byte: number): JsonState {
    const isKey = state.mode === 'key-string';
    if (state.highSurrogate !== undefined && byte !== 0x5c) return DEAD;
    if (byte === 0x22) {
      const value = decodeString(state.bytes ?? []);
      if (value === null) return DEAD;
      if (isKey) return completeKey(state, value);
      return completeValue(state, { kind: 'string', value });
    }
    if (byte === 0x5c) {
      if (state.stringPending) return DEAD;
      if (isKey ? !keyEscapeAllowed(state) : !stringEscapeAllowed(state)) return DEAD;
      return { ...state, mode: isKey ? 'key-escape' : 'escape' };
    }
    if (byte < 0x20) return DEAD;

    let length = state.stringLength ?? 0;
    let pending = state.stringPending ?? 0;

    // eslint-disable-next-line no-bitwise -- Identify UTF-8 continuation bytes by their leading bits.
    if ((byte & 0xc0) === 0x80) {
      const previous = state.bytes?.at(-1);
      if (
        (previous === 0xe0 && byte < 0xa0) ||
        (previous === 0xed && byte >= 0xa0) ||
        (previous === 0xf0 && byte < 0x90) ||
        (previous === 0xf4 && byte >= 0x90)
      ) {
        return DEAD;
      }
      pending = pending > 0 ? pending - 1 : -1;
    } else {
      pending = pending === 0 ? utf8Continuations(byte) : -1;
      length++;
    }

    const bytes = [...(state.bytes ?? []), byte];
    if (pending < 0) return DEAD;
    if (isKey && !keyPrefixAllowed(state, bytes)) return DEAD;
    if (!isKey && !stringContentAllowed(state.schema, bytes, length)) return DEAD;

    return { ...state, bytes, stringLength: length, stringPending: pending };
  }

  function utf8Continuations(lead: number): number {
    if (lead < 0x80) return 0;
    if (lead < 0xc2) return -1;
    if (lead < 0xe0) return 1;
    if (lead < 0xf0) return 2;
    if (lead < 0xf5) return 3;
    return -1;
  }

  function escapeByte(state: JsonState, byte: number): JsonState {
    const isKey = state.mode === 'key-escape';
    if (state.highSurrogate !== undefined && byte !== 0x75) return DEAD;
    if (byte === 0x75) return { ...state, mode: isKey ? 'key-unicode' : 'unicode', text: '' };
    const escaped = SIMPLE_ESCAPES[byte];
    if (escaped === undefined) return DEAD;
    const bytes = [...(state.bytes ?? []), ...encoder.encode(escaped)];
    const length = (state.stringLength ?? 0) + 1;
    const pending = (state.stringPending ?? 0) === 0 ? 0 : -1;
    if (isKey && !keyPrefixAllowed(state, bytes)) return DEAD;
    if (!isKey && !stringContentAllowed(state.schema, bytes, length)) return DEAD;
    return {
      ...state,
      mode: isKey ? 'key-string' : 'string',
      bytes,
      stringLength: length,
      stringPending: pending,
    };
  }

  function unicodeByte(state: JsonState, byte: number): JsonState {
    if (!isHex(byte)) return DEAD;
    const text = `${state.text ?? ''}${String.fromCharCode(byte)}`;
    if (text.length < 4) {
      if (state.mode === 'key-unicode' && !unicodeKeyPrefixAllowed(state, text)) return DEAD;
      return { ...state, text };
    }
    const codeUnit = Number.parseInt(text, 16);
    const isKey = state.mode === 'key-unicode';
    const mode = isKey ? 'key-string' : 'string';
    if (codeUnit >= 0xd800 && codeUnit <= 0xdbff) {
      if (state.highSurrogate !== undefined) return DEAD;
      return { ...state, mode, text: undefined, highSurrogate: codeUnit };
    }
    let value: string;
    if (codeUnit >= 0xdc00 && codeUnit <= 0xdfff) {
      if (state.highSurrogate === undefined) return DEAD;
      // eslint-disable-next-line no-bitwise -- Shift the high surrogate payload into the upper ten bits.
      const codePoint = 0x10000 + ((state.highSurrogate - 0xd800) << 10) + (codeUnit - 0xdc00);
      value = String.fromCodePoint(codePoint);
    } else {
      if (state.highSurrogate !== undefined) return DEAD;
      value = String.fromCharCode(codeUnit);
    }
    const bytes = [...(state.bytes ?? []), ...encoder.encode(value)];
    const length = (state.stringLength ?? 0) + 1;
    const pending = (state.stringPending ?? 0) === 0 ? 0 : -1;
    if (isKey && !keyPrefixAllowed(state, bytes)) return DEAD;
    if (!isKey && !stringContentAllowed(state.schema, bytes, length)) return DEAD;
    return {
      ...state,
      mode,
      bytes,
      text: undefined,
      highSurrogate: undefined,
      stringLength: length,
      stringPending: pending,
    };
  }

  function completeKey(state: JsonState, key: string): JsonState {
    const frame = topObject(state);
    if (frame.seen.has(key)) return DEAD;
    const childSchema = propertySchema(frame.schema, key);
    if (childSchema === null) return DEAD;
    return {
      ...state,
      mode: 'colon',
      bytes: undefined,
      index: 0,
      stack: replaceTop(state.stack, { ...frame, key, childSchema }),
    };
  }

  function literalByte(state: JsonState, byte: number): JsonState {
    const index = state.index ?? 0;
    const literal = state.literal!;
    if (byte !== literal.charCodeAt(index)) return DEAD;
    if (index + 1 < literal.length) return { ...state, index: index + 1 };
    const node: Scalar =
      state.literalValue === null
        ? { kind: 'null', value: null }
        : { kind: 'boolean', value: state.literalValue! };
    return completeValue(state, node);
  }

  function numberByte(state: JsonState, byte: number): JsonState {
    if (isNumberByte(byte)) {
      const text = `${state.text}${String.fromCharCode(byte)}`;
      if (numberPrefixValid(text) && integerPrefixViable(state.schema, text)) {
        return { ...state, text };
      }
    }
    const value = finishNumber(state);
    return value === DEAD ? DEAD : transition(value, byte);
  }

  // JSON Schema accepts any number encoding for integer fields ("0.9e1" is 9),
  // but during generation that freedom creates traps a model cannot escape:
  // after "0.9" under {type: "integer"} only digits and exponents stay viable,
  // continuations such as "0.9e-" can never close the value, and zero-padding
  // like "0.0e0000…" stays legal forever, so a stuck model streams digits until
  // it hits the token limit. Integer-only fields therefore use the constrained
  // shape -?(0|[1-9]\d*)(\.0+)?([eE]+?\d+)? — the value stays
  // ±digits×10^exponent, so every prefix can still close — with fraction zeros
  // and exponent digits capped (they carry no information beyond two digits), and
  // bytes from which no in-range integer remains reachable are pruned.
  const SCALE_DIGIT_LIMIT = 3;
  const integerRestrictions = new WeakMap<object, { lo: number; hi: number } | null>();

  function integerPrefixViable(schema: Schema, text: string): boolean {
    const restriction = integerRestriction(schema);
    if (restriction === null) return true;
    const { lo, hi } = restriction;
    if (text === '-') return lo <= Math.min(hi, 0);
    const match = /^(-?)(0|[1-9]\d*)(\.0{0,3})?(?:[eE]\+?(\d{0,3}))?$/.exec(text);
    if (match === null) return false;
    // "1.e" can never complete (the fraction needs a digit before the exponent)
    if (match[3] === '.' && match[4] !== undefined) return false;
    const negative = match[1] === '-';
    if (match[3] === undefined && match[4] === undefined) {
      return integerDigitsReachable(lo, hi, negative, match[2]!);
    }
    return integerScaleReachable(lo, hi, negative, match[2]!, match[4] ?? '');
  }

  function integerRestriction(schema: Schema): { lo: number; hi: number } | null {
    if (schema === true || schema === false) return null;
    let restriction = integerRestrictions.get(schema);
    if (restriction === undefined) {
      restriction = computeIntegerRestriction(schema);
      integerRestrictions.set(schema, restriction);
    }
    return restriction;
  }

  function computeIntegerRestriction(
    schema: Record<string, unknown>
  ): { lo: number; hi: number } | null {
    let integerOnly = false;
    if (schema.type !== undefined) {
      const types = Array.isArray(schema.type) ? schema.type.map(String) : [String(schema.type)];
      integerOnly = types.includes('integer') && !types.includes('number');
    } else if (typeof schema.const === 'number') {
      integerOnly = Number.isInteger(schema.const);
    } else if (Array.isArray(schema.enum)) {
      const numbers = schema.enum.filter((value): value is number => typeof value === 'number');
      integerOnly = numbers.length > 0 && numbers.every((value) => Number.isInteger(value));
    }
    if (!integerOnly) return null;
    let lo = -Infinity;
    let hi = Infinity;
    if (typeof schema.minimum === 'number') {
      lo = Math.ceil(schema.minimum);
    }
    if (typeof schema.exclusiveMinimum === 'number') {
      lo = Math.max(lo, Math.floor(schema.exclusiveMinimum) + 1);
    }
    if (typeof schema.maximum === 'number') {
      hi = Math.floor(schema.maximum);
    }
    if (typeof schema.exclusiveMaximum === 'number') {
      hi = Math.min(hi, Math.ceil(schema.exclusiveMaximum) - 1);
    }
    // Pruning must never reject a value the validator would accept; when a
    // bound is beyond exact integer arithmetic, drop it instead of guessing.
    if (!Number.isSafeInteger(lo)) {
      lo = -Infinity;
    }
    if (!Number.isSafeInteger(hi)) {
      hi = Infinity;
    }
    return { lo, hi };
  }

  // Whether some integer whose decimal representation starts with `digits`
  // (extended by zero or more digits, or scaled by a later ".0…"/exponent) lies
  // in [lo, hi]. The reachable values are ±[|P|·10^k, (|P|+1)·10^k - 1] for
  // k ≥ 0, except that "0"/"-0" cannot take further digits.
  function integerDigitsReachable(
    lo: number,
    hi: number,
    negative: boolean,
    digits: string
  ): boolean {
    if (digits.length > 16) return negative ? lo === -Infinity : hi === Infinity;
    let low = Number(digits);
    let high = low + 1;
    const extensible = low !== 0;
    for (;;) {
      if (negative) {
        if (-(high - 1) <= hi && -low >= lo) return true;
        if (-low < lo) return false;
      } else {
        if (low <= hi && high - 1 >= lo) return true;
        if (low > hi) return false;
      }
      if (!extensible) return false;
      low *= 10;
      high *= 10;
    }
  }

  // Once a fraction or exponent starts, the digits are frozen and the value is
  // exactly ±digits×10^E for a still-typeable exponent E ≥ 0. When exponent
  // digits have been typed, reachable exponents are those obtainable by extending
  // the typed prefix within the digit limit (leading zeros allowed).
  function integerScaleReachable(
    lo: number,
    hi: number,
    negative: boolean,
    digits: string,
    exponentPrefix: string
  ): boolean {
    if (digits.length > 16) return negative ? lo === -Infinity : hi === Infinity;
    const base = Number(digits);
    if (base === 0) return lo <= 0 && hi >= 0;
    let magnitude = base;
    // A typeable exponent has at most SCALE_DIGIT_LIMIT digits, so 999 bounds
    // the search; finite bounds exit early via the overshoot check.
    for (let exponent = 0; exponent <= 999; ++exponent) {
      const value = negative ? -magnitude : magnitude;
      const inRange = (lo === -Infinity || value >= lo) && (hi === Infinity || value <= hi);
      if (inRange && exponentTypeable(exponent, exponentPrefix)) return true;
      if (negative ? lo !== -Infinity && value < lo : hi !== Infinity && value > hi) return false;
      magnitude *= 10;
    }
    return false;
  }

  // Whether exponent value `exponent` can be written by extending the typed
  // digits `prefix` to a full exponent of at most SCALE_DIGIT_LIMIT digits
  // (at least one digit total; leading zeros allowed).
  function exponentTypeable(exponent: number, prefix: string): boolean {
    const typed = prefix === '' ? 0 : Number(prefix);
    for (
      let extra = Math.max(0, 1 - prefix.length);
      extra <= SCALE_DIGIT_LIMIT - prefix.length;
      ++extra
    ) {
      const scale = 10 ** extra;
      if (exponent >= typed * scale && exponent < (typed + 1) * scale) return true;
    }
    return false;
  }

  function finishNumber(state: JsonState): JsonState {
    const text = state.text!;
    if (!numberComplete(text)) return DEAD;
    return completeValue(state, { kind: 'number', value: Number(text), raw: text });
  }

  function completeValue(state: JsonState, scalar?: Scalar): JsonState {
    if (scalar && !allowsScalar(state.schema, scalar)) return DEAD;
    const frame = state.stack.at(-1);
    if (!frame) return { mode: 'done', schema: state.schema, stack: [] };

    const nextFrame =
      frame.kind === 'object'
        ? { ...frame, seen: new Set(frame.seen).add(frame.key!) }
        : { ...frame, length: frame.length + 1 };
    return { mode: 'after-value', schema: frame.schema, stack: replaceTop(state.stack, nextFrame) };
  }

  function afterValue(state: JsonState, byte: number): JsonState {
    const frame = state.stack.at(-1);
    if (frame === undefined) return DEAD;
    if (frame.kind === 'object') {
      if (byte === 0x7d) return closeObject(state);
      return byte === 0x2c && objectCanAddProperty(frame) ? { ...state, mode: 'object-key' } : DEAD;
    }
    if (byte === 0x5d) return closeArray(state);
    return byte === 0x2c && !exceedsMaxItems(frame)
      ? { ...state, mode: 'array-value', schema: itemSchema(frame.schema, frame.length) }
      : DEAD;
  }

  function closeObject(state: JsonState): JsonState {
    const frame = state.stack.at(-1);
    if (frame?.kind !== 'object') return DEAD;
    const schema = frame.schema;
    if (
      isRecord(schema) &&
      ((typeof schema.minProperties === 'number' && frame.seen.size < schema.minProperties) ||
        (Array.isArray(schema.required) && schema.required.some((key) => !frame.seen.has(key))))
    ) {
      return DEAD;
    }
    return completeValue({ ...state, stack: state.stack.slice(0, -1) });
  }

  function closeArray(state: JsonState): JsonState {
    const frame = state.stack.at(-1);
    if (frame?.kind !== 'array') return DEAD;
    if (
      isRecord(frame.schema) &&
      typeof frame.schema.minItems === 'number' &&
      frame.length < frame.schema.minItems
    ) {
      return DEAD;
    }
    return completeValue({ ...state, stack: state.stack.slice(0, -1) });
  }

  function selectSchema(schema: Schema, kind: Kind): Schema | null {
    while (isRecord(schema) && typeof schema.$ref === 'string') {
      schema = resolveReference(input, schema.$ref);
    }
    return schema === true || (isRecord(schema) && allowsKind(schema, kind)) ? schema : null;
  }

  function propertySchema(schema: Schema, key: string): Schema | null {
    if (!isRecord(schema)) return schema || null;
    const properties = schema.properties;
    if (isRecord(properties) && Object.hasOwn(properties, key) && isSchema(properties[key])) {
      return properties[key] || null;
    }
    return isSchema(schema.additionalProperties) ? schema.additionalProperties || null : true;
  }

  function itemSchema(schema: Schema, index: number): Schema {
    if (!isRecord(schema)) return schema;
    if (Array.isArray(schema.prefixItems) && isSchema(schema.prefixItems[index])) {
      return schema.prefixItems[index];
    }
    return isSchema(schema.items) ? schema.items : true;
  }

  function keyPrefixAllowed(state: JsonState, bytes: readonly number[]): boolean {
    const frame = topObject(state);
    if (frame.schema === true || frame.schema === false) return true;
    const properties = encodedPropertyKeys(frame.schema);
    if (properties === null) return true;
    return properties.some(({ key, bytes: propertyBytes }) => {
      if (frame.seen.has(key) || bytes.length > propertyBytes.length) return false;
      for (let index = 0; index < bytes.length; ++index) {
        if (bytes[index] !== propertyBytes[index]) return false;
      }
      return true;
    });
  }

  function keyEscapeAllowed(state: JsonState): boolean {
    const frame = topObject(state);
    if (frame.schema === true || frame.schema === false) return true;
    const properties = encodedPropertyKeys(frame.schema);
    if (properties === null) return true;
    if (state.highSurrogate !== undefined) return true;
    const bytes = state.bytes ?? [];
    return properties.some(({ key, bytes: propertyBytes }) => {
      if (frame.seen.has(key) || propertyBytes.length <= bytes.length) return false;
      for (let index = 0; index < bytes.length; ++index) {
        if (bytes[index] !== propertyBytes[index]) return false;
      }
      const next = propertyBytes[bytes.length]!;
      return next < 0x20 || next === 0x22 || next === 0x5c || next >= 0x80;
    });
  }

  function objectCanAddProperty(frame: ObjectFrame): boolean {
    if (frame.schema === true || frame.schema === false) return true;
    if (
      typeof frame.schema.maxProperties === 'number' &&
      frame.seen.size >= frame.schema.maxProperties
    ) {
      return false;
    }
    const properties = encodedPropertyKeys(frame.schema);
    return properties === null || properties.some(({ key }) => !frame.seen.has(key));
  }

  function stringContentAllowed(schema: Schema, bytes: readonly number[], length: number): boolean {
    const values = finiteStringValues(schema);
    if (
      values !== null &&
      !values.some(({ bytes: valueBytes }) => {
        if (bytes.length > valueBytes.length) return false;
        for (let index = 0; index < bytes.length; ++index) {
          if (bytes[index] !== valueBytes[index]) return false;
        }
        return true;
      })
    ) {
      return false;
    }
    const maximum = directStringMaxLength(schema);
    return maximum === undefined || length <= maximum;
  }

  function stringEscapeAllowed(state: JsonState): boolean {
    const values = finiteStringValues(state.schema);
    const maximum = directStringMaxLength(state.schema);
    if (maximum !== undefined && (state.stringLength ?? 0) >= maximum) return false;
    if (values === null) return true;
    if (state.highSurrogate !== undefined) return true;
    const bytes = state.bytes ?? [];
    return values.some(({ bytes: valueBytes }) => {
      if (valueBytes.length <= bytes.length) return false;
      for (let index = 0; index < bytes.length; ++index) {
        if (bytes[index] !== valueBytes[index]) return false;
      }
      const next = valueBytes[bytes.length]!;
      return next < 0x20 || next === 0x22 || next === 0x5c || next >= 0x80;
    });
  }

  function directStringMaxLength(schema: Schema): number | undefined {
    return schema !== true && schema !== false && typeof schema.maxLength === 'number'
      ? schema.maxLength
      : undefined;
  }

  function finiteStringValues(
    schema: Schema
  ): ReadonlyArray<{ value: string; bytes: Uint8Array }> | null {
    if (schema === true || schema === false) return null;
    let values = finiteStringCache.get(schema);
    if (values !== undefined) return values;
    let candidates: string[] | null = null;
    if (typeof schema.const === 'string') {
      candidates = [schema.const];
    } else if (Array.isArray(schema.enum)) {
      candidates = schema.enum.filter((value): value is string => typeof value === 'string');
    }
    values =
      candidates === null
        ? null
        : [...new Set(candidates)]
            .filter((value) => allowsScalar(schema, { kind: 'string', value }))
            .map((value) => ({ value, bytes: encoder.encode(value) }));
    finiteStringCache.set(schema, values);
    return values;
  }

  function unicodeKeyPrefixAllowed(state: JsonState, hexPrefix: string): boolean {
    const frame = topObject(state);
    if (frame.schema === true || frame.schema === false) return true;
    const properties = encodedPropertyKeys(frame.schema);
    if (properties === null) return true;
    const prefix = decodeString(state.bytes ?? []);
    if (prefix === null) return true;
    return properties.some(({ key }) => {
      if (frame.seen.has(key) || !key.startsWith(prefix)) return false;
      const offset = prefix.length;
      let codeUnit = key.charCodeAt(offset);
      if (state.highSurrogate !== undefined) {
        if (codeUnit !== state.highSurrogate) return false;
        codeUnit = key.charCodeAt(offset + 1);
      }
      return (
        Number.isInteger(codeUnit) &&
        codeUnit.toString(16).padStart(4, '0').startsWith(hexPrefix.toLowerCase())
      );
    });
  }

  function encodedPropertyKeys(
    schema: Record<string, unknown>
  ): ReadonlyArray<{ key: string; bytes: Uint8Array }> | null {
    let properties = propertyKeyBytes.get(schema);
    if (properties === undefined) {
      const keys =
        schema.additionalProperties === false
          ? Object.keys(isRecord(schema.properties) ? schema.properties : {})
          : null;
      properties =
        keys === null ? null : [...keys].map((key) => ({ key, bytes: encoder.encode(key) }));
      propertyKeyBytes.set(schema, properties);
    }
    return properties;
  }

  function exceedsMaxItems(frame: ArrayFrame): boolean {
    return frame.schema !== true &&
      frame.schema !== false &&
      typeof frame.schema.maxItems === 'number'
      ? frame.length >= frame.schema.maxItems
      : false;
  }

  function allowsScalar(schema: Schema, node: Scalar): boolean {
    if (!isRecord(schema)) return schema;
    if (schema.type !== undefined) {
      const types = Array.isArray(schema.type) ? schema.type : [schema.type];
      if (!types.some((type) => nodeHasType(node, String(type)))) return false;
    }
    if (schema.const !== undefined && !nodeEqualsValue(node, schema.const)) return false;
    if (Array.isArray(schema.enum) && !schema.enum.some((value) => nodeEqualsValue(node, value))) {
      return false;
    }
    if (node.kind === 'number') return validateNumericNode(schema, node);
    if (node.kind === 'string') return validateStringNode(schema, node.value);
    return true;
  }

  function validateNumericNode(
    schema: Record<string, unknown>,
    node: Extract<Scalar, { kind: 'number' }>
  ): boolean {
    const value = decimal(node.raw);
    if (
      schema.minimum !== undefined &&
      compareDecimal(value, decimal(String(schema.minimum))) < 0
    ) {
      return false;
    }
    if (
      schema.maximum !== undefined &&
      compareDecimal(value, decimal(String(schema.maximum))) > 0
    ) {
      return false;
    }
    if (
      schema.exclusiveMinimum !== undefined &&
      compareDecimal(value, decimal(String(schema.exclusiveMinimum))) <= 0
    ) {
      return false;
    }
    if (
      schema.exclusiveMaximum !== undefined &&
      compareDecimal(value, decimal(String(schema.exclusiveMaximum))) >= 0
    ) {
      return false;
    }
    return (
      schema.multipleOf === undefined || decimalMultiple(value, decimal(String(schema.multipleOf)))
    );
  }

  function validateStringNode(schema: Record<string, unknown>, value: string): boolean {
    const length = [...value].length;
    if (typeof schema.minLength === 'number' && length < schema.minLength) return false;
    if (typeof schema.maxLength === 'number' && length > schema.maxLength) return false;
    return true;
  }

  function nodeHasType(node: Scalar, type: string): boolean {
    if (type === 'integer') return node.kind === 'number' && decimalInteger(decimal(node.raw));
    if (type === 'number') return node.kind === 'number';
    return node.kind === type;
  }

  function nodeEqualsValue(node: Scalar, value: unknown): boolean {
    if (node.kind === 'number') {
      return (
        typeof value === 'number' && compareDecimal(decimal(node.raw), decimal(String(value))) === 0
      );
    }
    return Object.is(node.value, value);
  }

  type Decimal = { coefficient: bigint; exponent: bigint };

  function decimal(raw: string): Decimal {
    const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(raw)!;
    const fraction = match[3] ?? '';
    let digits = `${match[2]}${fraction}`.replace(/^0+/, '');
    if (digits === '') return { coefficient: 0n, exponent: 0n };
    const trailing = /0+$/.exec(digits)?.[0].length ?? 0;
    if (trailing > 0) {
      digits = digits.slice(0, -trailing);
    }
    return {
      coefficient: BigInt(`${match[1]}${digits}`),
      exponent: BigInt(match[4] ?? '0') - BigInt(fraction.length) + BigInt(trailing),
    };
  }

  function compareDecimal(left: Decimal, right: Decimal): number {
    if (left.coefficient === right.coefficient && left.exponent === right.exponent) return 0;
    if (left.coefficient === 0n) return right.coefficient < 0n ? 1 : -1;
    if (right.coefficient === 0n) return left.coefficient < 0n ? -1 : 1;
    if (left.coefficient < 0n && right.coefficient >= 0n) return -1;
    if (left.coefficient >= 0n && right.coefficient < 0n) return 1;
    const negative = left.coefficient < 0n;
    const leftAbsolute = left.coefficient < 0n ? -left.coefficient : left.coefficient;
    const rightAbsolute = right.coefficient < 0n ? -right.coefficient : right.coefficient;
    const leftMagnitude = BigInt(leftAbsolute.toString().length) + left.exponent;
    const rightMagnitude = BigInt(rightAbsolute.toString().length) + right.exponent;
    if (leftMagnitude !== rightMagnitude) {
      const comparison = leftMagnitude < rightMagnitude ? -1 : 1;
      return negative ? -comparison : comparison;
    }
    const exponent = left.exponent < right.exponent ? left.exponent : right.exponent;
    const scaledLeft = left.coefficient * 10n ** (left.exponent - exponent);
    const scaledRight = right.coefficient * 10n ** (right.exponent - exponent);
    return scaledLeft < scaledRight ? -1 : scaledLeft > scaledRight ? 1 : 0;
  }

  function decimalInteger(value: Decimal): boolean {
    return value.coefficient === 0n || value.exponent >= 0n;
  }

  function decimalMultiple(value: Decimal, divisor: Decimal): boolean {
    if (divisor.coefficient === 0n) return false;
    if (value.coefficient === 0n) return true;
    const numerator = value.coefficient < 0n ? -value.coefficient : value.coefficient;
    const denominator = divisor.coefficient < 0n ? -divisor.coefficient : divisor.coefficient;
    const exponent = value.exponent - divisor.exponent;
    if (exponent >= 0n) {
      return (
        ((numerator % denominator) * modularPower(10n, exponent, denominator)) % denominator === 0n
      );
    }
    const places = -exponent;
    if (places >= BigInt(numerator.toString().length)) return false;
    return numerator % (denominator * 10n ** places) === 0n;
  }

  function modularPower(base: bigint, exponent: bigint, modulus: bigint): bigint {
    if (modulus === 1n) return 0n;
    let result = 1n;
    base %= modulus;
    while (exponent > 0n) {
      // eslint-disable-next-line no-bitwise -- Test the low bit of the exponent.
      if (exponent & 1n) {
        result = (result * base) % modulus;
      }
      base = (base * base) % modulus;
      // eslint-disable-next-line no-bitwise -- Advance to the next exponent bit.
      exponent >>= 1n;
    }
    return result;
  }

  function allowsKind(schema: Record<string, unknown>, kind: Kind): boolean {
    if (
      schema.const !== undefined &&
      valueKind(schema.const) !== kind &&
      !(kind === 'number' && valueKind(schema.const) === 'integer')
    ) {
      return false;
    }
    if (
      Array.isArray(schema.enum) &&
      !schema.enum.some(
        (value) =>
          valueKind(value) === kind || (kind === 'number' && valueKind(value) === 'integer')
      )
    ) {
      return false;
    }
    if (schema.type === undefined) return true;
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    return (
      types.includes(kind) ||
      (kind === 'number' && types.includes('integer')) ||
      (kind === 'integer' && types.includes('number'))
    );
  }

  function valueKind(value: unknown): Kind | undefined {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    if (isRecord(value)) return 'object';
    if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
    if (['boolean', 'string'].includes(typeof value)) return typeof value as Kind;
    return undefined;
  }

  function byteKind(byte: number): Kind | undefined {
    if (byte === 0x22) return 'string';
    if (byte === 0x7b) return 'object';
    if (byte === 0x5b) return 'array';
    if (byte === 0x74 || byte === 0x66) return 'boolean';
    if (byte === 0x6e) return 'null';
    if (byte === 0x2d || isDigit(byte)) return 'number';
    return undefined;
  }

  function numberPrefixValid(value: string): boolean {
    // The exponent may only start after at least one fraction digit — "1.e"
    // would be a syntactically extendable prefix that can never complete.
    return (
      /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d*)?$/.test(value) ||
      /^-?(?:0|[1-9]\d*)\.$/.test(value) ||
      value === '-'
    );
  }

  function numberComplete(value: string): boolean {
    return /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value);
  }

  function isNumberByte(byte: number): boolean {
    return (
      isDigit(byte) ||
      byte === 0x2e ||
      byte === 0x45 ||
      byte === 0x65 ||
      byte === 0x2b ||
      byte === 0x2d
    );
  }

  function decodeString(bytes: readonly number[]): string | null {
    try {
      return decoder.decode(Uint8Array.from(bytes));
    } catch {
      return null;
    }
  }

  function topObject(state: JsonState): ObjectFrame {
    return state.stack.at(-1) as ObjectFrame;
  }

  function replaceTop(stack: readonly Frame[], frame: Frame): Frame[] {
    return [...stack.slice(0, -1), frame];
  }

  function allowsWhitespace(mode: Mode): boolean {
    return ['value', 'array-value', 'object-key', 'colon', 'after-value'].includes(mode);
  }

  function isWhitespace(byte: number): boolean {
    return byte === 0x09 || byte === 0x0a || byte === 0x0d || byte === 0x20;
  }

  function isDigit(byte: number): boolean {
    return byte >= 0x30 && byte <= 0x39;
  }

  function isHex(byte: number): boolean {
    return isDigit(byte) || (byte >= 0x41 && byte <= 0x46) || (byte >= 0x61 && byte <= 0x66);
  }

  return {
    initial: { mode: 'value', schema: input, stack: [] } as JsonState,
    transition,
    viable: (state: JsonState) => state !== DEAD,
    accepting: isAccepting,
    stringCapacity,
  };
}

// Check the supported schema keywords and local references before generation.
export function validateJsonSchema(input: JsonSchema): void {
  const checked = new Set<object>();

  function checkSchema(schema: Schema, path: string): void {
    if (typeof schema === 'boolean') return;
    if (!isRecord(schema)) {
      throw new TypeError(`${path} must be a boolean or object schema.`);
    }
    if (checked.has(schema)) return;
    checked.add(schema);

    const supported = new Set([
      'type',
      'const',
      'enum',
      'properties',
      'required',
      'additionalProperties',
      'minProperties',
      'maxProperties',
      'items',
      'prefixItems',
      'minItems',
      'maxItems',
      'minLength',
      'maxLength',
      'minimum',
      'maximum',
      'exclusiveMinimum',
      'exclusiveMaximum',
      'multipleOf',
      '$ref',
      '$defs',
      '$schema',
      'title',
      'description',
      '$comment',
      'default',
      'examples',
    ]);

    for (const key of Object.keys(schema)) {
      if (!supported.has(key)) {
        throw new TypeError(`${path}: unsupported JSON Schema keyword ${JSON.stringify(key)}.`);
      }
    }

    const configuredTypes =
      schema.type === undefined ? [] : Array.isArray(schema.type) ? schema.type : [schema.type];
    if (
      (schema.type !== undefined &&
        (configuredTypes.length === 0 ||
          new Set(configuredTypes).size !== configuredTypes.length)) ||
      configuredTypes.some(
        (type) =>
          typeof type !== 'string' ||
          !['null', 'boolean', 'number', 'integer', 'string', 'array', 'object'].includes(type)
      )
    ) {
      throw new TypeError(`${path}.type contains an unsupported JSON type.`);
    }
    if (
      schema.$schema !== undefined &&
      schema.$schema !== 'https://json-schema.org/draft/2020-12/schema'
    ) {
      throw new TypeError(path + ': unsupported JSON Schema dialect.');
    }

    if (Object.hasOwn(schema, '$ref')) {
      if (
        typeof schema.$ref !== 'string' ||
        Object.keys(schema).some(
          (key) =>
            ![
              '$ref',
              '$defs',
              '$schema',
              'description',
              'title',
              '$comment',
              'default',
              'examples',
            ].includes(key)
        )
      ) {
        throw new TypeError(path + ': $ref requires a local pointer without sibling constraints.');
      }
      const seen = new Set<object>();
      let target: Schema = schema;
      while (isRecord(target) && typeof target.$ref === 'string') {
        if (seen.has(target)) {
          throw new TypeError(path + ': circular reference without a value.');
        }
        seen.add(target);
        target = resolveReference(input, target.$ref);
      }
      checkSchema(resolveReference(input, schema.$ref), schema.$ref);
    }
    for (const key of ['items', 'additionalProperties']) {
      if (schema[key] !== undefined) {
        checkSchema(schema[key] as Schema, path + '.' + key);
      }
    }

    for (const key of ['properties', '$defs']) {
      if (schema[key] === undefined) continue;
      const children = schema[key];
      if (!isRecord(children)) {
        throw new TypeError(path + '.' + key + ' must be an object.');
      }
      for (const [name, child] of Object.entries(children)) {
        checkSchema(child as Schema, path + '.' + key + '.' + name);
      }
    }
    if (schema.prefixItems !== undefined) {
      if (!Array.isArray(schema.prefixItems) || !schema.prefixItems.length) {
        throw new TypeError(path + '.prefixItems must be a nonempty array.');
      }
      schema.prefixItems.forEach((child, i) =>
        checkSchema(child, path + '.prefixItems[' + i + ']')
      );
    }
    if (
      schema.required !== undefined &&
      (!Array.isArray(schema.required) ||
        schema.required.some((key) => typeof key !== 'string') ||
        new Set(schema.required).size !== schema.required.length)
    ) {
      throw new TypeError(`${path}.required must be an array of unique strings.`);
    }
    if (schema.enum !== undefined && (!Array.isArray(schema.enum) || schema.enum.length === 0)) {
      throw new TypeError(`${path}.enum must be a non-empty array.`);
    }
    if (
      [schema.const, ...(Array.isArray(schema.enum) ? schema.enum : [])].some(
        (v) => v !== null && typeof v === 'object'
      )
    ) {
      throw new TypeError(path + ': const and enum support scalar values only.');
    }
    for (const keyword of [
      'minimum',
      'maximum',
      'exclusiveMinimum',
      'exclusiveMaximum',
      'multipleOf',
    ]) {
      const value = schema[keyword];
      if (
        value !== undefined &&
        (typeof value !== 'number' ||
          !Number.isFinite(value) ||
          (keyword === 'multipleOf' && value <= 0))
      ) {
        throw new TypeError(
          `${path}.${keyword} must be ${keyword === 'multipleOf' ? 'a positive' : 'a finite'} number.`
        );
      }
    }
    for (const keyword of [
      'minItems',
      'maxItems',
      'minProperties',
      'maxProperties',
      'minLength',
      'maxLength',
    ]) {
      const value = schema[keyword];
      if (value !== undefined && (!Number.isInteger(value) || (value as number) < 0)) {
        throw new TypeError(`${path}.${keyword} must be a non-negative integer.`);
      }
    }
  }

  checkSchema(input, '$');
}

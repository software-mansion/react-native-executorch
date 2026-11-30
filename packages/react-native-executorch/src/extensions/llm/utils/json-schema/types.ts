type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue | undefined };

/** A JSON Schema document or boolean schema. */
export type JsonSchema = boolean | { readonly [keyword: string]: JsonValue };

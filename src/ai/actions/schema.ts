// The subset of JSON Schema the declared actions use. Declaring and validating read the same objects.
export type ValueSchema =
  | { type: "integer" | "number"; minimum: number; maximum: number; description?: string }
  | { type: "string"; enum: string[]; description?: string }
  | { anyOf: ValueSchema[]; description?: string };

export interface IObjectSchema {
  type: "object";
  properties: Record<string, ValueSchema>;
  required?: string[];
  // At least one of these alternatives must be given.
  anyOf?: Array<{ required: string[] }>;
}

const declares = (schema: IObjectSchema, name: string) => Object.prototype.hasOwnProperty.call(schema.properties, name);

// The given parameters the schema declares; the rest are ignored, in validation and in the logs.
export const declaredParameters = (schema: IObjectSchema, parameters: unknown): Record<string, unknown> => {
  const declared: Record<string, unknown> = {};
  if (typeof parameters !== "object" || parameters === null || Array.isArray(parameters)) return declared;
  Object.entries(parameters).forEach(([name, value]) => {
    if (declares(schema, name) && value !== undefined) declared[name] = value;
  });
  return declared;
};

const matches = (schema: ValueSchema, value: unknown): boolean => {
  if ("anyOf" in schema) return schema.anyOf.some(alternative => matches(alternative, value));
  if (schema.type === "string") return typeof value === "string" && schema.enum.includes(value);
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  if (schema.type === "integer" && !Number.isInteger(value)) return false;
  return value >= schema.minimum && value <= schema.maximum;
};

// The declared parameters when they satisfy the schema, otherwise undefined.
export const validateParameters = (schema: IObjectSchema, parameters: unknown) => {
  if (typeof parameters !== "object" || parameters === null || Array.isArray(parameters)) return undefined;
  const declared = declaredParameters(schema, parameters);
  const given = (name: string) => name in declared;
  if (!Object.entries(declared).every(([name, value]) => matches(schema.properties[name], value))) return undefined;
  if (schema.required && !schema.required.every(given)) return undefined;
  if (schema.anyOf && !schema.anyOf.some(alternative => alternative.required.every(given))) return undefined;
  return declared;
};

import { declaredParameters, IObjectSchema, validateParameters } from "./schema";

const schema: IObjectSchema = {
  type: "object",
  properties: {
    speed: { type: "integer", minimum: 0, maximum: 30 },
    direction: { anyOf: [{ type: "integer", minimum: 0, maximum: 359 }, { type: "string", enum: ["N", "NNE", "E"] }] },
  },
  anyOf: [{ required: ["speed"] }, { required: ["direction"] }],
};

describe("validateParameters", () => {
  it("accepts values within the schema", () => {
    expect(validateParameters(schema, { speed: 20 })).toEqual({ speed: 20 });
    expect(validateParameters(schema, { direction: 90 })).toEqual({ direction: 90 });
  });

  it("refuses a fraction for an integer, a value out of range and a label not in the enum", () => {
    expect(validateParameters(schema, { speed: 20.5 })).toBeUndefined();
    expect(validateParameters(schema, { speed: 31 })).toBeUndefined();
    expect(validateParameters(schema, { speed: "north" })).toBeUndefined();
    expect(validateParameters(schema, { direction: "north" })).toBeUndefined();
  });

  it("refuses parameters that give none of the alternatives, and anything that is not an object", () => {
    expect(validateParameters(schema, {})).toBeUndefined();
    expect(validateParameters(schema, null)).toBeUndefined();
    expect(validateParameters(schema, [20])).toBeUndefined();
  });

  it("enforces required parameters", () => {
    const required: IObjectSchema = { type: "object", properties: { value: { type: "integer", minimum: 2, maximum: 3 } }, required: ["value"] };
    expect(validateParameters(required, {})).toBeUndefined();
    expect(validateParameters(required, { value: 3 })).toEqual({ value: 3 });
  });

  it("ignores names the schema does not declare", () => {
    expect(validateParameters(schema, { direction: "NNE", foo: 1 })).toEqual({ direction: "NNE" });
  });

  it("does not read names through the prototype", () => {
    expect(validateParameters(schema, { toString: 3 })).toBeUndefined();
  });
});

describe("declaredParameters", () => {
  it("keeps only the names the schema declares", () => {
    expect(declaredParameters(schema, { speed: 5, foo: "bar", toString: 1 })).toEqual({ speed: 5 });
    expect(declaredParameters(schema, "speed")).toEqual({});
  });
});

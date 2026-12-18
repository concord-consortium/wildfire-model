import { parseFeedback } from "./hazbot-feedback";

describe("parseFeedback", () => {
  it("strips the leading Hazbot: prefix and the trailing [token]", () => {
    expect(parseFeedback("Hazbot: Hello there [Okay]")).toEqual({ body: "Hello there", label: "Okay" });
  });
  it("preserves **bold** markup in the body", () => {
    expect(parseFeedback("Hazbot: **Remember**, run it [Show me]"))
      .toEqual({ body: "**Remember**, run it", label: "Show me" });
  });
  it("handles a token on its own last line", () => {
    expect(parseFeedback("Hazbot: line one\n[Got it!]")).toEqual({ body: "line one", label: "Got it!" });
  });
  it("returns an empty label when there is no token", () => {
    expect(parseFeedback("Hazbot: just text")).toEqual({ body: "just text", label: "" });
  });
  it("works without a Hazbot: prefix", () => {
    expect(parseFeedback("Plain body [Hooray!]")).toEqual({ body: "Plain body", label: "Hooray!" });
  });
});

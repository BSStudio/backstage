import { describe, expect, it } from "vitest";
import type { RenderedEmail } from "@/lib/email/components";
import { previewVariants } from "@/lib/email/previews";

const RENDERED: RenderedEmail = { subject: "S", html: "<p/>", text: "" };

describe("previewVariants", () => {
  it("renders the cartesian product of the axes over the base", () => {
    const variants = previewVariants({
      template: "t",
      base: { a: 1, b: "x", c: true },
      axes: { a: { one: 1, two: 2 }, c: { on: true, off: false } },
      render: () => RENDERED,
    });

    expect(variants.map((variant) => variant.name)).toEqual([
      "one · on",
      "one · off",
      "two · on",
      "two · off",
    ]);
    expect(variants[3]?.input).toEqual({ a: 2, b: "x", c: false });
  });

  it("yields one default variant without axes", () => {
    expect(
      previewVariants({
        template: "t",
        base: { a: 1 },
        axes: {},
        render: () => RENDERED,
      }),
    ).toEqual([{ name: "default", input: { a: 1 } }]);
  });
});

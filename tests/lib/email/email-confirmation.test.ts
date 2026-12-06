import { describe, expect, it } from "vitest";
import {
  emailConfirmationPreviews,
  renderEmailConfirmation,
} from "@/lib/email/email-confirmation";
import { previewVariants } from "@/lib/email/previews";

const INPUT = {
  firstName: "János",
  confirmUrl: "https://backstage.bsstudio.hu/email-change/abc",
  validForMinutes: 60,
};

describe("renderEmailConfirmation", () => {
  it("greets the member and asks them to confirm the address", () => {
    const { subject, html, text } = renderEmailConfirmation(INPUT);
    const flat = text.replace(/\s+/g, " ");

    expect(subject).toBe("Erősítsd meg az új email címed ✉️");
    expect(html).toContain("Szia János");
    expect(flat).toContain("mostantól ez legyen az email címed");
    expect(flat).toContain("a régi címed marad érvényben");
  });

  it("links the confirmation page and says how long the link works", () => {
    const { html, text } = renderEmailConfirmation({
      ...INPUT,
      validForMinutes: 30,
    });

    expect(html).toContain(
      'href="https://backstage.bsstudio.hu/email-change/abc"',
    );
    expect(text).toContain("https://backstage.bsstudio.hu/email-change/abc");
    expect(text).toContain("A link 30 percig érvényes");
  });

  it("tells a recipient who did not ask that nothing changes", () => {
    const flat = renderEmailConfirmation(INPUT).text.replace(/\s+/g, " ");

    expect(flat).toContain(
      "Ha nem te kérted, nincs teendőd: a címed nem változik.",
    );
  });
});

describe("emailConfirmationPreviews", () => {
  it("renders a single variant, since nothing in the letter is conditional", () => {
    expect(previewVariants(emailConfirmationPreviews)).toEqual([
      { name: "default", input: emailConfirmationPreviews.base },
    ]);
  });
});

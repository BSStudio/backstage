import { describe, expect, it } from "vitest";
import {
  emailChangedPreviews,
  renderEmailChanged,
} from "@/lib/email/email-changed";
import { previewVariants } from "@/lib/email/previews";

const INPUT = { firstName: "János", email: "janos.uj@example.hu" };

describe("renderEmailChanged", () => {
  it("names the new address", () => {
    const { subject, html, text } = renderEmailChanged(INPUT);
    const flat = text.replace(/\s+/g, " ");

    expect(subject).toBe("Megváltozott az email címed 🔔");
    expect(html).toContain("Szia János");
    expect(html).toContain("janos.uj@example.hu");
    expect(flat).toContain("mostantól ez szerepel: janos.uj@example.hu");
  });

  // The other applications read the address off the login claim.
  it("says the other applications may need a new login", () => {
    const flat = renderEmailChanged(INPUT).text.replace(/\s+/g, " ");

    expect(flat).toContain("kijelentkezel, majd újra belépsz");
  });

  it("tells a member who did not ask for it to reply", () => {
    const flat = renderEmailChanged(INPUT).text.replace(/\s+/g, " ");

    expect(flat).toContain("Nem te voltál? Válaszolj erre a levélre");
  });
});

describe("emailChangedPreviews", () => {
  it("renders a single variant, since nothing in the letter is conditional", () => {
    expect(previewVariants(emailChangedPreviews)).toEqual([
      { name: "default", input: emailChangedPreviews.base },
    ]);
  });
});

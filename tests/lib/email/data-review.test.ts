import { describe, expect, it } from "vitest";
import {
  dataReviewEmailPreviews,
  renderDataReviewEmail,
} from "@/lib/email/data-review";
import { previewVariants } from "@/lib/email/previews";

const INPUT = {
  firstName: "János",
  portalUrl: "https://backstage.bsstudio.hu",
};

describe("renderDataReviewEmail", () => {
  it("greets the member and asks them to confirm their data", () => {
    const { subject, html, text } = renderDataReviewEmail(INPUT);
    const flat = text.replace(/\s+/g, " ");

    expect(subject).toBe("Naprakészek az adataid? 📋");
    expect(html).toContain("Szia János");
    expect(flat).toContain("Szia János");
    expect(flat).toContain(
      "Szeretnénk megkérni, hogy nézd át az adataidat a Backstage-en.",
    );
    expect(flat).toContain("egy kattintással megerősítheted");
  });

  it("links the portal it was told about", () => {
    const { html, text } = renderDataReviewEmail({
      ...INPUT,
      portalUrl: "https://portal.example.hu",
    });

    expect(html).toContain('href="https://portal.example.hu"');
    expect(text).toContain("https://portal.example.hu");
  });

  it("closes by offering help by reply", () => {
    const flat = renderDataReviewEmail(INPUT).text.replace(/\s+/g, " ");

    expect(flat).toContain(
      "Ha elakadnál, keress minket bátran, erre a levélre is válaszolhatsz.",
    );
  });
});

describe("dataReviewEmailPreviews", () => {
  it("renders a single variant, since nothing in the letter is conditional", () => {
    expect(previewVariants(dataReviewEmailPreviews)).toEqual([
      { name: "default", input: dataReviewEmailPreviews.base },
    ]);
  });
});

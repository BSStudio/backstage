/** @jsxImportSource preact */
import type { ComponentChildren } from "preact";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import {
  Callout,
  Catalogue,
  type CatalogueEntry,
  EmailDocument,
  InfoBox,
  Link,
  MailLink,
  Prose,
  renderEmail,
  Section,
  Sections,
} from "@/lib/email/components";

const ENTRY: CatalogueEntry = {
  icon: "🌐",
  name: "BSS Web",
  url: "https://bsstudio.hu",
};

function letter(body: ComponentChildren) {
  return renderEmail({
    subject: "Tárgy",
    document: (
      <EmailDocument
        title="Tárgy"
        preheader="PREHEADER-XYZ"
        heroEmoji="🎬"
        heading="Szia"
      >
        <Prose>{body}</Prose>
      </EmailDocument>
    ),
  });
}

describe("renderEmail", () => {
  it("prefixes the doctype and passes the subject through", () => {
    const { subject, html } = letter(<p>Törzs</p>);

    expect(subject).toBe("Tárgy");
    expect(html.startsWith("<!DOCTYPE html>\n<html")).toBe(true);
  });

  it("generates the text part from the same document", () => {
    expect(letter(<p>Törzs</p>).text).toContain("Törzs");
  });

  it("leaves the preheader out of the text part", () => {
    const { html, text } = letter(<p>Törzs</p>);

    expect(html).toContain("PREHEADER-XYZ");
    expect(text).not.toContain("PREHEADER-XYZ");
  });

  it("leaves images out of the text part", () => {
    const { text } = letter(<p>Törzs</p>);

    expect(text).not.toContain("Simonyi");
    expect(text).not.toContain(".svg");
  });

  it("prints a link whose text is its URL once", () => {
    const { text } = letter(
      <Link href="https://wiki.example.hu">https://wiki.example.hu</Link>,
    );

    expect(text.split("https://wiki.example.hu")).toHaveLength(2);
  });

  it("puts a section's title and body on lines of their own", () => {
    const { text } = renderEmail({
      subject: "Tárgy",
      document: (
        <Sections>
          <Section title="🔑 Fiók">Törzs</Section>
          <Section title="💬 Chat">Más</Section>
        </Sections>
      ),
    });

    expect(text.split("\n")).toEqual(
      expect.arrayContaining(["🔑 Fiók", "Törzs", "💬 Chat", "Más"]),
    );
  });

  it("puts side-by-side catalogue entries on lines of their own", () => {
    const { text } = renderEmail({
      subject: "Tárgy",
      document: (
        <Catalogue
          title="Linkek"
          entries={[
            ENTRY,
            { ...ENTRY, name: "Wiki", url: "https://wiki.bsstudio.hu" },
          ]}
        />
      ),
    });
    const lines = text.split("\n");

    expect(lines.some((line) => line.startsWith("🌐 BSS Web:"))).toBe(true);
    expect(lines.some((line) => line.startsWith("🌐 Wiki:"))).toBe(true);
  });

  it("keeps the URL of a link with other text", () => {
    const { text } = letter(<Link href="https://wiki.example.hu">Wiki</Link>);

    expect(text).toContain("Wiki");
    expect(text).toContain("https://wiki.example.hu");
  });
});

describe("MailLink", () => {
  it("links the address to a new message", () => {
    expect(render(<MailLink address="bss@example.hu" />)).toContain(
      'href="mailto:bss@example.hu"',
    );
  });
});

describe("InfoBox", () => {
  it("sits on a line of its own under the section body", () => {
    const { text } = renderEmail({
      subject: "Tárgy",
      document: (
        <Sections>
          <Section title="🔑 Fiók">
            Törzs<InfoBox>Felhasználónév: jkovacs</InfoBox>
          </Section>
        </Sections>
      ),
    });

    expect(text.split("\n")).toEqual(
      expect.arrayContaining(["Törzs", "Felhasználónév: jkovacs"]),
    );
  });
});

describe("Callout", () => {
  it("prints its call to action with the URL", () => {
    const { text } = renderEmail({
      subject: "Tárgy",
      document: (
        <Callout
          title="🤯 Sok az infó?"
          body="Gyorstalpaló."
          cta={{ label: "Jelentkezem →", url: "https://bsstudio.hu/s/it" }}
        />
      ),
    });

    expect(text).toContain("🤯 Sok az infó?");
    expect(text).toContain("Jelentkezem → [https://bsstudio.hu/s/it]");
  });
});

describe("Catalogue", () => {
  it("lays entries out two to a row", () => {
    const html = render(
      <Catalogue
        title="Linkek"
        entries={[ENTRY, { ...ENTRY, url: "https://wiki.bsstudio.hu" }]}
      />,
    );

    expect(html.match(/<td width="50%"/g)).toHaveLength(2);
    expect(html).toContain("bsstudio.hu");
    expect(html).toContain("wiki.bsstudio.hu");
  });

  it("keeps a trailing entry half-width instead of stretched", () => {
    const html = render(<Catalogue title="Linkek" entries={[ENTRY]} />);

    expect(html).toContain('<td width="50%"></td>');
  });
});

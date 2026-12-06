/** @jsxImportSource preact */
// biome-ignore-all lint/style/noHeadElement: the gallery is a standalone file, not a Next page
import "dotenv/config";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { render } from "preact-render-to-string";
import type { RenderedEmail } from "../lib/email/components";
import { dataReviewEmailPreviews } from "../lib/email/data-review";
import { emailChangedPreviews } from "../lib/email/email-changed";
import { emailConfirmationPreviews } from "../lib/email/email-confirmation";
import type { EmailPreviews } from "../lib/email/previews";
import { previewVariants } from "../lib/email/previews";
import { isEmailConfigured, sendEmail } from "../lib/email/smtp";
import { welcomeEmailPreviews } from "../lib/email/welcome";
import { done, fail, info, step } from "./utils";

const OUTPUT_DIR = ".email-preview";

// One entry per letter the app can send.
const TEMPLATES: EmailPreviews<unknown>[] = [
  welcomeEmailPreviews,
  dataReviewEmailPreviews,
  emailConfirmationPreviews,
  emailChangedPreviews,
];

interface RenderedVariant {
  name: string;
  slug: string;
  email: RenderedEmail;
}

interface RenderedTemplate {
  template: string;
  variants: RenderedVariant[];
}

function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function readArgs() {
  try {
    const { positionals, values } = parseArgs({
      allowPositionals: true,
      options: { variant: { type: "string" }, send: { type: "string" } },
    });
    return {
      template: positionals[0],
      variant: values.variant,
      recipient: values.send,
    };
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}

function pickTemplates(name: string | undefined): EmailPreviews<unknown>[] {
  if (name === undefined) return TEMPLATES;
  const template = TEMPLATES.find((entry) => entry.template === name);
  if (!template) {
    const names = TEMPLATES.map((entry) => entry.template).join(", ");
    fail(`Unknown template "${name}" — try one of: ${names}`);
  }
  return [template];
}

function renderTemplates(
  templates: EmailPreviews<unknown>[],
  variant: string | undefined,
): RenderedTemplate[] {
  const rendered = templates.map((previews) => ({
    template: previews.template,
    variants: previewVariants(previews)
      .map(({ name, input }) => ({ name, slug: slugify(name), input }))
      .filter(
        ({ name, slug }) =>
          variant === undefined || variant === name || variant === slug,
      )
      .map(({ name, slug, input }) => ({
        name,
        slug,
        email: previews.render(input),
      })),
  }));

  if (rendered.every(({ variants }) => variants.length === 0)) {
    const slugs = templates.flatMap((previews) =>
      previewVariants(previews).map(({ name }) => slugify(name)),
    );
    fail(`Unknown variant "${variant}" — try one of: ${slugs.join(", ")}`);
  }
  return rendered.filter(({ variants }) => variants.length > 0);
}

function Gallery({ templates }: { templates: RenderedTemplate[] }) {
  return (
    <html lang="hu">
      <head>
        <meta charset="utf-8" />
        <title>Levelek előnézete</title>
      </head>
      <body style={{ fontFamily: "system-ui, sans-serif", margin: "24px" }}>
        {templates.map(({ template, variants }) => (
          <section key={template}>
            <h1>{template}</h1>
            {variants.map(({ name, slug, email }) => (
              <article key={slug} style={{ marginBottom: "48px" }}>
                <h2 style={{ marginBottom: "4px" }}>{name}</h2>
                <p style={{ marginTop: 0, color: "#555" }}>
                  {email.subject} ·{" "}
                  <a href={`${template}/${slug}.html`}>HTML</a> ·{" "}
                  <a href={`${template}/${slug}.txt`}>szöveg</a>
                </p>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "24px",
                    alignItems: "flex-start",
                  }}
                >
                  <iframe
                    title={name}
                    srcdoc={email.html}
                    width="600"
                    height="1000"
                    style={{ border: "1px solid #ddd", flexShrink: 0 }}
                  />
                  <pre
                    style={{
                      flex: 1,
                      margin: 0,
                      height: "1000px",
                      overflow: "auto",
                      whiteSpace: "pre",
                      padding: "12px",
                      border: "1px solid #ddd",
                      background: "#fafafa",
                    }}
                  >
                    {email.text}
                  </pre>
                </div>
              </article>
            ))}
          </section>
        ))}
      </body>
    </html>
  );
}

function writePreviews(templates: RenderedTemplate[]): string {
  rmSync(OUTPUT_DIR, { recursive: true, force: true });

  for (const { template, variants } of templates) {
    step(`Rendering the ${template} letter`);
    mkdirSync(join(OUTPUT_DIR, template), { recursive: true });
    for (const { name, slug, email } of variants) {
      const base = join(OUTPUT_DIR, template, slug);
      writeFileSync(`${base}.html`, email.html, "utf8");
      writeFileSync(
        `${base}.txt`,
        `Subject: ${email.subject}\n\n${email.text}`,
        "utf8",
      );
      info(`${name} → ${base}.{html,txt}`);
    }
  }

  const index = join(OUTPUT_DIR, "index.html");
  writeFileSync(
    index,
    `<!DOCTYPE html>\n${render(<Gallery templates={templates} />)}`,
    "utf8",
  );
  return index;
}

async function send(templates: RenderedTemplate[], recipient: string) {
  if (!isEmailConfigured()) {
    fail("SMTP_HOST or SMTP_FROM is not set — see .env.example.");
  }

  // A browser shows what we generated; only a client shows what the relay made of it.
  for (const { variants } of templates) {
    for (const { name, email } of variants) {
      step(`Sending ${name} to ${recipient}`);
      try {
        const result = await sendEmail({
          to: recipient,
          subject: `[${name}] ${email.subject}`,
          html: email.html,
          text: email.text,
        });
        info(`${result.response ?? "sent"} (${result.messageId})`);
      } catch (error) {
        fail(error instanceof Error ? error.message : String(error));
      }
    }
  }
}

async function main() {
  const { template, variant, recipient } = readArgs();
  const templates = renderTemplates(pickTemplates(template), variant);
  const index = writePreviews(templates);

  if (!recipient) {
    return done(
      `Open ${pathToFileURL(resolve(index)).href} — pass --send <address> to put them through the real relay.`,
    );
  }
  await send(templates, recipient);
  done("Sent.");
}

main();

/** @jsxImportSource preact */
import {
  Callout,
  Closing,
  EmailDocument,
  Prose,
  type RenderedEmail,
  renderEmail,
} from "./components";
import type { EmailPreviews } from "./previews";

const SUBJECT = "Naprakészek az adataid? 📋";
const PREHEADER =
  "Lépj be a Backstage-re, és erősítsd meg, hogy minden adatod stimmel.";

export interface DataReviewEmailInput {
  firstName: string;
  portalUrl: string;
}

export function renderDataReviewEmail(
  input: DataReviewEmailInput,
): RenderedEmail {
  return renderEmail({
    subject: SUBJECT,
    document: <DataReviewEmail {...input} />,
  });
}

export const dataReviewEmailPreviews: EmailPreviews<DataReviewEmailInput> = {
  template: "data-review",
  base: { firstName: "János", portalUrl: "https://backstage.example.hu" },
  axes: {},
  render: renderDataReviewEmail,
};

function DataReviewEmail({ firstName, portalUrl }: DataReviewEmailInput) {
  return (
    <EmailDocument
      title={SUBJECT}
      preheader={PREHEADER}
      heroEmoji="📋"
      heading="Adategyeztetés"
    >
      <Prose>
        <p style={{ marginTop: 0, fontSize: "18px" }}>
          <strong>Szia {firstName}!</strong>
        </p>
        <p>
          Szeretnénk megkérni, hogy nézd át az adataidat a Backstage-en. Lépj
          be, és erősítsd meg, hogy naprakészek. Ha valami időközben
          megváltozott, frissítsd.
        </p>
        <p style={{ marginBottom: 0 }}>
          Ezekből az adatokból dolgozik a stúdió többi rendszere is, ezért
          fontos, hogy pontosak legyenek.
        </p>
      </Prose>

      <Callout
        title="⏱️ Két perc az egész"
        body="Belépés után a Backstage megmutatja az adataidat. Ha minden stimmel, egy kattintással megerősítheted."
        cta={{ label: "Adataim átnézése →", url: portalUrl }}
      />

      <Closing>
        Ha elakadnál, keress minket bátran, erre a levélre is válaszolhatsz.
      </Closing>
    </EmailDocument>
  );
}

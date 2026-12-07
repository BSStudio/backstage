/** @jsxImportSource preact */
import {
  Closing,
  EmailDocument,
  InfoBox,
  Prose,
  type RenderedEmail,
  renderEmail,
} from "./components";
import type { EmailPreviews } from "./previews";

const SUBJECT = "Megváltozott az email címed 🔔";
const PREHEADER = "A Backstage-en mostantól az új címed szerepel.";

export interface EmailChangedInput {
  firstName: string;
  /** The address the member moved to; the letter goes to the one they left. */
  email: string;
}

export function renderEmailChanged(input: EmailChangedInput): RenderedEmail {
  return renderEmail({
    subject: SUBJECT,
    document: <EmailChanged {...input} />,
  });
}

export const emailChangedPreviews: EmailPreviews<EmailChangedInput> = {
  template: "email-changed",
  base: { firstName: "János", email: "janos.kovacs@example.hu" },
  axes: {},
  render: renderEmailChanged,
};

function EmailChanged({ firstName, email }: EmailChangedInput) {
  return (
    <EmailDocument
      title={SUBJECT}
      preheader={PREHEADER}
      heroEmoji="🔔"
      heading="Email cím módosítva"
    >
      <Prose>
        <p style={{ marginTop: 0, fontSize: "18px" }}>
          <strong>Szia {firstName}!</strong>
        </p>
        <p>
          Megerősítetted az új email címedet, így a Backstage-en mostantól ez
          szerepel: <strong>{email}</strong>
        </p>
        <p style={{ marginBottom: 0 }}>
          A stúdió többi rendszere is megkapja az új címedet, de lehet, hogy
          csak azután látod ott, hogy{" "}
          <strong>kijelentkezel, majd újra belépsz</strong>.
        </p>
        <InfoBox>
          Nem te voltál? Válaszolj erre a levélre, és segítünk visszaállítani a
          régi címedet.
        </InfoBox>
      </Prose>

      <Closing>Ezt a levelet a korábbi címedre küldtük.</Closing>
    </EmailDocument>
  );
}

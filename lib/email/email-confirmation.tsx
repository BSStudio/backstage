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

const SUBJECT = "Erősítsd meg az új email címed ✉️";
const PREHEADER = "Egy kattintás, és a Backstage ezt a címet használja.";

export interface EmailConfirmationInput {
  firstName: string;
  confirmUrl: string;
  validForMinutes: number;
}

export function renderEmailConfirmation(
  input: EmailConfirmationInput,
): RenderedEmail {
  return renderEmail({
    subject: SUBJECT,
    document: <EmailConfirmation {...input} />,
  });
}

export const emailConfirmationPreviews: EmailPreviews<EmailConfirmationInput> =
  {
    template: "email-confirmation",
    base: {
      firstName: "János",
      confirmUrl: "https://backstage.example.hu/email-change/token",
      validForMinutes: 60,
    },
    axes: {},
    render: renderEmailConfirmation,
  };

function EmailConfirmation({
  firstName,
  confirmUrl,
  validForMinutes,
}: EmailConfirmationInput) {
  return (
    <EmailDocument
      title={SUBJECT}
      preheader={PREHEADER}
      heroEmoji="✉️"
      heading="Új email cím"
    >
      <Prose>
        <p style={{ marginTop: 0, fontSize: "18px" }}>
          <strong>Szia {firstName}!</strong>
        </p>
        <p>
          Azt kérted, hogy a Backstage-en mostantól ez legyen az email címed. Az
          alábbi gombbal erősítsd meg, hogy tényleg a tiéd.
        </p>
        <p style={{ marginBottom: 0 }}>
          Amíg ezt nem teszed meg, a régi címed marad érvényben.
        </p>
      </Prose>

      <Callout
        title={`⏳ A link ${validForMinutes} percig érvényes`}
        body="Belépés után még egyszer rákérdezünk, hogy biztosan módosítod-e. Ha addigra lejár, a profilodon kérhetsz újat."
        cta={{ label: "Cím megerősítése →", url: confirmUrl }}
      />

      <Closing>
        Ha nem te kérted, nincs teendőd: a címed nem változik. Ha kérdésed van,
        erre a levélre is válaszolhatsz.
      </Closing>
    </EmailDocument>
  );
}

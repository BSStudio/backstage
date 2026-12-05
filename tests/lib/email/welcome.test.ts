import { describe, expect, it } from "vitest";
import { previewVariants } from "@/lib/email/previews";
import {
  renderWelcomeEmail,
  type WelcomeEmailInput,
  welcomeEmailPreviews,
} from "@/lib/email/welcome";

const INPUT: WelcomeEmailInput = {
  firstName: "János",
  username: "jkovacs",
  portalUrl: "https://backstage.bsstudio.hu",
  loginUrl: "https://login.bsstudio.hu",
  mailingListAddress: "bss@simonyi.bme.hu",
  workstationLogin: true,
};

function render(overrides: Partial<WelcomeEmailInput> = {}) {
  return renderWelcomeEmail({ ...INPUT, ...overrides });
}

describe("renderWelcomeEmail", () => {
  it("greets the member and names the username they sign in with", () => {
    const { subject, html, text } = render();

    expect(subject).toBe("Üdvözlet a stúdióban! 🎥");
    for (const body of [html, text]) {
      expect(body).toContain("Szia János");
      expect(body).toContain("jkovacs");
      expect(body).toContain("elvégezted a tanfolyamot");
      expect(body).toContain("elfelejtett jelszó");
    }
  });

  it("links the portal and the Authentik instance it was told about", () => {
    const { html, text } = render({
      portalUrl: "https://portal.example.hu",
      loginUrl: "https://auth.example.hu",
    });

    expect(html).toContain('href="https://portal.example.hu"');
    expect(html).toContain('href="https://auth.example.hu"');
    expect(text).toContain("https://portal.example.hu");
    expect(text).toContain("https://auth.example.hu");
  });

  it("names the mailing list the member was added to", () => {
    const { html, text } = render();

    expect(html).toContain("BSS levelezőlista");
    expect(html).toContain('href="mailto:bss@simonyi.bme.hu"');
    expect(text).toContain("bss@simonyi.bme.hu");
  });

  it("drops the mailing list section when there is no list", () => {
    const { html, text } = render({ mailingListAddress: null });

    expect(html).not.toContain("levelezőlista");
    expect(text).not.toContain("Felkerültél a listára");
    expect(html).toContain("Szia János");
  });

  it("says the same account opens the workstations when AD is configured", () => {
    const sentence =
      "Ugyanezzel a felhasználónévvel és jelszóval léphetsz be a stúdió vágógépeire is.";
    const { html, text } = render();

    expect(html).toContain(sentence);
    // The text part wraps at 80 columns.
    expect(text.replace(/\s+/g, " ")).toContain(sentence);
  });

  it("keeps quiet about the workstations without AD", () => {
    const { html, text } = render({ workstationLogin: false });

    expect(html).not.toContain("vágógépeire");
    expect(text).not.toContain("vágógépeire");
  });

  it("points the gyorstalpaló at the short link", () => {
    const { html, text } = render();

    expect(html).toContain('href="https://bsstudio.hu/s/it-gyorstalpalo"');
    expect(text).toContain("https://bsstudio.hu/s/it-gyorstalpalo");
    expect(html).not.toContain("xoyondo");
  });

  it("sends the member to their profile on Backstage instead of a form", () => {
    const { text } = render();

    expect(text).toContain("Adataid a Backstage-en");
    expect(text).toContain(
      "Lépj be, nézd át a profilodat, és töltsd ki, ami hiányzik!",
    );
    expect(text).not.toContain("szólhatsz");
    expect(text).not.toContain("forms.gle");
  });

  it("names one account that opens every internal application", () => {
    const { html, text } = render();
    const flat = text.replace(/\s+/g, " ");

    expect(html).toContain("Regisztráció és IT fiók<");
    expect(flat).toContain(
      "Ezzel érheted el a stúdió összes belső alkalmazását.",
    );
    expect(flat).not.toContain("Plankát");
  });

  it("calls Backstage the place to start, holding the members' data", () => {
    const flat = render().text.replace(/\s+/g, " ");

    expect(flat).toContain("A tagok adatait a Backstage-en");
    expect(flat).toContain(
      "Ha nem tudod, hol keress valamit, kezdd itt: a naptár, a szabad vágógépek és minden fontos link egy helyen van.",
    );
    expect(flat).not.toContain("stúdiósok");
  });

  it("sends the member into Mattermost through the studio login", () => {
    const flat = render().text.replace(/\s+/g, " ");

    expect(flat).toContain("Lépj be a „BSS Login” gombbal");
    expect(flat).not.toContain("regisztrálj");
  });

  it("links the Adásweb at its own host", () => {
    const { html } = render();

    expect(html).toContain('href="https://adas.bsstudio.hu"');
    expect(html).not.toContain("adasweb");
  });

  it("closes by offering help on Mattermost or by reply", () => {
    const flat = render().text.replace(/\s+/g, " ");

    expect(flat).toContain(
      "Ha bármivel elakadnál, vagy kérdésed lenne, keress bátran minket vagy a többi stúdióst! Mattermoston mindenkit elérsz, de erre a levélre is válaszolhatsz.",
    );
    expect(flat).not.toContain("elakadásod");
  });

  it("keeps the space after the shared drive's folder name", () => {
    const { html, text } = render();

    expect(html).toContain("Megosztott meghajtók”</i> menüpontja");
    expect(text).toContain("Megosztott meghajtók” menüpontja");
  });

  it("claims no registration on the website", () => {
    expect(render().text).not.toContain("BSS webre");
  });

  // The catalogue is eight entries with the portal, so the grid closes evenly; a shorter
  // list still has to leave the last row half-width.
  it("lays the link collection out two to a row", () => {
    const { html } = render();
    const rows = html.split("Hasznos linkgyűjtemény")[1] ?? "";

    expect(rows).toContain("bsstudio.hu");
    expect(rows).toContain("backstage.bsstudio.hu");
    expect(rows.match(/<td width="50%"/g)?.length).toBe(8);
  });

  it("escapes what the member table supplies, without being asked to", () => {
    const { html } = render({
      firstName: '<script>alert("x")</script>',
      username: "j&kovacs",
    });

    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script>");
    expect(html).toContain("j&amp;kovacs");
  });

  it("styles every rule inline, since a <style> block would be stripped", () => {
    const { html } = render();

    expect(html).not.toContain("<style");
    expect(html).toContain('style="');
  });
});

describe("welcomeEmailPreviews", () => {
  const variants = previewVariants(welcomeEmailPreviews);

  it("covers the mailing list and the workstation line in every combination", () => {
    expect(variants).toHaveLength(4);
    expect(
      new Set(
        variants.map(
          ({ input }) =>
            `${input.mailingListAddress !== null}/${input.workstationLogin}`,
        ),
      ),
    ).toEqual(
      new Set(["true/true", "true/false", "false/true", "false/false"]),
    );
  });

  it.each(variants)("renders the $name variant", ({ input }) => {
    const { subject, html, text } = welcomeEmailPreviews.render(input);

    expect(subject).toBe("Üdvözlet a stúdióban! 🎥");
    expect(html).toContain(input.username);
    expect(text).toContain(input.username);
  });
});

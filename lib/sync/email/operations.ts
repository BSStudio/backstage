import type { PrismaClient } from "@/app/generated/prisma/client";
import { isDataReviewEligible } from "@/lib/data-review";
import { renderDataReviewEmail } from "@/lib/email/data-review";
import { contactAddress, sendEmail } from "@/lib/email/smtp";
import { renderWelcomeEmail } from "@/lib/email/welcome";
import type { OperationHandlers } from "../executor";
import { buildDataReviewEmail, buildWelcomeEmail } from "./payload";

// Read here rather than carried in the payload, so a retry goes to the address the row holds
// now. The username is the exception: nothing stores it, so the payload is its only source.
export const emailHandlers: OperationHandlers = {
  SEND_WELCOME_EMAIL: async (payload, memberId, prisma, jobId) => {
    const member = await prisma.member.findUnique({
      where: { id: memberId },
      select: { firstName: true, email: true, archived: true },
    });
    /* v8 ignore next -- defense in depth; SyncJob.memberId is a required FK */
    if (!member) throw new Error(`Member not found: ${memberId}`);

    if (member.archived) {
      throw new Error("Member is archived; no welcome email is sent");
    }

    const { username } = payload;
    if (typeof username !== "string" || username === "") {
      throw new Error("Welcome email job carries no username");
    }

    // The letter sends the member to set a password, which Authentik refuses while their DN
    // names no AD entry. Rows newer than the letter's own come from later edits.
    const letter = await prisma.syncJob.findUniqueOrThrow({
      where: { id: jobId },
      select: { createdAt: true },
    });
    const unfinished = await prisma.syncJob.count({
      where: {
        memberId,
        target: { in: ["AUTHENTIK", "ACTIVE_DIRECTORY"] },
        status: { notIn: ["SUCCESS", "SKIPPED"] },
        createdAt: { lte: letter.createdAt },
      },
    });
    if (unfinished > 0) {
      throw new Error(
        "Waiting for the member's Authentik and Active Directory jobs to succeed",
      );
    }

    const { subject, html, text } = renderWelcomeEmail(
      buildWelcomeEmail(
        member,
        username,
        await joinedMailingList(prisma, memberId),
      ),
    );

    // Leadership sees what each newcomer was told.
    return sendEmail({
      to: member.email,
      subject,
      html,
      text,
      bcc: contactAddress(),
    });
  },

  SEND_DATA_REVIEW_EMAIL: async (_payload, memberId, prisma) => {
    const member = await prisma.member.findUnique({
      where: { id: memberId },
      select: {
        id: true,
        firstName: true,
        email: true,
        status: true,
        archived: true,
      },
    });
    /* v8 ignore next -- defense in depth; SyncJob.memberId is a required FK */
    if (!member) throw new Error(`Member not found: ${memberId}`);

    if (!isDataReviewEligible(member)) {
      throw new Error("Member is no longer asked to review their data");
    }

    const { subject, html, text } = renderDataReviewEmail(
      buildDataReviewEmail(member),
    );

    return sendEmail({ to: member.email, subject, html, text });
  },
};

async function joinedMailingList(
  prisma: PrismaClient,
  memberId: string,
): Promise<string | null> {
  const address = process.env.GOOGLE_GROUP_EMAIL;
  if (!address) return null;

  const joined = await prisma.syncJob.count({
    where: {
      memberId,
      target: "GOOGLE_GROUP",
      operation: "ADD_TO_GROUP",
      status: "SUCCESS",
      payload: { path: ["groupEmail"], equals: address },
    },
  });
  return joined > 0 ? address : null;
}

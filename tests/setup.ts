import { execSync } from "node:child_process";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from "@testcontainers/postgresql";
import { afterAll, afterEach, beforeAll, vi } from "vitest";
import { PrismaClient } from "@/app/generated/prisma/client";

// The real AD handlers run in tests; AD_* from the shell would point them at a real DC.
for (const name of Object.keys(process.env)) {
  if (name.startsWith("AD_")) delete process.env[name];
}

let container: StartedPostgreSqlContainer;
let prisma: PrismaClient;

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:18-alpine")
    .withEnvironment({
      POSTGRES_INITDB_ARGS: "--locale-provider=icu --icu-locale=hu-HU",
      LC_COLLATE: "hu_HU.utf8",
      LC_CTYPE: "hu_HU.utf8",
    })
    .start();

  const connectionString = container.getConnectionUri();

  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: connectionString },
  });

  const adapter = new PrismaPg({ connectionString });
  prisma = new PrismaClient({ adapter });
});

afterAll(async () => {
  await prisma?.$disconnect();
  await container?.stop();
});

afterEach(async () => {
  // Clean up all test data between tests, respecting FK order
  await prisma.auditLog.deleteMany();
  await prisma.timelineEntry.deleteMany();
  await prisma.leadershipRole.deleteMany();
  await prisma.syncJob.deleteMany();
  await prisma.googleGroupEntry.deleteMany();
  await prisma.cardDAVToken.deleteMany();
  await prisma.emailChangeRequest.deleteMany();
  await prisma.appLink.deleteMany();
  await prisma.shortLink.deleteMany();
  await prisma.computer.deleteMany();
  await prisma.authentikGroup.deleteMany();
  await prisma.member.deleteMany();
});

export function getTestPrisma() {
  return prisma;
}

export function mockPrisma() {
  vi.doMock("@/lib/prisma", () => ({ default: prisma }));
}

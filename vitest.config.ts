import path from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  server: {
    // Absolute, so it skips this checkout's worktrees but not a checkout that is itself one.
    watch: { ignored: [path.join(import.meta.dirname, ".claude/worktrees")] },
  },
  test: {
    environment: "node",
    testTimeout: 30_000,
    hookTimeout: 60_000,
    setupFiles: ["./tests/setup.ts"],
    // A run covers this checkout only; worktrees under .claude/worktrees/ are checkouts of their own.
    exclude: [...configDefaults.exclude, ".claude/worktrees/**"],
    reporters: [
      "default",
      // Has no env guard of its own: it would emit ::error commands locally too.
      ...(process.env.GITHUB_ACTIONS === "true"
        ? (["github-actions"] as const)
        : []),
      ["junit", { outputFile: "test-results/junit.xml" }],
    ],
    coverage: {
      reporter: ["text", "html", "lcov"],
      thresholds: {
        statements: 100,
        branches: 100,
        functions: 100,
        lines: 100,
      },
      include: [
        "app/**/*.ts",
        "lib/**/*.ts",
        "lib/**/*.tsx",
        "types/**/*.ts",
        "instrumentation.ts",
        "proxy.ts",
      ],
      exclude: [
        "app/api/auth/**",
        "app/generated/**",
        "lib/auth.ts",
        "lib/auth-client.ts",
        "lib/prisma.ts",
        "lib/utils.ts",
      ],
    },
  },
});

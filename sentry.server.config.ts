import * as Sentry from "@sentry/nextjs";
import { sentryInitOptions } from "@/lib/observability/sentry";

// Imported by `register()` in instrumentation.ts.
Sentry.init({
  ...sentryInitOptions(),
  // Answers the browser's `tunnel` requests before they reach `proxy.ts`.
  integrations: [Sentry.serveTunnelIntegration()],
});

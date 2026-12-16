import * as Sentry from "@sentry/nextjs";
import { sentryInitOptions } from "@/lib/observability/sentry";

Sentry.init({
  ...sentryInitOptions(),
  // Events go through our own origin, where ad blockers cannot drop them by hostname.
  tunnel: true,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;

import { getConvexProvidersConfig } from "@hexclave/js/convex-auth.config";

export default {
  providers: getConvexProvidersConfig({
    // oxlint-disable-next-line @convex-dev/no-process-env
    projectId: process.env.HEXCLAVE_PROJECT_ID!,
  }),
};

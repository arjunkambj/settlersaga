export const hexclaveClientOptions = {
  tokenStore: "nextjs-cookie",
  urls: {
    default: {
      type: "hosted",
    },
  },
  analytics: process.env.NODE_ENV === "development" ? { enabled: false } : undefined,
} as const;

import { HexclaveClientApp } from "@hexclave/js";

export const hexclaveClientApp = new HexclaveClientApp({
  tokenStore: "cookie",
  urls: {
    default: {
      type: "hosted",
    },
  },
  analytics: process.env.NODE_ENV === "development" ? { enabled: false } : undefined,
});

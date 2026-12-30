import { HexclaveClientApp } from "@hexclave/js";

let clientApp: HexclaveClientApp<true> | undefined;

export function getHexclaveClientApp() {
  clientApp ??= new HexclaveClientApp({
    tokenStore: "cookie",
    urls: {
      default: {
        type: "hosted",
      },
    },
    analytics: process.env.NODE_ENV === "development" ? { enabled: false } : undefined,
  });
  return clientApp;
}

import "server-only";
import { HexclaveServerApp } from "@hexclave/next";

import { hexclaveClientOptions } from "./client";

export const hexclaveServerApp =
  process.env.NEXT_PUBLIC_HEXCLAVE_PROJECT_ID && process.env.HEXCLAVE_SECRET_SERVER_KEY
    ? new HexclaveServerApp(hexclaveClientOptions)
    : null;

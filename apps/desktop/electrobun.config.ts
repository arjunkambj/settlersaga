import type { ElectrobunConfig } from "electrobun";

export default {
  app: {
    name: "SetterSaga",
    identifier: "com.settersaga.desktop",
    version: "0.0.1",
  },
  runtime: {
    exitOnLastWindowClosed: true,
    webUrl: process.env.SETTERSAGA_WEB_URL?.trim() || "http://localhost:3000",
  },
  build: {
    mainProcess: "bun",
    bun: {
      entrypoint: "src/bun/index.ts",
    },
    mac: {
      bundleCEF: true,
      defaultRenderer: "cef",
      icons: ".hutch/icon.iconset",
    },
    linux: {
      bundleCEF: true,
      defaultRenderer: "cef",
    },
    win: {
      bundleCEF: true,
      defaultRenderer: "cef",
    },
  },
  scripts: {
    preBuild: "scripts/prepare-build.ts",
  },
} satisfies ElectrobunConfig;

const webUrl = process.env.SETTERSAGA_WEB_URL?.trim();

if (process.env.ELECTROBUN_BUILD_ENV !== "dev" && !webUrl) {
  console.error(
    "Set SETTERSAGA_WEB_URL to the deployed web app's URL for canary and stable builds.",
  );
  process.exit(1);
}

if (webUrl && (!/^https?:\/\/[^/\\\s]/i.test(webUrl) || !URL.canParse(webUrl))) {
  console.error("SETTERSAGA_WEB_URL must be a full HTTP or HTTPS address.");
  process.exit(1);
}

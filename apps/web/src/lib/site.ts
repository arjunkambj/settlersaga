export const SITE_NAME = "SetterSaga";

export const SITE_ALTERNATE_NAMES = ["Settler Saga", "SettlerSaga", "Setter Saga"];

export const SITE_TITLE = "SetterSaga: Free Online Island Board Game with Friends";

export const SITE_DESCRIPTION =
  "Play SetterSaga free in your browser with friends or bots. Build roads and cities, trade resources and race to win. For 3 to 8 players. No download needed.";

export const SITE_SHARE_IMAGE = {
  alt: "SetterSaga, a free online island board game",
  height: 630,
  url: "/opengraph-image.jpg",
  width: 1200,
};

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000")
).replace(/\/+$/, "");

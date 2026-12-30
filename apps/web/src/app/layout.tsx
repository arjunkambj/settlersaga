import { PLAYER_COUNTS } from "@settersaga/game";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { HexclaveProvider, HexclaveTheme } from "@hexclave/next";
import { hexclaveServerApp } from "@/hexclave/server";
import Providers from "@/components/Providers";
import { fontVariables } from "@/components/app/fonts";
import {
  SITE_ALTERNATE_NAMES,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TITLE,
  SITE_URL,
} from "@/lib/site";

import "./styles.css";

export const metadata: Metadata = {
  applicationName: SITE_NAME,
  description: SITE_DESCRIPTION,
  metadataBase: new URL(SITE_URL),
  openGraph: {
    description: SITE_DESCRIPTION,
    locale: "en_US",
    siteName: SITE_NAME,
    title: SITE_TITLE,
    type: "website",
    url: "/",
  },
  title: {
    default: SITE_TITLE,
    template: `%s · ${SITE_NAME}`,
  },
  twitter: { card: "summary_large_image" },
};

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@id": `${SITE_URL}/#website`,
      "@type": "WebSite",
      alternateName: SITE_ALTERNATE_NAMES,
      name: SITE_NAME,
      url: SITE_URL,
    },
    {
      "@id": `${SITE_URL}/#game`,
      "@type": "VideoGame",
      applicationCategory: "Game",
      description: SITE_DESCRIPTION,
      gamePlatform: "Web browser",
      genre: ["Board game", "Strategy"],
      image: `${SITE_URL}/opengraph-image.jpg`,
      name: SITE_NAME,
      numberOfPlayers: {
        "@type": "QuantitativeValue",
        maxValue: Math.max(...PLAYER_COUNTS),
        minValue: Math.min(...PLAYER_COUNTS),
      },
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      operatingSystem: "Any",
      playMode: ["SinglePlayer", "MultiPlayer"],
      url: SITE_URL,
    },
  ],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "dark",
  themeColor: "#1a4a94",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html className={fontVariables} lang="en">
      <body>
        <script
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
          type="application/ld+json"
        />
        <a className="skip-link" href="#main-content">
          Skip to content
        </a>
        {hexclaveServerApp ? (
          <HexclaveProvider app={hexclaveServerApp}>
            <HexclaveTheme />
            <Providers>{children}</Providers>
          </HexclaveProvider>
        ) : (
          children
        )}
      </body>
    </html>
  );
}

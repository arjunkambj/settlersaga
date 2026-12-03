"use client";

import { ErrorScreen } from "@/components/app/error-screen";
import { fontVariables } from "@/components/app/fonts";

import "./styles.css";

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry(): void;
}) {
  return (
    <html className={fontVariables} lang="en">
      <body>
        <ErrorScreen error={error} retry={retry} />
      </body>
    </html>
  );
}

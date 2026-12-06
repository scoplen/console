// SPDX-License-Identifier: Apache-2.0
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
} from "react-router";
import type { Route } from "./+types/root";
import { applyStoredAppearance, AppearanceProvider } from "./lib/theme";
import { LocaleProvider } from "./lib/locale";
import "./app.css";

applyStoredAppearance();

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="paper" data-scheme="light">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body className="bg-background text-foreground">
        <div id="scoplen-root" className="h-full">
          {children}
        </div>
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return (
    <AppearanceProvider>
      <LocaleProvider>
        <Outlet />
      </LocaleProvider>
    </AppearanceProvider>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Console error";
  let details = "An unexpected error occurred while rendering this view.";

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "Page not found" : `Error ${error.status}`;
    details =
      error.status === 404
        ? "Open / for the Team console, /operator for Operator access, or a setup / team invitation link."
        : error.statusText || details;
  } else if (import.meta.env.DEV && error instanceof Error) {
    details = error.message;
  }

  return (
    <main className="mx-auto flex h-dvh max-w-xl flex-col justify-center gap-4 px-6">
      <h1 className="ui-display text-2xl">{message}</h1>
      <p className="text-sm text-muted-foreground">{details}</p>
      <div>
        <a
          href="/"
          className="ui-control inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          Return to console
        </a>
      </div>
    </main>
  );
}

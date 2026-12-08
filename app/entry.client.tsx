// SPDX-License-Identifier: Apache-2.0
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import "./app.css";
import { getBootEntry } from "./lib/boot-entry";
import { LocaleProvider } from "./lib/locale";
import { hostedTeamBindingConsolePath } from "./lib/protocol/generated/api";
import { applyStoredAppearance, AppearanceProvider } from "./lib/theme";
import BindTeamRoute from "./routes/bind-team";
import JoinTeamRoute from "./routes/join-team";
import OperatorConsoleRoute from "./routes/operator-console";
import SetupConsoleRoute from "./routes/setup-console";
import TeamConsoleRoute from "./routes/team-console";

applyStoredAppearance();
if (window.location.pathname === hostedTeamBindingConsolePath) getBootEntry();

const router = createBrowserRouter([
  { path: "/", Component: TeamConsoleRoute },
  { path: "/join-team", Component: JoinTeamRoute },
  { path: hostedTeamBindingConsolePath, Component: BindTeamRoute },
  { path: "/operator", Component: OperatorConsoleRoute },
  { path: "/setup", Component: SetupConsoleRoute },
]);

const rootElement = document.getElementById("scoplen-root");
if (!rootElement) {
  throw new Error("Scoplen console root element (#scoplen-root) is missing.");
}
rootElement.replaceChildren();

createRoot(rootElement).render(
  <StrictMode>
    <AppearanceProvider>
      <LocaleProvider>
        <RouterProvider router={router} />
      </LocaleProvider>
    </AppearanceProvider>
  </StrictMode>,
);

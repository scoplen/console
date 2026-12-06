// SPDX-License-Identifier: Apache-2.0
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import "./app.css";
import { LocaleProvider } from "./lib/locale";
import { applyStoredAppearance, AppearanceProvider } from "./lib/theme";
import JoinTeamRoute from "./routes/join-team";
import OperatorConsoleRoute from "./routes/operator-console";
import SetupConsoleRoute from "./routes/setup-console";
import TeamConsoleRoute from "./routes/team-console";

applyStoredAppearance();

const router = createBrowserRouter([
  { path: "/", Component: TeamConsoleRoute },
  { path: "/join-team", Component: JoinTeamRoute },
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

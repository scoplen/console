// SPDX-License-Identifier: Apache-2.0
import { index, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("routes/team-console.tsx"),
  route("join-team", "routes/join-team.tsx"),
  route("bind-team", "routes/bind-team.tsx"),
  route("operator", "routes/operator-console.tsx"),
  route("setup", "routes/setup-console.tsx"),
] satisfies RouteConfig;

#!/usr/bin/env node
/**
 * Idempotent wiring script for Fase 1 — Organizações & Equipa
 * Run from the repository root: node wire-team-phase1.mjs
 *
 * Updates:
 *   1. server.ts              -> mounts /api/team with authenticate middleware
 *   2. src/App.tsx            -> routes /team to Team (preserves SellerTeam at /seller-team)
 *   3. src/components/Layout.tsx -> renames /team sidebar item to "Equipa" and unhides it for clinic/services
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function read(rel) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) throw new Error(`Missing file: ${rel}`);
  return { full, text: fs.readFileSync(full, "utf8") };
}

function save(file, next, changed, rel) {
  if (!changed) {
    console.log(`[skip] ${rel} (already wired)`);
    return;
  }
  fs.writeFileSync(file.full, next, "utf8");
  console.log(`[ok]   ${rel}`);
}

// 1. server.ts
{
  const rel = "server.ts";
  const file = read(rel);
  let text = file.text;
  let changed = false;

  if (!text.includes('from "./backend/routes/team.ts"')) {
    const anchor = 'import sellerTeamRoutes from "./backend/routes/sellerTeam.ts";';
    if (!text.includes(anchor)) throw new Error(`Anchor not found in ${rel}: sellerTeamRoutes import`);
    text = text.replace(anchor, `${anchor}\nimport teamRoutes from "./backend/routes/team.ts";`);
    changed = true;
  }

  if (!text.includes('app.use("/api/team"')) {
    const anchor = 'app.use("/api/seller-team", authenticate, sellerTeamRoutes);';
    if (!text.includes(anchor)) throw new Error(`Anchor not found in ${rel}: /api/seller-team mount`);
    text = text.replace(anchor, `${anchor}\n  app.use("/api/team", authenticate, teamRoutes);`);
    changed = true;
  }

  save(file, text, changed, rel);
}

// 2. src/App.tsx
{
  const rel = "src/App.tsx";
  const file = read(rel);
  let text = file.text;
  let changed = false;

  if (!text.includes('const Team = lazy(() => import("./pages/Team"));')) {
    const anchor = 'const SellerTeam = lazy(() => import("./pages/SellerTeam"));';
    if (!text.includes(anchor)) throw new Error(`Anchor not found in ${rel}: SellerTeam lazy import`);
    text = text.replace(anchor, `${anchor}\nconst Team = lazy(() => import("./pages/Team"));`);
    changed = true;
  }

  const oldTeamRoute =
    '            path="/team"\n            element={user ? <Layout user={user} pageTitle="Equipa e tarefas"><SellerTeam key={user.id} accountId={user.id} /></Layout> : <Navigate to="/login" replace />}';
  const newTeamRoute =
    '            path="/team"\n            element={user ? <Layout user={user} pageTitle="Equipa"><Team key={user.id} accountId={user.id} /></Layout> : <Navigate to="/login" replace />}';

  if (text.includes(oldTeamRoute)) {
    text = text.replace(oldTeamRoute, newTeamRoute);
    changed = true;
  }

  if (!text.includes('path="/seller-team"')) {
    const routeAnchor = '          <Route\n            path="/seller"';
    if (text.includes(routeAnchor)) {
      const sellerTeamRoute = `          <Route
            path="/seller-team"
            element={user ? <Layout user={user} pageTitle="Equipa e tarefas"><SellerTeam key={user.id} accountId={user.id} /></Layout> : <Navigate to="/login" replace />}
          />\n`;
      text = text.replace(routeAnchor, `${sellerTeamRoute}${routeAnchor}`);
      changed = true;
    }
  }

  save(file, text, changed, rel);
}

// 3. src/components/Layout.tsx
{
  const rel = "src/components/Layout.tsx";
  const file = read(rel);
  let text = file.text;
  let changed = false;

  const oldNav = '{ name: "Equipa e tarefas", path: "/team", icon: Users2 }';
  const newNav = '{ name: "Equipa", path: "/team", icon: Users2 }';
  if (text.includes(oldNav)) {
    text = text.replace(oldNav, newNav);
    changed = true;
  }

  // Keep /team visible across clinic & services niches too
  for (const line of [
    'clinic: new Set(["/seller", "/orders", "/team", "/groups"]),',
    'services: new Set(["/seller", "/orders", "/team", "/groups"]),',
  ]) {
    if (text.includes(line)) {
      text = text.replace(line, line.replace('"/team", ', ""));
      changed = true;
    }
  }

  save(file, text, changed, rel);
}

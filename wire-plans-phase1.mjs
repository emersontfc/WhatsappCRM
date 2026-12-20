import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function patchFile(relativePath, transform) {
  const filePath = path.join(root, relativePath);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Ficheiro não encontrado: ${relativePath}`);
  }
  const original = fs.readFileSync(filePath, "utf8");
  const updated = transform(original);
  if (updated === original) {
    console.log(`[skip] ${relativePath} (já estava ligado)`);
    return;
  }
  fs.writeFileSync(filePath, updated, "utf8");
  console.log(`[ok]   ${relativePath} atualizado`);
}

// 1. server.ts: import and mount /api/plans with authenticate
patchFile("server.ts", (src) => {
  let out = src;

  const importLine = 'import plansRoutes from "./backend/routes/plans.ts";';
  if (!out.includes(importLine)) {
    const anchor = 'import teamRoutes from "./backend/routes/team.ts";';
    if (!out.includes(anchor)) {
      throw new Error("Âncora de import não encontrada em server.ts");
    }
    out = out.replace(anchor, `${anchor}\n${importLine}`);
  }

  const mountLine = 'app.use("/api/plans", authenticate, plansRoutes);';
  if (!out.includes(mountLine)) {
    const anchor = 'app.use("/api/team", authenticate, teamRoutes);';
    if (!out.includes(anchor)) {
      throw new Error("Âncora app.use('/api/team') não encontrada em server.ts");
    }
    out = out.replace(anchor, `${anchor}\n  ${mountLine}`);
  }

  return out;
});

// 2. src/App.tsx: lazy import and /plans route
patchFile("src/App.tsx", (src) => {
  let out = src;

  const importLine = 'const Plans = lazy(() => import("./pages/Plans"));';
  if (!out.includes(importLine)) {
    const anchor = 'const Team = lazy(() => import("./pages/Team"));';
    if (!out.includes(anchor)) {
      throw new Error("Âncora de import Team não encontrada em src/App.tsx");
    }
    out = out.replace(anchor, `${anchor}\n${importLine}`);
  }

  if (!out.includes('path="/plans"')) {
    const anchor = `          <Route
            path="/team"
            element={user ? <Layout user={user} pageTitle="Equipa"><Team key={user.id} accountId={user.id} /></Layout> : <Navigate to="/login" replace />}
          />`;
    const addition = `${anchor}
          <Route
            path="/plans"
            element={user ? <Layout user={user} pageTitle="Planos e limites"><Plans key={user.id} accountId={user.id} /></Layout> : <Navigate to="/login" replace />}
          />`;
    if (!out.includes(anchor)) {
      throw new Error("Âncora da rota /team não encontrada em src/App.tsx");
    }
    out = out.replace(anchor, addition);
  }

  return out;
});

// 3. src/components/Layout.tsx: add Planos link under Sistema
patchFile("src/components/Layout.tsx", (src) => {
  if (src.includes('path: "/plans"')) {
    return src;
  }
  const anchor = '{ name: "Configurações", path: "/settings", icon: Settings },';
  if (!src.includes(anchor)) {
    throw new Error("Âncora 'Configurações' não encontrada em src/components/Layout.tsx");
  }
  return src.replace(
    anchor,
    `{ name: "Planos", path: "/plans", icon: CreditCard },\n        ${anchor}`,
  );
});

console.log("Fase 1 (Planos & Limites) ligada com sucesso.");

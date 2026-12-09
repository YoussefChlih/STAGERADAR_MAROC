import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";
// Exercise the real SDK and UI against controlled auth responses.
process.env.VITE_SUPABASE_URL = "https://test.supabase.co";
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
const server = await createServer({
  server: { host: "127.0.0.1", port: 0 },
  logLevel: "error",
});
await server.listen();
let browser;
try {
  browser = await chromium.launch(
    process.env.PLAYWRIGHT_CHANNEL
      ? { channel: process.env.PLAYWRIGHT_CHANNEL }
      : {},
  );
  const page = await browser.newPage();
  const user = {
    id: "11111111-1111-4111-8111-111111111111",
    aud: "authenticated",
    role: "authenticated",
    email: "student@example.test",
    app_metadata: {},
    user_metadata: {},
    created_at: new Date().toISOString(),
  };
  let allowLogin = false;
  await page.route("https://test.supabase.co/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    let body = [],
      status = 200;
    if (path.endsWith("/signup")) body = user;
    else if (path.endsWith("/token")) {
      if (allowLogin) {
        const part = (x) =>
          Buffer.from(JSON.stringify(x)).toString("base64url");
        const now = Math.floor(Date.now() / 1000);
        body = {
          access_token:
            part({ alg: "HS256", typ: "JWT" }) +
            "." +
            part({ sub: user.id, role: user.role, exp: now + 3600, iat: now }) +
            ".c2ln",
          token_type: "bearer",
          refresh_token: "test-refresh",
          expires_in: 3600,
          user,
        };
      } else {
        status = 400;
        body = {
          error_code: "invalid_credentials",
          message: "Invalid login credentials",
        };
      }
    } else if (path.endsWith("/user")) body = user;
    else if (path.endsWith("/logout")) body = {};
    await route.fulfill({ status, json: body });
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.getByRole("button", { name: /Nouveau/ }).click();
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page.getByLabel("Mot de passe").fill("test-password");
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("status").filter({ hasText: "confirmer" }).waitFor();
  await page.getByRole("button", { name: /Déjà inscrit/ }).click();
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Invalid login credentials" })
    .waitFor();
  allowLogin = true;
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.getByLabel(/CV au format PDF/).waitFor();
  await page.reload();
  await page.getByLabel(/CV au format PDF/).waitFor();
  await page.getByRole("button", { name: "Quitter" }).click();
  await page.getByRole("button", { name: /Explorer/ }).click();
  for (const [name, value] of Object.entries({
    university: "U",
    field: "Commerce international",
    degree: "Master",
    skills: "Excel",
    roles: "Commerce",
    locations: "Casablanca",
  }))
    await page.locator("[name=" + name + "]").fill(value);
  await page.getByRole("button", { name: /Voir mes recommandations/ }).click();
  await page
    .getByRole("button", { name: "Enregistrer", exact: true })
    .first()
    .click();
  await page.reload();
  await page.getByRole("button", { name: /Explorer/ }).click();
  await page.getByRole("button", { name: "Enregistrées (1)" }).click();
  await page.getByRole("heading", { name: "Commerce international" }).waitFor();
  await page.getByRole("button", { name: "Retirer des favoris" }).click();
  await page.getByText("Vos offres enregistrées apparaîtront ici.").waitFor();
  assert.equal(
    await page.locator("button[aria-pressed=true]").textContent(),
    "Enregistrées (0)",
  );
  console.log(
    "PASS mocked signup, rejected and accepted login, restored session, logout, demo bookmarks across reload and removal.",
  );
} finally {
  await browser?.close();
  await server.close();
}

import { defineConfig, loadEnv } from "vite";
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  for (const name of Object.keys(env))
    if (!["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY"].includes(name) && !name.startsWith("VITE_VERCEL_GIT_"))
      throw Error("Unexpected public environment variable: " + name);
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = env;
  if (
    Boolean(url) !== Boolean(key) ||
    (!url && process.env.VERCEL_ENV === "production")
  )
    throw Error("Set both Supabase public variables.");
  if (url) {
    const endpoint = new URL(url);
    if (
      endpoint.protocol !== "https:" &&
      !["localhost", "127.0.0.1"].includes(endpoint.hostname)
    )
      throw Error("Use an HTTPS Supabase URL.");
    if (!/^sb_publishable_[\w-]+$/.test(key))
      throw Error("Use the sb_publishable_ key from Supabase.");
  }
  return { envPrefix: "VITE_SUPABASE_" };
});


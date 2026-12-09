import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { User } from "@supabase/supabase-js";
import { db, data, errorText } from "./client";
import { Workspace } from "./Workspace";
import "./style.css";
function App() {
  const [user, identify] = useState<User | null>(null),
    [demo, preview] = useState(false),
    [signup, register] = useState(false),
    [message, notify] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    if (!db) return;
    const {
      data: { subscription },
    } = db.auth.onAuthStateChange((_, s) => identify(s?.user || null));
    return () => subscription.unsubscribe();
  }, []);
  async function auth(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    lock(true);
    notify("");
    try {
      if (!db) throw Error("Supabase indisponible");
      const credentials = {
        email: String(f.get("email")).trim(),
        password: String(f.get("password")),
      };
      if (signup) {
        const session = data(await db.auth.signUp(credentials));
        if (!session.session)
          notify("Consultez votre messagerie pour confirmer votre adresse.");
      } else {
        const { error } = await db.auth.signInWithPassword(credentials);
        if (error) throw error;
      }
    } catch (err) {
      notify(errorText(err));
    } finally {
      lock(false);
    }
  }
  const active = user || demo;
  return (
    <>
      <header>
        <b className="brand">
          ◉ StageRadar <small>Maroc</small>
        </b>
        {active && (
          <button
            onClick={async () => {
              if (user && db) {
                const { error } = await db.auth.signOut();
                if (error) {
                  notify(error.message);
                  return;
                }
              }
              preview(false);
              notify("");
            }}
          >
            Quitter
          </button>
        )}
      </header>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {active ? (
        <Workspace key={user?.id || "demo"} id={user?.id} />
      ) : (
        <main className="landing">
          <section>
            <span className="eyebrow">STAGES AU MAROC</span>
            <h1>Trouvez un stage qui vous correspond.</h1>
            <p>
              Découvrez les offres qui correspondent à vos compétences, à votre
              filière et aux villes où vous souhaitez travailler.
            </p>
          </section>
          <article>
            <h2>{signup ? "Créer un compte" : "Se connecter"}</h2>
            {db ? (
              <form onSubmit={auth}>
                <label>
                  Email
                  <input
                    type="email"
                    name="email"
                    required
                    autoComplete="email"
                  />
                </label>
                <label>
                  Mot de passe
                  <input
                    type="password"
                    name="password"
                    required
                    minLength={signup ? 6 : 1}
                    autoComplete={signup ? "new-password" : "current-password"}
                  />
                </label>
                <button className="primary" disabled={busy}>
                  {signup ? "Créer mon compte" : "Me connecter"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    register(!signup);
                    notify("");
                  }}
                >
                  {signup
                    ? "Déjà inscrit ? Se connecter"
                    : "Nouveau ? Créer un compte"}
                </button>
              </form>
            ) : (
              <p>
                La connexion par email sera disponible après la configuration de
                Supabase.
              </p>
            )}
            <button
              onClick={() => {
                preview(true);
                notify("");
              }}
            >
              Explorer la démo →
            </button>
          </article>
        </main>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

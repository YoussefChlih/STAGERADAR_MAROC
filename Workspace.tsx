import React, { useState, useEffect } from "react";
import { db, data, errorText } from "./client";
import { rank, type Listing, type Profile } from "./model";
import { samples } from "./sample.ts";
const fields = {
  university: "Université",
  field: "Filière",
  degree: "Niveau de diplôme",
  skills: "Compétences",
  roles: "Postes recherchés",
  locations: "Villes souhaitées au Maroc",
};
const hints = {
  university: "Ex. Université Mohammed V",
  field: "Ex. Commerce international",
  degree: "Ex. Master",
  skills: "Excel, anglais, négociation",
  roles: "Commerce international, logistique",
  locations: "Rabat, Casablanca",
};
async function pages<T>(
  read: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const all: T[] = [];
  const size = 250;
  for (;;) {
    const batch = data(await read(all.length, all.length + size - 1)) ?? [];
    all.push(...batch);
    if (!batch.length) return all;
  }
}
const demoKey = "stageradar-demo-v1";
export function Workspace({ id }: { id?: string }) {
  const [profile, setProfile] = useState<Profile | null>(null),
    [jobs, setJobs] = useState<Listing[]>([]),
    [saved, setSaved] = useState<string[]>([]),
    [tab, go] = useState(""),
    [err, report] = useState(""),
    [busy, lock] = useState(false),
    [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    async function load() {
      let p, j, s;
      if (id && db) {
        const responses = await Promise.all([
          db.from("profiles").select("*").eq("user_id", id).maybeSingle(),
          pages<Listing>((from, to) =>
            db!
              .from("internships")
              .select("*")
              .not("verified_at", "is", null)
              .order("id")
              .range(from, to),
          ),
          pages<{ internship_id: string }>((from, to) =>
            db!
              .from("saved")
              .select("internship_id")
              .eq("user_id", id)
              .order("internship_id")
              .range(from, to),
          ),
        ]);
        p = data(responses[0]);
        j = responses[1];
        s = responses[2].map((x) => x.internship_id);
      } else {
        const cache = JSON.parse(localStorage.getItem(demoKey) || "{}");
        p = cache.profile;
        j = samples;
        s = cache.saved || [];
      }
      if (live) {
        setProfile(p);
        setJobs(j);
        setSaved(s);
        go(p ? "offers" : "profile");
      }
    }
    load().catch((e) => {
      if (live) report(errorText(e));
    });
    return () => {
      live = false;
    };
  }, [id, attempt]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      value = (key: keyof Profile) => String(f.get(key) || "").trim(),
      p = {
        university: value("university"),
        field: value("field"),
        degree: value("degree"),
        skills: value("skills"),
        roles: value("roles"),
        locations: value("locations"),
      } as Profile;
    lock(true);
    report("");
    try {
      for (const k of Object.keys(fields) as (keyof typeof fields)[])
        if (k !== "skills" && !p[k])
          throw Error("Complétez le champ " + fields[k]);
      let path = profile?.cv_path || null;
      const file = f.get("cv");
      if (file instanceof File && file.name && db && id) {
        if (
          file.size > 5242880 ||
          !(await file.slice(0, 5).text()).startsWith("%PDF-")
        )
          throw Error("Choisissez un PDF de 5 Mo maximum.");
        path = id + "/cv.pdf";
        data(
          await db.storage
            .from("cvs")
            .upload(path, file, {
              upsert: true,
              contentType: "application/pdf",
            }),
        );
      }
      if (!p.skills && !path)
        throw Error("Ajoutez des compétences ou un CV PDF.");
      p.cv_path = path;
      if (id && db)
        data(await db.from("profiles").upsert({ ...p, user_id: id }));
      else localStorage.setItem(demoKey, JSON.stringify({ profile: p, saved }));
      setProfile(p);
      go("offers");
    } catch (e) {
      report(errorText(e));
    } finally {
      lock(false);
    }
  }
  async function downloadCv() {
    if (!db || !id || profile?.cv_path !== id + "/cv.pdf") return;
    lock(true);
    report("");
    try {
      const pdf = data(await db.storage.from("cvs").download(profile.cv_path));
      if (!pdf) throw new Error("Le fichier PDF est indisponible.");
      const url = URL.createObjectURL(pdf);
      const link = document.createElement("a");
      link.href = url;
      link.download = "mon-cv.pdf";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      report(errorText(error));
    } finally {
      lock(false);
    }
  }

  async function toggle(job: string) {
    lock(true);
    report("");
    const has = saved.includes(job),
      next = has ? saved.filter((x) => x !== job) : [...saved, job];
    try {
      if (id && db) {
        data(
          has
            ? await db
                .from("saved")
                .delete()
                .eq("user_id", id)
                .eq("internship_id", job)
            : await db
                .from("saved")
                .upsert(
                  { user_id: id, internship_id: job },
                  {
                    ignoreDuplicates: true,
                    onConflict: "user_id,internship_id",
                  },
                ),
        );
      } else
        localStorage.setItem(demoKey, JSON.stringify({ profile, saved: next }));
      setSaved(next);
    } catch (e) {
      report(errorText(e));
    } finally {
      lock(false);
    }
  }
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Africa/Casablanca",
  }).format(new Date());
  const visibleSaved = saved.filter((key) =>
    jobs.some((job) => job.id === key),
  );
  const list = profile
    ? rank(profile, jobs, today, tab === "saved").filter(
        (j) => tab !== "saved" || saved.includes(j.id),
      )
    : [];
  return (
    <main>
      {!id && (
        <p className="notice">
          Démonstration · Offres fictives et profil enregistré dans ce
          navigateur.
        </p>
      )}
      {profile && (
        <nav>
          {[
            ["offers", "Recommandations"],
            ["saved", "Enregistrées (" + visibleSaved.length + ")"],
            ["profile", "Mon profil"],
          ].map(([k, label]) => (
            <button
              key={k}
              aria-pressed={tab === k}
              onClick={() => {
                go(k);
                report("");
              }}
            >
              {label}
            </button>
          ))}
        </nav>
      )}
      {err && (
        <p role="alert">
          {err}{" "}
          {!tab && (
            <button
              onClick={() => {
                report("");
                retry(attempt + 1);
              }}
            >
              Réessayer
            </button>
          )}
        </p>
      )}
      {!tab ? (
        <p>Chargement…</p>
      ) : tab === "profile" ? (
        <article>
          <h1>Mon profil étudiant</h1>
          <form onSubmit={submit}>
            <div className="grid">
              {(Object.entries(fields) as [keyof typeof fields, string][]).map(
                ([k, label]) => (
                  <label key={k}>
                    {label}
                    <input
                      name={k}
                      defaultValue={profile?.[k]}
                      placeholder={hints[k]}
                      required={k !== "skills"}
                    />
                  </label>
                ),
              )}
            </div>
            <small>
              Séparez les compétences, postes et villes par des virgules.
            </small>
            {id && (
              <label>
                CV au format PDF · 5 Mo maximum
                <input type="file" name="cv" accept="application/pdf" />
                <small>
                  {profile?.cv_path ? "CV enregistré. " : ""}Les compétences
                  saisies servent au classement. Le PDF est conservé dans votre
                  espace privé.
                </small>
              </label>
            )}
            {id && profile?.cv_path === id + "/cv.pdf" && (
              <button type="button" disabled={busy} onClick={downloadCv}>
                Télécharger mon CV
              </button>
            )}
            <button disabled={busy} className="primary">
              Voir mes recommandations →
            </button>
          </form>
        </article>
      ) : (
        <>
          <h1>
            {tab === "saved" ? "Stages enregistrés" : "Stages recommandés"}
          </h1>
          {list.length === 0 && (
            <article>
              {tab === "saved"
                ? "Vos offres enregistrées apparaîtront ici."
                : "Aucune offre active dans le catalogue."}
            </article>
          )}
          {list.map((j) => (
            <article key={j.id}>
              <div className="row">
                <small>
                  {id ? "Source vérifiée" : "Offre fictive"} · {j.city} ·{" "}
                  {j.field}
                </small>
                <b>
                  {j.score} / 100
                  {j.skills.length === 0 && " (score partiel)"}
                </b>
              </div>
              <h2>{j.title}</h2>
              <p>{j.reason}</p>
              {j.skills.length === 0 && (
                <p>
                  Compétences requises non renseignées. Le score repose sur le
                  poste, la ville et la filière, avec un maximum de 50 / 100.
                </p>
              )}
              <dl>
                <dt>Compétences en commun</dt>
                <dd>{j.matching.join(", ") || "Aucune identifiée"}</dd>
                <dt>Compétences à développer</dt>
                <dd>
                  {j.skills.length === 0
                    ? "Non renseignées dans le catalogue"
                    : j.missing.join(", ") || "Aucune parmi les compétences requises"}
                </dd>
                <dt>Date limite</dt>
                <dd>
                  {j.deadline || "Non communiquée"}{" "}
                  {j.deadline && j.deadline < today && "· Offre expirée"}
                </dd>
                <dt>Source</dt>
                <dd>
                  {j.source_url ? (
                    <a href={j.source_url} target="_blank" rel="noreferrer">
                      {j.source}
                    </a>
                  ) : (
                    j.source
                  )}
                </dd>
              </dl>
              <button disabled={busy} onClick={() => toggle(j.id)}>
                {saved.includes(j.id) ? "Retirer des favoris" : "Enregistrer"}
              </button>
            </article>
          ))}
        </>
      )}
    </main>
  );
}

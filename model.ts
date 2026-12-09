export type Profile = {
  university: string;
  field: string;
  degree: string;
  skills: string;
  roles: string;
  locations: string;
  cv_path?: string | null;
};
export type Listing = {
  id: string;
  title: string;
  city: string;
  field: string;
  skills: string[];
  deadline: string | null;
  source: string;
  source_url?: string | null;
  verified_at?: string | null;
};
export function validListing(j: Listing) {
  if (
    !j ||
    ![j.id, j.title, j.city, j.field, j.source].every(
      (v) => typeof v === "string" && v.trim(),
    ) ||
    !Array.isArray(j.skills) ||
    !j.skills.every((s) => typeof s === "string" && s.trim())
  )
    return false;
  if (j.deadline !== null) {
    const t = Date.parse(j.deadline);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(j.deadline) ||
      !Number.isFinite(t) ||
      new Date(t).toISOString().slice(0, 10) !== j.deadline
    )
      return false;
  }
  if (j.source_url != null) {
    try {
      const u = new URL(j.source_url);
      if (
        u.protocol !== "https:" ||
        !u.hostname.includes(".") ||
        u.username ||
        u.password
      )
        return false;
    } catch {
      return false;
    }
  }
  return true;
}
export const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
const terms = (s: string) =>
  s
    .split(/[,;\n]/)
    .map(normalize)
    .filter(Boolean);
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export function rank(
  p: Profile,
  jobs: Listing[],
  today: string,
  includeExpired = false,
) {
  const skills = new Set(terms(p.skills)),
    roles = terms(p.roles),
    cities = terms(p.locations);
  return jobs
    .filter(validListing)
    .filter((j) => includeExpired || !j.deadline || j.deadline >= today)
    .map((j) => {
      const required = [
        ...new Map(j.skills.map((s) => [normalize(s), s.trim()])).values(),
      ];
      const matching = required.filter((s) => skills.has(normalize(s))),
        missing = required.filter((s) => !skills.has(normalize(s)));
      const role = roles.some((r) => normalize(j.title).includes(r)),
        city = cities.includes(normalize(j.city)),
        field = normalize(p.field) === normalize(j.field);
      const score = Math.round(
        (50 * matching.length) / Math.max(1, required.length) +
          25 * Number(role) +
          15 * Number(city) +
          10 * Number(field),
      );
      const reason =
        [
          role && "Poste recherché",
          city && "Ville souhaitée",
          field && "Même filière",
          matching.length > 0 && "Compétences communes",
        ]
          .filter(Boolean)
          .join(" · ") || "Aucun critère commun identifié";
      return { ...j, matching, missing, score, reason };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        compare(normalize(a.title), normalize(b.title)) ||
        compare(a.id, b.id),
    );
}

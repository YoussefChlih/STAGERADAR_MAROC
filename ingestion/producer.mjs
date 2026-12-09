import { normalize, validListing } from "../model.ts";

const columns = [
  "title",
  "city",
  "field",
  "skills",
  "deadline",
  "source",
  "source_url",
];
const returned =
  "id,title,city,field,skills,deadline::text,source,source_url,verified_at::text";
function label(value, name) {
  if (typeof value !== "string" || !value.trim())
    throw Error("Missing or invalid " + name);
  return value.trim();
}

export function validate(input) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("Expected a fixture object");
  for (const key of Object.keys(input)) {
    if (
      !columns.includes(key) &&
      !(key === "verified_at" && input[key] === null)
    )
      throw Error("Unexpected field: " + key);
  }
  const { title, city, field, source } = Object.fromEntries(
    ["title", "city", "field", "source"].map((k) => [k, label(input[k], k)]),
  );
  if (!Array.isArray(input.skills)) throw Error("Expected skills array");
  const skills = [
    ...new Map(
      input.skills.map((value) => {
        const skill = label(value, "skill");
        if (skill.includes(","))
          throw Error("Separate skill labels into array elements");
        return [normalize(skill), skill];
      }),
    ).values(),
  ];
  let source_url = null;
  if (input.source_url != null) {
    const url = new URL(label(input.source_url, "source_url"));
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      throw Error("Invalid source URL");
    url.hash = "";
    for (const key of [...url.searchParams.keys()])
      if (/^utm_/i.test(key)) url.searchParams.delete(key);
    source_url = url.href;
    if (
      !/^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?:\/[A-Za-z0-9._~!$&()*+,;=:@%/?#-]*)?$/.test(
        source_url,
      )
    )
      throw Error("Unsupported source URL");
  }
  const draft = {
    title,
    city,
    field,
    skills,
    deadline: input.deadline ?? null,
    source,
    source_url,
  };
  if (!validListing({ ...draft, id: "validation" }))
    throw Error("Invalid listing or calendar deadline");
  return draft;
}

function checked(row) {
  if (!validListing(row)) throw Error("Database row violates listing contract");
  return row;
}

// Use separate statements under READ COMMITTED so the loser of a concurrent
// insert can see the committed winner on its subsequent lookup.
export async function importFixture(db, input) {
  const draft = validate(input);
  const values = columns.map((k) => draft[k]);
  const insert = await db.query(
    `insert into public.internships (${columns.join(",")}) values ($1,$2,$3,$4,$5,$6,$7)
    on conflict do nothing returning ${returned}`,
    values,
  );
  if (insert.rows.length)
    return { status: "inserted", listing: checked(insert.rows[0]) };
  const key = (expr) =>
    `lower(split_part(${expr},'/',3)),rtrim(regexp_replace(split_part(${expr},'#',1),'^https://[^/]+',''),'/')`;
  const existing = draft.source_url
    ? await db.query(
        `select ${returned} from public.internships where source_url is not null and (${key("source_url")})=(${key("$1::text")})`,
        [draft.source_url],
      )
    : await db.query(
        `select ${returned} from public.internships where source_url is null and lower(btrim(title))=lower($1) and lower(btrim(city))=lower($2) and lower(btrim(source))=lower($3) and deadline is not distinct from $4::date`,
        [draft.title, draft.city, draft.source, draft.deadline],
      );
  if (existing.rows.length !== 1)
    throw Error("Identity changed during reconciliation; retry or review");
  const listing = checked(existing.rows[0]);
  const differs = columns.some(
    (k) =>
      k !== "source_url" &&
      JSON.stringify(listing[k]) !== JSON.stringify(draft[k]),
  );
  return { status: differs ? "needs-review" : "unchanged", listing };
}

// The reviewer supplies the previously observed row. Reject stale edits.
export async function correctFixture(db, previous, input) {
  const draft = validate(input);
  if (!draft.source_url || draft.source_url !== previous.source_url)
    throw Error("Review the source identity before correcting");
  const values = columns.map((k) => draft[k]);
  const conditions = columns.map(
    (k, i) => `${k} is not distinct from $${i + 9}`,
  );
  const result = await db.query(
    `update public.internships set ${columns.map((k, i) => k + "=$" + (i + 1)).join(",")}, verified_at=null
    where id=$8 and ${conditions.join(" and ")} and verified_at is not distinct from $16::timestamptz returning ${returned}`,
    [
      ...values,
      previous.id,
      ...columns.map((k) => previous[k]),
      previous.verified_at,
    ],
  );
  if (!result.rows.length)
    throw Error("Listing changed or is inaccessible; review again");
  return checked(result.rows[0]);
}

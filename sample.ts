import type { Listing } from "./model.ts";
const rows: [string, string, string, string[]][] = [
  [
    "Commerce international",
    "Casablanca",
    "Commerce international",
    ["Excel", "Anglais", "Négociation"],
  ],
  [
    "Assistant logistique",
    "Tanger",
    "Logistique",
    ["Excel", "Incoterms", "Supply chain"],
  ],
  ["Data analyst", "Rabat", "Informatique", ["SQL", "Python", "Power BI"]],
  [
    "Marketing digital",
    "Marrakech",
    "Marketing",
    ["SEO", "Canva", "Rédaction"],
  ],
];
export const samples: Listing[] = rows.map(
  ([title, city, field, skills], i) => ({
    id: String(i + 1),
    title,
    city,
    field,
    skills,
    deadline: null,
    source: "Catalogue de démonstration",
  }),
);

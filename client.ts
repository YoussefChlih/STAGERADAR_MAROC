import type { Listing, Profile } from "./model";
type Table<Row> = {
  Row: Row;
  Insert: Partial<Row>;
  Update: Partial<Row>;
  Relationships: [];
};
type Database = {
  public: {
    Tables: {
      profiles: Table<Profile & { user_id: string } & {}>;
      internships: Table<Listing & {}>;
      saved: Table<{ user_id: string; internship_id: string }>;
    };
    Views: {};
    Functions: {};
    Enums: {};
    CompositeTypes: {};
  };
};
import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const db = url && key ? createClient<Database>(url, key) : null;
export function data<T>(result: { error: unknown; data: T }) {
  if (result.error) throw result.error;
  return result.data;
}
export function errorText(e: unknown) {
  return e && typeof e === "object" && "message" in e
    ? String(e.message)
    : "Une erreur est survenue.";
}

import type { Subject } from "@chalk/schema";
import data from "../glossary.json" with { type: "json" };

export interface GlossaryTerm {
  id: string;
  subject: Subject;
  en: string;
  pl: string;
  note?: string;
}

export interface Glossary {
  version: number;
  terms: GlossaryTerm[];
}

export const glossary: Glossary = data as Glossary;

function norm(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l");
}

/** Find terms whose en or pl form contains the query (diacritic-insensitive). */
export function lookupTerm(query: string): GlossaryTerm[] {
  const q = norm(query.trim());
  if (!q) return [];
  return glossary.terms.filter((term) => norm(term.en).includes(q) || norm(term.pl).includes(q) || term.id === q);
}

export function termsForSubject(subject: Subject): GlossaryTerm[] {
  return glossary.terms.filter((term) => term.subject === subject);
}

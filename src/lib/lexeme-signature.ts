// Signature of the lexeme unique key (lemma, pos, signature), specs/modelo-datos.md.
// Pure: shared by the lexeme service and the closed-class seed generator.
import type { NounDraft, PronounType, VerbDraft } from "../ai/validate/lexeme";

export interface SignatureSource {
  noun?: Pick<NounDraft, "gender" | "plural"> | null;
  verb?: Pick<VerbDraft, "separablePrefix"> | null;
  pronoun?: { type: PronounType } | null;
}

/** Noun `<gender>|<plural>`, verb separable prefix, pronoun subtype, rest empty. */
export function signatureOf(input: SignatureSource): string {
  if (input.noun) return `${input.noun.gender ?? ""}|${input.noun.plural ?? ""}`;
  if (input.verb) return input.verb.separablePrefix ?? "";
  if (input.pronoun) return input.pronoun.type;
  return "";
}

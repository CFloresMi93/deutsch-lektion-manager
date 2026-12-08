import { describe, expect, test } from "bun:test";
import { foldGerman, normalizeText, searchKey } from "../../src/lib/text";

describe("normalizeText", () => {
  test("trims, lowercases and joins inner whitespace", () => {
    expect(normalizeText("  Sich   VERLASSEN\tauf  ")).toBe("sich verlassen auf");
  });

  test("drops final and opening punctuation", () => {
    expect(normalizeText("Wie geht's?!")).toBe("wie geht's");
    expect(normalizeText("¿Qué tal...?")).toBe("qué tal");
    expect(normalizeText("Haus.")).toBe("haus");
  });

  test("keeps umlauts and accents", () => {
    expect(normalizeText("Bänke")).toBe("bänke");
    expect(normalizeText("Médico")).toBe("médico");
  });
});

describe("foldGerman", () => {
  test("replaces umlauts and eszett", () => {
    expect(foldGerman("bänke größe übel straße")).toBe("baenke groesse uebel strasse");
  });

  test("handles uppercase umlauts", () => {
    expect(foldGerman("Ärzte Öl Über")).toBe("Aerzte Oel Ueber");
  });
});

describe("searchKey", () => {
  test("folds German letters", () => {
    expect(searchKey("Bänke")).toBe("baenke");
    expect(searchKey("Straße")).toBe("strasse");
  });

  test("drops Spanish accents but keeps ñ", () => {
    expect(searchKey("Médico")).toBe("medico");
    expect(searchKey("canción, después")).toBe("cancion, despues");
    expect(searchKey("Año")).toBe("año");
  });

  test("a word and its accent-free spelling share the key", () => {
    expect(searchKey("médico")).toBe(searchKey("medico"));
    expect(searchKey("  Médico. ")).toBe("medico");
  });
});

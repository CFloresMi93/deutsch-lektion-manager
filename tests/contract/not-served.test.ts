// AC-CONTRATO-07: the server never exposes the contract over HTTP.
import { describe, expect, test } from "bun:test";
import { app } from "../../src/app";

describe("AC-CONTRATO-07: contract not served", () => {
  for (const path of ["/openapi.json", "/contract", "/contract/openapi.json"]) {
    test(`GET ${path} answers 404`, async () => {
      const res = await app.request(path);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ message: "Route not found" });
    });
  }
});

// Common helper of the API tests (AC-CONTRATO-04): every request goes through
// `apiRequest()`, which finds the contract route for the method and path,
// validates the response body against the schema declared for its status code
// and throws if the route, the status or the body does not match the contract.
import { app } from "../../src/app";
import { contractRoutes, type ContractRoute } from "../../src/contract/routes";

export class ContractMismatchError extends Error {
  override name = "ContractMismatchError";
}

function pathPattern(path: string) {
  const source = path
    .split("/")
    .map((segment) =>
      segment.startsWith(":") ? "[^/]+" : segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    )
    .join("/");
  return new RegExp(`^${source}$`);
}

const paramCount = (route: ContractRoute) => (route.path.match(/:/g) ?? []).length;

/**
 * Contract route for a concrete request. Static routes win over `/:id` ones,
 * as in the routers (static routes are registered first).
 */
export function findContractRoute(method: string, url: string): ContractRoute {
  const pathname = new URL(url, "http://localhost").pathname;
  const candidates = contractRoutes
    .filter((r) => r.method === method.toUpperCase() && pathPattern(r.path).test(pathname))
    .sort((a, b) => paramCount(a) - paramCount(b));
  const route = candidates[0];
  if (!route) {
    throw new ContractMismatchError(`No contract route for ${method.toUpperCase()} ${pathname}`);
  }
  return route;
}

/** Throws ContractMismatchError unless `body` is a declared response of the route. */
export function assertMatchesContract(method: string, url: string, status: number, body: unknown) {
  const route = findContractRoute(method, url);
  const where = `${route.method} ${route.path} -> ${status}`;
  const response = route.responses[status];
  if (!response) {
    throw new ContractMismatchError(
      `${where}: status not declared in the contract (declared: ${Object.keys(route.responses).join(", ")}). Body: ${JSON.stringify(body)}`,
    );
  }
  const result = response.schema.safeParse(body);
  if (!result.success) {
    const issues = result.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ");
    throw new ContractMismatchError(`${where}: body does not match the contract: ${issues}. Body: ${JSON.stringify(body).slice(0, 500)}`);
  }
  return route;
}

/** Same as `app.request()`, but the response must match the contract. */
export async function apiRequest(path: string, init: RequestInit = {}): Promise<Response> {
  const method = init.method ?? "GET";
  const res = await app.request(path, init);
  const text = await res.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ContractMismatchError(`${method} ${path} -> ${res.status}: body is not JSON: ${text.slice(0, 200)}`);
  }
  assertMatchesContract(method, path, res.status, body);
  return new Response(text, { status: res.status, statusText: res.statusText, headers: res.headers });
}

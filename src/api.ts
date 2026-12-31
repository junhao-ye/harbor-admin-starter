import createClient from "openapi-fetch";
import type { paths, components } from "../schema";
export type Customer = components["schemas"]["Customer"];

function isCustomer(row: unknown): row is Customer {
  return (
    typeof row === "object" &&
    row !== null &&
    "id" in row &&
    typeof row.id === "number" &&
    Number.isInteger(row.id) &&
    row.id >= -2_147_483_648 &&
    row.id <= 2_147_483_647 &&
    "name" in row &&
    typeof row.name === "string" &&
    "active" in row &&
    typeof row.active === "boolean" &&
    "total" in row &&
    typeof row.total === "number" &&
    Number.isSafeInteger(row.total) &&
    row.total >= 0
  );
}

export async function customers(baseUrl: string): Promise<Array<Customer>> {
  const result = await createClient<paths>({ baseUrl }).GET("/api/customers", {
    cache: "no-store",
  });
  const rows: unknown = result.data;
  if (!result.response.ok || !Array.isArray(rows) || !rows.every(isCustomer)) {
    throw new Error("Invalid customer response");
  }
  if (new Set(rows.map((row) => row.id)).size !== rows.length) {
    throw new Error("Invalid customer response: duplicate id");
  }
  if (!Number.isSafeInteger(rows.reduce((sum, row) => sum + row.total, 0))) {
    throw new Error("Customer total exceeds safe integer range");
  }
  return rows;
}

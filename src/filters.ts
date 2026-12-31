import type { Customer } from "./api";

type CustomerStatus = "active" | "inactive" | "";

export function parseStatus(value: string | null): CustomerStatus {
  return value === "active" || value === "inactive" ? value : "";
}

export function filterCustomers(rows: Array<Customer>, query: string, status: CustomerStatus) {
  const name = query.trim().toLowerCase();
  const visible = rows.filter(
    (row) =>
      (status === "" || row.active === (status === "active")) &&
      row.name.toLowerCase().includes(name),
  );
  const total = visible.reduce((sum, row) => sum + row.total, 0);
  return { visible, total };
}

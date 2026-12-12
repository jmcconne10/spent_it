import type { MonarchAccount } from "./types.ts";

const SPENDING_TYPE_NAMES = new Set(["credit", "depository", "cash"]);

export function isActiveMonarchAccount(account: MonarchAccount): boolean {
  return !account.isHidden && !account.isClosed;
}

export function isSpendingMonarchAccount(account: MonarchAccount): boolean {
  const typeLower = account.typeName?.trim().toLowerCase() ?? "";
  if (SPENDING_TYPE_NAMES.has(typeLower)) {
    return true;
  }
  const displayLower = account.typeDisplay?.trim().toLowerCase() ?? "";
  return (
    displayLower.includes("credit") ||
    displayLower.includes("cash") ||
    displayLower.includes("checking") ||
    displayLower.includes("depository")
  );
}

export function partitionVisibleAccounts(
  accounts: ReadonlyArray<MonarchAccount>
): {
  spending: MonarchAccount[];
  other: MonarchAccount[];
} {
  const active = accounts
    .filter(isActiveMonarchAccount)
    .sort((a, b) => a.displayName.localeCompare(b.displayName));

  const spending: MonarchAccount[] = [];
  const other: MonarchAccount[] = [];

  for (const account of active) {
    if (isSpendingMonarchAccount(account)) {
      spending.push(account);
    } else {
      other.push(account);
    }
  }

  return { spending, other };
}

export function formatAccountDisplayName(account: MonarchAccount): string {
  const name = account.displayName.trim();
  const mask = account.mask?.trim();
  if (!mask || name.includes(mask)) {
    return name;
  }
  return `${name} (...${mask})`;
}

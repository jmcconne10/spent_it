export const MONARCH_APP_URL = "monarchmoney://";
export const MONARCH_WEB_TRANSACTIONS_URL =
  "https://app.monarch.com/transactions";

export interface UrlLinker {
  canOpenURL(url: string): Promise<boolean>;
  openURL(url: string): Promise<unknown>;
}

export function buildMonarchTransactionUrl(transactionId: string): string {
  return `${MONARCH_WEB_TRANSACTIONS_URL}/${encodeURIComponent(transactionId)}`;
}

export async function openMonarchApp(linker: UrlLinker): Promise<string> {
  try {
    const canOpenNative = await linker.canOpenURL(MONARCH_APP_URL);
    if (canOpenNative) {
      await linker.openURL(MONARCH_APP_URL);
      return MONARCH_APP_URL;
    }
  } catch {
    // Fall back to Monarch web URL when native scheme check fails.
  }
  await linker.openURL(MONARCH_WEB_TRANSACTIONS_URL);
  return MONARCH_WEB_TRANSACTIONS_URL;
}

export async function openMonarchTransaction(
  transactionId: string,
  linker: UrlLinker
): Promise<string> {
  const url = buildMonarchTransactionUrl(transactionId);
  await linker.openURL(url);
  return url;
}

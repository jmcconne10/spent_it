export const DEFAULT_MERCHANT_ALIASES: ReadonlyArray<
  readonly [pattern: string, canonical: string]
> = [
  ["wm supercenter", "walmart"],
  ["wal mart", "walmart"],
  ["walmart supercenter", "walmart"],
  ["walmart neighborhood market", "walmart"],
  ["walmart com", "walmart"],
  ["amzn mktp", "amazon"],
  ["amazon mktpl", "amazon"],
  ["amazon com", "amazon"],
  ["amazon prime", "amazon"],
  ["amzn", "amazon"],
  ["costco whse", "costco"],
  ["costco wholesale", "costco"],
  ["costco gas", "costco"],
  ["target com", "target"],
  ["the home depot", "home depot"],
  ["homedepot", "home depot"],
  ["lowe s", "lowes"],
  ["lowes", "lowes"],
  ["sam s club", "sams club"],
  ["samsclub", "sams club"],
  ["trader joe s", "trader joes"],
  ["wholefds", "whole foods"],
  ["whole foods mkt", "whole foods"],
  ["whole foods market", "whole foods"],
  ["cvs pharmacy", "cvs"],
  ["best buy", "best buy"],
  ["bestbuy", "best buy"],
  ["chick fil a", "chick fil a"],
  ["mcdonald s", "mcdonalds"],
  ["tj maxx", "tj maxx"],
  ["tjmaxx", "tj maxx"],
  ["dick s sporting goods", "dicks sporting goods"],
  ["dicks sporting", "dicks sporting goods"],
  ["h e b", "heb"],
  ["hy vee", "hyvee"],
];

export function normalizeMerchantName(
  raw: string,
  aliases: ReadonlyArray<readonly [string, string]> = DEFAULT_MERCHANT_ALIASES
): string {
  let text = raw.toLowerCase().trim();

  // Strip common payment processor / card-statement prefixes
  // (e.g., "SQ *COFFEE", "TST* PIZZA", "PAYPAL *SHOP", "TM *TICKETMASTER", "DD *DOORDASH")
  text = text.replace(
    /^(sq|tst|sp|pp|paypal|venmo|tm|dd|in|fsp|wpy|bt|cke|apl|ic|py)\s*\*\s*/i,
    ""
  );

  // Strip trailing order/reference suffixes after asterisk ONLY when the suffix contains a digit
  // (e.g., "AMZN MKTP US*1A2B" -> "amzn mktp us"), preserving merchant words like "XYZ *STARBUCKS"
  text = text.replace(/\*[a-z0-9-]*\d[a-z0-9-]*$/i, "");

  // Strip store numbers like "#1234", "T-0891", "NO 45"
  text = text.replace(/#\s*\d+/g, " ");
  text = text.replace(/\bt-\d+\b/g, " ");

  // Replace non-alphanumeric with spaces
  text = text.replace(/[^a-z0-9]+/g, " ").trim();

  // Drop trailing standalone US / store digits
  text = text.replace(/\b(us|usa)\b$/g, "").trim();
  text = text.replace(/\b\d{3,}\b/g, "").trim();
  text = text.replace(/\s+/g, " ");

  for (const [pattern, canonical] of aliases) {
    if (text === pattern || text.startsWith(`${pattern} `)) {
      return canonical;
    }
  }

  return text;
}

export function merchantSimilarity(
  noteStore: string,
  txnMerchant: string,
  aliases: ReadonlyArray<readonly [string, string]> = DEFAULT_MERCHANT_ALIASES
): number {
  const a = normalizeMerchantName(noteStore, aliases);
  const b = normalizeMerchantName(txnMerchant, aliases);

  if (!a || !b) {
    return 0;
  }
  if (a === b) {
    return 1;
  }
  if (Math.min(a.length, b.length) >= 3 && (a.includes(b) || b.includes(a))) {
    return 0.9;
  }

  const dice = diceCoefficient(a, b);
  const tokenScore = tokenOverlap(a, b);
  return Math.max(dice, tokenScore);
}

function diceCoefficient(a: string, b: string): number {
  const bigramsA = toBigrams(a);
  const bigramsB = toBigrams(b);
  if (bigramsA.length === 0 || bigramsB.length === 0) {
    return 0;
  }

  const counts = new Map<string, number>();
  for (const bg of bigramsA) {
    counts.set(bg, (counts.get(bg) ?? 0) + 1);
  }

  let intersection = 0;
  for (const bg of bigramsB) {
    const count = counts.get(bg) ?? 0;
    if (count > 0) {
      intersection++;
      counts.set(bg, count - 1);
    }
  }

  return (2 * intersection) / (bigramsA.length + bigramsB.length);
}

function toBigrams(s: string): string[] {
  const compact = s.replace(/\s+/g, "");
  if (compact.length < 2) {
    return [];
  }
  const result: string[] = [];
  for (let i = 0; i < compact.length - 1; i++) {
    result.push(compact.slice(i, i + 2));
  }
  return result;
}

function tokenOverlap(a: string, b: string): number {
  const tokensA = new Set(a.split(" ").filter(Boolean));
  const tokensB = new Set(b.split(" ").filter(Boolean));
  if (tokensA.size === 0 || tokensB.size === 0) {
    return 0;
  }
  let shared = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) {
      shared++;
    }
  }
  return (2 * shared) / (tokensA.size + tokensB.size);
}

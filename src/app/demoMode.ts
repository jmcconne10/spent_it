import { selectPrimaryPart } from "../matcher/splitMath.ts";
import type {
  MonarchAccount,
  MonarchCategory,
  MonarchClient,
  MonarchSplitInput,
  MonarchSplitTransaction,
  MonarchTag,
  MonarchTransaction,
  UpdateTransactionParams,
} from "../monarch/types.ts";
import { DEFAULT_MOTIVATION_SETTINGS } from "../motivation/clearMonth.ts";
import { getLocalIsoDate } from "../motivation/dateUtils.ts";
import type { MotivationStore } from "../motivation/motivationStore.ts";
import type {
  ClearMonthSummary,
  MonthRecap,
  MotivationSettings,
} from "../motivation/types.ts";
import type { AdaptiveNoteParser } from "../parser/adaptive.ts";
import type {
  ParsedPurchasePart,
  ParseInput,
  ParseResult,
} from "../parser/types.ts";
import type {
  CreateRawNoteParams,
  HomeSections,
  NoteRepository,
  NoteStatus,
  PurchaseNote,
  SyncMetadata,
} from "../storage/types.ts";
import { createSyncService, type SyncService } from "../sync/syncService.ts";
import { createSessionStore, type SessionStore } from "./authSession.ts";
import {
  createCategoryGuideStore,
  type CategoryGuideStore,
} from "./categoryGuideStore.ts";

export interface DemoRuntime {
  monarch: MonarchClient;
  repo: NoteRepository;
  motivationStore: MotivationStore;
  sessionStore: SessionStore;
  guideStore: CategoryGuideStore;
  parser: AdaptiveNoteParser;
  sync: SyncService;
}

const DEMO_CATEGORIES: MonarchCategory[] = [
  { id: "demo-cat-groceries", name: "Groceries", groupName: "Food & Dining" },
  {
    id: "demo-cat-dining",
    name: "Restaurants & Bars",
    groupName: "Food & Dining",
  },
  { id: "demo-cat-clothing", name: "Clothing", groupName: "Shopping" },
  { id: "demo-cat-shopping", name: "Shopping", groupName: "Shopping" },
  { id: "demo-cat-gas", name: "Gas", groupName: "Auto & Transport" },
  {
    id: "demo-cat-home",
    name: "Home Improvement",
    groupName: "Home",
  },
  { id: "demo-cat-pets", name: "Pets", groupName: "Home" },
  { id: "demo-cat-gifts", name: "Gifts", groupName: "Shopping" },
  {
    id: "demo-cat-entertainment",
    name: "Entertainment",
    groupName: "Entertainment",
  },
  { id: "demo-cat-misc", name: "Miscellaneous", groupName: "Other" },
];

const DEMO_ACCOUNTS: MonarchAccount[] = [
  {
    id: "demo-acc-visa",
    displayName: "Rewards Visa",
    mask: "4821",
    typeName: "credit",
    typeDisplay: "Credit Cards",
    subtypeName: "credit_card",
    subtypeDisplay: "Credit Card",
    isHidden: false,
    isClosed: false,
  },
  {
    id: "demo-acc-personal",
    displayName: "Personal Card",
    mask: "1904",
    typeName: "credit",
    typeDisplay: "Credit Cards",
    subtypeName: "credit_card",
    subtypeDisplay: "Credit Card",
    isHidden: false,
    isClosed: false,
  },
  {
    id: "demo-acc-checking",
    displayName: "Everyday Checking",
    mask: "7730",
    typeName: "depository",
    typeDisplay: "Cash & Checking",
    subtypeName: "checking",
    subtypeDisplay: "Checking",
    isHidden: false,
    isClosed: false,
  },
];

const CATEGORY_KEYWORDS: Array<{ keywords: string[]; categoryName: string }> = [
  {
    keywords: [
      "grocer",
      "food",
      "produce",
      "milk",
      "snack",
      "pantry",
      "trader joe",
      "kroger",
      "aldi",
    ],
    categoryName: "Groceries",
  },
  {
    keywords: [
      "cloth",
      "shirt",
      "shoe",
      "jacket",
      "jeans",
      "pants",
      "dress",
      "apparel",
    ],
    categoryName: "Clothing",
  },
  {
    keywords: [
      "lunch",
      "dinner",
      "breakfast",
      "coffee",
      "chipotle",
      "starbucks",
      "restaurant",
      "pizza",
      "burger",
      "taco",
      "cafe",
    ],
    categoryName: "Restaurants & Bars",
  },
  {
    keywords: ["gas", "fuel", "shell", "exxon", "chevron"],
    categoryName: "Gas",
  },
  {
    keywords: [
      "home depot",
      "lowe",
      "paint",
      "hardware",
      "tool",
      "lumber",
      "garden",
      "household",
    ],
    categoryName: "Home Improvement",
  },
  {
    keywords: ["dog", "cat", "pet", "pets", "vet", "chewy"],
    categoryName: "Pets",
  },
  {
    keywords: ["gift", "birthday", "present", "christmas", "holiday"],
    categoryName: "Gifts",
  },
  {
    keywords: ["movie", "concert", "ticket", "bowling", "game"],
    categoryName: "Entertainment",
  },
  {
    keywords: ["misc", "miscellaneous"],
    categoryName: "Miscellaneous",
  },
];

const KNOWN_STORES = [
  "Walmart",
  "Target",
  "Costco",
  "Trader Joe's",
  "Home Depot",
  "Chipotle",
  "Amazon",
  "Starbucks",
  "Shell",
  "Kroger",
  "Walgreens",
  "CVS",
];

function findCategoryByKeyword(
  text: string,
  categories: ReadonlyArray<MonarchCategory>
): MonarchCategory {
  const lower = text.toLowerCase();

  // Exact category name mention first (longest first)
  const sortedCats = [...categories].sort(
    (a, b) => b.name.length - a.name.length
  );
  for (const cat of sortedCats) {
    if (lower.includes(cat.name.toLowerCase())) {
      return cat;
    }
  }

  for (const entry of CATEGORY_KEYWORDS) {
    if (
      entry.keywords.some((kw) => {
        const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        // Short words like "cat", "dog", "pet", "vet", "gas" require full word match;
        // longer stems like "grocer" / "cloth" match word prefix.
        const pattern =
          kw.length <= 3 ? `\\b${escaped}\\b` : `\\b${escaped}`;
        return new RegExp(pattern, "i").test(lower);
      })
    ) {
      const found = categories.find(
        (c) => c.name.toLowerCase() === entry.categoryName.toLowerCase()
      );
      if (found) {
        return found;
      }
    }
  }

  return (
    categories.find((c) => c.name.toLowerCase() === "shopping") ??
    categories[0]!
  );
}

function extractStoreName(rawText: string): string {
  const lower = rawText.toLowerCase();
  for (const known of KNOWN_STORES) {
    if (lower.includes(known.toLowerCase())) {
      return known;
    }
  }

  const atMatch = /\b(?:at|from)\s+([A-Za-z0-9'&-]+(?:\s+[A-Za-z0-9'&-]+)?)/i.exec(
    rawText
  );
  if (atMatch?.[1]) {
    const cleaned = atMatch[1]
      .replace(/\b(?:for|on|and|with|about|around)\b.*$/i, "")
      .trim();
    if (cleaned) {
      return cleaned
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
    }
  }

  const firstWord = rawText
    .trim()
    .replace(/^\$?\d+(?:\.\d{1,2})?\s*/, "")
    .split(/[\s,]+/)[0];
  return firstWord
    ? firstWord.charAt(0).toUpperCase() + firstWord.slice(1)
    : "Purchase";
}

/**
 * Deterministic offline parser used exclusively inside Demo Mode so Apple App
 * Review and first-time users can test Quick Add, matching, and splits without
 * needing Apple Intelligence or a Gemini API key.
 */
export function parseDemoNote(input: ParseInput): ParseResult {
  const text = input.rawText.trim();
  if (!text || input.categories.length === 0) {
    return {
      status: "needs_review",
      reason: "Enter a short purchase description to try Demo Mode.",
      engine: "apple",
    };
  }

  const store = extractStoreName(text);
  const dollarMatches = Array.from(text.matchAll(/\$(\d+(?:\.\d{1,2})?)/g)).map(
    (m) => ({
      value: Number.parseFloat(m[1]!),
      index: m.index ?? 0,
      length: m[0].length,
    })
  );

  // Check for "half X and half Y" split
  const halfMatch =
    /\bhalf\s+([a-z\s&]+?)(?:\s*(?:,|and)\s*|\s+)half\s+([a-z\s&]+)/i.exec(
      text
    );
  if (halfMatch?.[1] && halfMatch[2]) {
    const total = dollarMatches[0]?.value ?? null;
    const catA = findCategoryByKeyword(halfMatch[1], input.categories);
    const catB = findCategoryByKeyword(halfMatch[2], input.categories);
    const parts: ParsedPurchasePart[] = [
      {
        categoryId: catA.id,
        amount: null,
        percentage: 50,
        description: catA.name,
      },
      {
        categoryId: catB.id,
        amount: null,
        percentage: 50,
        description: catB.name,
      },
    ];
    return {
      status: "parsed",
      engine: "apple",
      purchase: {
        store,
        approximateAmount: total,
        purchasedAt: input.capturedAt,
        parts,
        primaryCategoryId: catA.id,
        conciseNote: `50% ${catA.name}, 50% ${catB.name}`,
      },
    };
  }

  // Check for "$X [to/for/in] <cat1> [,|and] [the] rest [to/for/in] <cat2>" split
  const restSplitMatch =
    /\$(\d+(?:\.\d{1,2})?)\s+(?:(?:to|for|in|into|on)\s+)?(?:go\s+to\s+)?([a-z][a-z\s&]{1,28}?)(?:\s*,\s*|\s+and\s+|\s+)(?:the\s+)?rest\s+(?:(?:to|for|in|into|on)\s+)?([a-z][a-z\s&]{1,28})/i.exec(
      text
    );
  if (restSplitMatch?.[1] && restSplitMatch[2] && restSplitMatch[3]) {
    const fixedAmount = Number.parseFloat(restSplitMatch[1]);
    const catFixed = findCategoryByKeyword(restSplitMatch[2], input.categories);
    const catRest = findCategoryByKeyword(restSplitMatch[3], input.categories);
    const totalCandidate = dollarMatches.find(
      (m) => m.index < (restSplitMatch.index ?? 0)
    );
    const approximateAmount = totalCandidate ? totalCandidate.value : null;
    const parts: ParsedPurchasePart[] = [
      {
        categoryId: catFixed.id,
        amount: fixedAmount,
        description: catFixed.name,
      },
      {
        categoryId: catRest.id,
        amount: null,
        description: catRest.name,
      },
    ];
    const primary =
      selectPrimaryPart(parts, approximateAmount) ?? parts[0]!;
    return {
      status: "parsed",
      engine: "apple",
      purchase: {
        store,
        approximateAmount,
        purchasedAt: input.capturedAt,
        parts,
        primaryCategoryId: primary.categoryId,
        conciseNote: `$${fixedAmount} ${catFixed.name}, rest ${catRest.name}`,
      },
    };
  }

  // Single-category purchase
  const approximateAmount = dollarMatches[0]?.value ?? null;
  const cat = findCategoryByKeyword(text, input.categories);
  const cleanedNote = text
    .replace(/^(?:i\s+)?(?:just\s+)?(?:spent|bought|paid)\s+/i, "")
    .trim();

  return {
    status: "parsed",
    engine: "apple",
    purchase: {
      store,
      approximateAmount,
      purchasedAt: input.capturedAt,
      parts: [
        {
          categoryId: cat.id,
          amount: approximateAmount,
          description: cleanedNote || cat.name,
        },
      ],
      primaryCategoryId: cat.id,
      conciseNote: cleanedNote || cat.name,
    },
  };
}

function isoDateDaysAgoInMonth(base: Date, daysAgo: number): string {
  const monthPrefix = getLocalIsoDate(base).slice(0, 7);
  const candidate = new Date(base.getTime() - daysAgo * 24 * 60 * 60 * 1000);
  const candidateKey = getLocalIsoDate(candidate);
  if (candidateKey.slice(0, 7) !== monthPrefix) {
    return `${monthPrefix}-01`;
  }
  return candidateKey;
}

function createMemoryNoteRepository(): NoteRepository {
  const notes = new Map<string, PurchaseNote>();
  let syncMeta: SyncMetadata = {
    lastSyncSucceededAt: null,
    lastSyncError: null,
  };
  let seq = 1;

  return {
    async init() {},
    async createRawNote(params: CreateRawNoteParams): Promise<PurchaseNote> {
      const id = params.id ?? `demo-note-${seq++}`;
      const note: PurchaseNote = {
        id,
        rawText: params.rawText,
        capturedAt: params.capturedAt,
        status: "raw_pending_parse",
        parseError: null,
        parserEngine: null,
        store: null,
        approximateAmount: null,
        purchasedAt: null,
        primaryCategoryId: null,
        conciseNote: null,
        parts: [],
        claim: null,
        excludedTransactionIds: [],
        tieCandidateIds: [],
        updatedAt: params.capturedAt,
      };
      notes.set(id, note);
      return note;
    },
    async getById(id: string) {
      return notes.get(id) ?? null;
    },
    async save(note: PurchaseNote) {
      notes.set(note.id, note);
    },
    async delete(id: string) {
      notes.delete(id);
    },
    async listByStatuses(statuses: NoteStatus[]) {
      const set = new Set(statuses);
      return Array.from(notes.values())
        .filter((n) => set.has(n.status))
        .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
    },
    async listAll() {
      return Array.from(notes.values()).sort((a, b) =>
        b.capturedAt.localeCompare(a.capturedAt)
      );
    },
    async getHomeSections(todayIsoDate: string): Promise<HomeSections> {
      const all = await this.listAll();
      const needsAttention = all.filter(
        (n) =>
          n.status === "matched_tie" ||
          n.status === "needs_review" ||
          n.status === "never_matched"
      );
      const today = all.filter(
        (n) =>
          !needsAttention.includes(n) &&
          n.capturedAt.slice(0, 10) === todayIsoDate
      );
      const recent = all.filter(
        (n) => !needsAttention.includes(n) && !today.includes(n)
      );
      return { needsAttention, today, recent };
    },
    async getSyncMetadata() {
      return syncMeta;
    },
    async setSyncMetadata(meta: SyncMetadata) {
      syncMeta = meta;
    },
  };
}

function createMemoryMotivationStore(): MotivationStore {
  let settings: MotivationSettings = { ...DEFAULT_MOTIVATION_SETTINGS };
  let dismissedBanners: string[] = [];
  let lastDismissedRecapMonth: string | null = null;
  let cachedClearMonth: ClearMonthSummary | null = null;
  let cachedRecap: MonthRecap | null = null;

  return {
    async init() {},
    async getSettings() {
      return {
        ...settings,
        excludedCategoryGroups: [...settings.excludedCategoryGroups],
        excludedMerchants: [...settings.excludedMerchants],
      };
    },
    async saveSettings(next: MotivationSettings) {
      settings = { ...next };
    },
    async getDismissedBannerIds() {
      return [...dismissedBanners];
    },
    async dismissBanner(id: string) {
      if (!dismissedBanners.includes(id)) {
        dismissedBanners = [...dismissedBanners, id];
      }
    },
    async getLastDismissedRecapMonth() {
      return lastDismissedRecapMonth;
    },
    async dismissRecapMonth(monthKey: string) {
      lastDismissedRecapMonth = monthKey;
    },
    async getCachedClearMonth() {
      return cachedClearMonth;
    },
    async saveCachedClearMonth(summary: ClearMonthSummary) {
      cachedClearMonth = summary;
    },
    async getCachedRecap() {
      return cachedRecap;
    },
    async saveCachedRecap(recap: MonthRecap | null) {
      cachedRecap = recap;
    },
  };
}

function createDemoMonarchClient(now: Date): MonarchClient {
  const demoTag: MonarchTag = {
    id: "demo-tag-user",
    name: "Demo's note",
    color: "#4A90D9",
  };
  const tags: MonarchTag[] = [demoTag];

  const today = isoDateDaysAgoInMonth(now, 0);
  const d1 = isoDateDaysAgoInMonth(now, 1);
  const d2 = isoDateDaysAgoInMonth(now, 2);
  const d3 = isoDateDaysAgoInMonth(now, 3);
  const d4 = isoDateDaysAgoInMonth(now, 4);

  const initialTxns: MonarchTransaction[] = [
    {
      id: "demo-txn-walmart",
      date: d1,
      amount: -104.37,
      pending: false,
      isRecurring: false,
      accountId: "demo-acc-visa",
      accountName: "Rewards Visa (...4821)",
      merchantName: "WALMART SUPERCENTER",
      categoryId: "demo-cat-shopping",
      categoryName: "Shopping",
      categoryGroupName: "Shopping",
      categoryGroupType: "expense",
      notes: "",
      tags: [],
      needsReview: false,
    },
    {
      id: "demo-txn-target-1",
      date: d2,
      amount: -48.2,
      pending: false,
      isRecurring: false,
      accountId: "demo-acc-visa",
      accountName: "Rewards Visa (...4821)",
      merchantName: "TARGET",
      categoryId: "demo-cat-groceries",
      categoryName: "Groceries",
      categoryGroupName: "Food & Dining",
      categoryGroupType: "expense",
      notes: "Paper towels and snacks",
      tags: [demoTag],
      needsReview: true,
    },
    {
      id: "demo-txn-target-2",
      date: d2,
      amount: -48.5,
      pending: false,
      isRecurring: false,
      accountId: "demo-acc-personal",
      accountName: "Personal Card (...1904)",
      merchantName: "TARGET",
      categoryId: "demo-cat-shopping",
      categoryName: "Shopping",
      categoryGroupName: "Shopping",
      categoryGroupType: "expense",
      notes: "",
      tags: [],
      needsReview: false,
    },
    {
      id: "demo-txn-costco",
      date: d3,
      amount: -132.45,
      pending: false,
      isRecurring: false,
      accountId: "demo-acc-visa",
      accountName: "Rewards Visa (...4821)",
      merchantName: "COSTCO WHOLESALE",
      categoryId: "demo-cat-groceries",
      categoryName: "Groceries",
      categoryGroupName: "Food & Dining",
      categoryGroupType: "expense",
      notes: "Weekly groceries",
      tags: [demoTag],
      needsReview: false,
    },
    {
      id: "demo-txn-tj",
      date: today,
      amount: -64.18,
      pending: true,
      isRecurring: false,
      accountId: "demo-acc-visa",
      accountName: "Rewards Visa (...4821)",
      merchantName: "TRADER JOE'S",
      categoryId: "demo-cat-groceries",
      categoryName: "Groceries",
      categoryGroupName: "Food & Dining",
      categoryGroupType: "expense",
      notes: "",
      tags: [],
      needsReview: false,
    },
    {
      id: "demo-txn-homedepot",
      date: d3,
      amount: -52.9,
      pending: false,
      isRecurring: false,
      accountId: "demo-acc-visa",
      accountName: "Rewards Visa (...4821)",
      merchantName: "THE HOME DEPOT",
      categoryId: "demo-cat-home",
      categoryName: "Home Improvement",
      categoryGroupName: "Home",
      categoryGroupType: "expense",
      notes: "Paint rollers and tape",
      tags: [demoTag],
      needsReview: false,
    },
    {
      id: "demo-txn-chipotle",
      date: d4,
      amount: -18.75,
      pending: false,
      isRecurring: false,
      accountId: "demo-acc-visa",
      accountName: "Rewards Visa (...4821)",
      merchantName: "CHIPOTLE",
      categoryId: "demo-cat-dining",
      categoryName: "Restaurants & Bars",
      categoryGroupName: "Food & Dining",
      categoryGroupType: "expense",
      notes: "Lunch bowls",
      tags: [demoTag],
      needsReview: false,
    },
    {
      id: "demo-txn-amazon",
      date: d4,
      amount: -39.99,
      pending: false,
      isRecurring: false,
      accountId: "demo-acc-visa",
      accountName: "Rewards Visa (...4821)",
      merchantName: "AMZN MKTP US*7X9K",
      categoryId: "demo-cat-shopping",
      categoryName: "Shopping",
      categoryGroupName: "Shopping",
      categoryGroupType: "expense",
      notes: "",
      tags: [],
      needsReview: false,
    },
  ];

  const transactions = new Map(initialTxns.map((t) => [t.id, { ...t }]));
  const splitParentIds = new Set<string>();
  const splitChildrenByParent = new Map<string, string[]>();
  let splitSeq = 1;

  return {
    async login() {
      return { status: "authenticated", token: "demo-token" };
    },
    async getMe() {
      return { id: "demo-user", firstName: "Demo", email: "demo@spentit.app" };
    },
    async getAccounts() {
      return DEMO_ACCOUNTS.map((a) => ({ ...a }));
    },
    async getCategories() {
      return DEMO_CATEGORIES.map((c) => ({ ...c }));
    },
    async getTags() {
      return tags.map((t) => ({ ...t }));
    },
    async createTag(name: string, color = "#4A90D9") {
      const created: MonarchTag = {
        id: `demo-tag-${tags.length + 1}`,
        name,
        color,
      };
      tags.push(created);
      return created;
    },
    async getTransactions(params) {
      return Array.from(transactions.values())
        .filter((t) => {
          if (splitParentIds.has(t.id)) return false;
          if (params.startDate && t.date < params.startDate) return false;
          if (params.endDate && t.date > params.endDate) return false;
          return true;
        })
        .map((t) => ({ ...t, tags: [...t.tags] }));
    },
    async getTransaction(id: string) {
      const t = transactions.get(id);
      if (!t) return null;
      return {
        ...t,
        tags: [...t.tags],
        ...(splitParentIds.has(id) ? { hasSplitTransactions: true } : {}),
      };
    },
    async updateTransaction(id: string, updates: UpdateTransactionParams) {
      const existing = transactions.get(id);
      if (!existing) {
        throw new Error(`Demo transaction not found: ${id}`);
      }
      const nextCatId =
        updates.categoryId !== undefined
          ? updates.categoryId
          : existing.categoryId;
      const nextCat = DEMO_CATEGORIES.find((c) => c.id === nextCatId);
      const next: MonarchTransaction = {
        ...existing,
        categoryId: nextCatId,
        categoryName: nextCat?.name ?? existing.categoryName,
        ...(updates.notes !== undefined ? { notes: updates.notes } : {}),
        ...(updates.needsReview !== undefined
          ? { needsReview: updates.needsReview }
          : {}),
        ...(updates.tagIds !== undefined
          ? {
              tags: updates.tagIds.map(
                (tid) =>
                  tags.find((t) => t.id === tid) ?? {
                    id: tid,
                    name: tid,
                    color: null,
                  }
              ),
            }
          : {}),
      };
      transactions.set(id, next);
      return { ...next, tags: [...next.tags] };
    },
    async splitTransaction(
      transactionId: string,
      splits: ReadonlyArray<MonarchSplitInput>
    ): Promise<MonarchSplitTransaction[]> {
      const parent = transactions.get(transactionId);
      if (!parent) {
        throw new Error(`Demo transaction not found: ${transactionId}`);
      }
      const prev = splitChildrenByParent.get(transactionId) ?? [];
      for (const cid of prev) {
        transactions.delete(cid);
      }
      if (splits.length === 0) {
        splitParentIds.delete(transactionId);
        splitChildrenByParent.delete(transactionId);
        return [];
      }

      splitParentIds.add(transactionId);
      const childIds: string[] = [];
      const created: MonarchSplitTransaction[] = splits.map((s) => {
        const cid = `${transactionId}:split:${splitSeq++}`;
        childIds.push(cid);
        const cat = DEMO_CATEGORIES.find((c) => c.id === s.categoryId);
        transactions.set(cid, {
          id: cid,
          date: parent.date,
          amount: s.amount,
          pending: parent.pending,
          isRecurring: false,
          accountId: parent.accountId,
          accountName: parent.accountName,
          merchantName: s.merchantName,
          categoryId: s.categoryId,
          categoryName: cat?.name ?? null,
          categoryGroupName: cat?.groupName ?? null,
          categoryGroupType: "expense",
          notes: "",
          tags: [],
          needsReview: false,
          isSplitTransaction: true,
        });
        return {
          id: cid,
          merchantName: s.merchantName,
          categoryId: s.categoryId,
          categoryName: cat?.name ?? null,
          amount: s.amount,
          notes: "",
        };
      });
      splitChildrenByParent.set(transactionId, childIds);
      return created;
    },
  };
}

export async function createDemoRuntime(
  now: Date = new Date()
): Promise<DemoRuntime> {
  const memorySecrets = new Map<string, string>();
  const sessionStore = createSessionStore({
    async getItem(key) {
      return memorySecrets.get(key) ?? null;
    },
    async setItem(key, value) {
      memorySecrets.set(key, value);
    },
    async deleteItem(key) {
      memorySecrets.delete(key);
    },
  });
  await sessionStore.setToken("demo-token");

  let guideText: string | null = null;
  const guideStore = createCategoryGuideStore({
    async readText() {
      return guideText;
    },
    async writeText(content) {
      guideText = content;
    },
  });

  const monarch = createDemoMonarchClient(now);
  const repo = createMemoryNoteRepository();
  const motivationStore = createMemoryMotivationStore();

  const parser: AdaptiveNoteParser = {
    async getActiveEngine() {
      return "apple";
    },
    async parse(input: ParseInput) {
      return parseDemoNote(input);
    },
  };

  const sync = createSyncService({
    repo,
    monarch,
    parser,
    getBaseCategoryGuide: () => guideStore.getBaseGuide(),
    tagNameOverride: () => sessionStore.getTagNameOverride(),
    getExcludedAccountIds: () => sessionStore.getExcludedAccountIds(),
  });

  // Seed sample notes so Demo Mode looks immediately alive on open
  const nowIso = now.toISOString();
  const d2 = isoDateDaysAgoInMonth(now, 2);
  const d3 = isoDateDaysAgoInMonth(now, 3);

  await repo.save({
    id: "demo-seed-tie",
    rawText: "Target about $48 paper towels and snacks",
    capturedAt: `${d2}T17:15:00Z`,
    status: "matched_tie",
    parseError: null,
    parserEngine: "apple",
    store: "Target",
    approximateAmount: 48,
    purchasedAt: d2,
    primaryCategoryId: "demo-cat-groceries",
    conciseNote: "Paper towels and snacks",
    parts: [
      {
        categoryId: "demo-cat-groceries",
        amount: 48,
        description: "Paper towels and snacks",
      },
    ],
    claim: {
      monarchTransactionId: "demo-txn-target-1",
      originalCategoryId: "demo-cat-shopping",
      originalNote: "",
      originalNeedsReview: false,
      originalTagIds: [],
      appliedNote: "Paper towels and snacks",
      appliedTagId: "demo-tag-user",
      claimedAt: `${d2}T18:00:00Z`,
      matchedMerchantName: "TARGET",
      matchedAccountName: "Rewards Visa (...4821)",
      matchedAmount: -48.2,
      matchedDate: d2,
      matchedCategoryId: "demo-cat-groceries",
      matchedCategoryName: "Groceries",
      matchedPending: false,
    },
    excludedTransactionIds: [],
    tieCandidateIds: ["demo-txn-target-1", "demo-txn-target-2"],
    updatedAt: `${d2}T18:00:00Z`,
  });

  await repo.save({
    id: "demo-seed-costco",
    rawText: "Costco $132 weekly groceries",
    capturedAt: `${d3}T14:20:00Z`,
    status: "matched",
    parseError: null,
    parserEngine: "apple",
    store: "Costco",
    approximateAmount: 132,
    purchasedAt: d3,
    primaryCategoryId: "demo-cat-groceries",
    conciseNote: "Weekly groceries",
    parts: [
      {
        categoryId: "demo-cat-groceries",
        amount: 132,
        description: "Weekly groceries",
      },
    ],
    claim: {
      monarchTransactionId: "demo-txn-costco",
      originalCategoryId: "demo-cat-shopping",
      originalNote: "",
      originalNeedsReview: false,
      originalTagIds: [],
      appliedNote: "Weekly groceries",
      appliedTagId: "demo-tag-user",
      claimedAt: `${d3}T15:00:00Z`,
      matchedMerchantName: "COSTCO WHOLESALE",
      matchedAccountName: "Rewards Visa (...4821)",
      matchedAmount: -132.45,
      matchedDate: d3,
      matchedCategoryId: "demo-cat-groceries",
      matchedCategoryName: "Groceries",
      matchedPending: false,
    },
    excludedTransactionIds: [],
    tieCandidateIds: [],
    updatedAt: `${d3}T15:00:00Z`,
  });

  await repo.save({
    id: "demo-seed-waiting",
    rawText:
      "Trader Joe's $64, $20 gifts and the rest groceries",
    capturedAt: nowIso,
    status: "parsed_pending_match",
    parseError: null,
    parserEngine: "apple",
    store: "Trader Joe's",
    approximateAmount: 64,
    purchasedAt: getLocalIsoDate(now),
    primaryCategoryId: "demo-cat-groceries",
    conciseNote: "$20 Gifts, rest Groceries",
    parts: [
      { categoryId: "demo-cat-gifts", amount: 20, description: "Gifts" },
      {
        categoryId: "demo-cat-groceries",
        amount: null,
        description: "Groceries",
      },
    ],
    claim: null,
    excludedTransactionIds: [],
    tieCandidateIds: [],
    updatedAt: nowIso,
  });

  await repo.setSyncMetadata({
    lastSyncSucceededAt: nowIso,
    lastSyncError: null,
  });

  return {
    monarch,
    repo,
    motivationStore,
    sessionStore,
    guideStore,
    parser,
    sync,
  };
}

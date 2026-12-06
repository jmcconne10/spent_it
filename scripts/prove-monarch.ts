#!/usr/bin/env node
/**
 * Opt-in live CLI proof for Spent It's Monarch Money TypeScript client (Milestone 1, Slice 1.4).
 *
 * Read-only by default. Pass `--write-txn <id>` to test writing category, appended note,
 * per-person tag, and `needsReview` onto one safe transaction and immediately reverting it.
 */
import crypto from "node:crypto";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { createMonarchClient } from "../src/monarch/client.ts";
import { generateTotp } from "../src/monarch/totp.ts";

interface CliOptions {
  help: boolean;
  days: number;
  writeTxnId: string | null;
  writeCategoryId: string | null;
  printToken: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    help: false,
    days: 14,
    writeTxnId: null,
    writeCategoryId: null,
    printToken: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else if (arg === "--days" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[++i] ?? "14", 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        opts.days = parsed;
      }
    } else if (arg === "--write-txn" && argv[i + 1]) {
      opts.writeTxnId = argv[++i] ?? null;
    } else if (arg === "--write-category" && argv[i + 1]) {
      opts.writeCategoryId = argv[++i] ?? null;
    } else if (arg === "--print-token") {
      opts.printToken = true;
    }
  }

  return opts;
}

function printUsage(): void {
  console.log(`Usage: npm run prove:monarch -- [options]

Options:
  --days <n>                Days of transaction history to read (default: 14)
  --write-txn <id>          Run a safe write + immediate revert test on one transaction ID
  --write-category <catId>  Optional alternate category ID to test during --write-txn
  --print-token             Print the session token so you can reuse MONARCH_TOKEN
  -h, --help                Show this help

Environment variables (optional — interactive prompts are used if omitted):
  MONARCH_TOKEN             Reuse an existing session token (skips login)
  MONARCH_EMAIL             Monarch account email
  MONARCH_PASSWORD          Monarch account password
  MONARCH_MFA_SECRET        Base32 TOTP seed (auto-generates 6-digit MFA code)
  MONARCH_DEVICE_UUID       Stable Device-UUID header (generated if omitted)
`);
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function promptLine(label: string): Promise<string> {
  input.resume();
  const rl = readline.createInterface({ input, output });
  try {
    return (await rl.question(label)).trim();
  } finally {
    rl.close();
  }
}

async function promptSecret(label: string): Promise<string> {
  if (!input.isTTY) {
    return promptLine(label);
  }

  output.write(label);
  return await new Promise<string>((resolve) => {
    const chars: string[] = [];
    input.setRawMode(true);
    input.resume();
    input.setEncoding("utf8");

    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          input.off("data", onData);
          input.setRawMode(false);
          input.pause();
          output.write("\n");
          resolve(chars.join(""));
          return;
        }
        if (ch === "\u0003") {
          input.off("data", onData);
          input.setRawMode(false);
          output.write("\n");
          process.exit(130);
        }
        if (ch === "\u007f" || ch === "\b") {
          chars.pop();
        } else {
          chars.push(ch);
        }
      }
    };

    input.on("data", onData);
  });
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printUsage();
    return;
  }

  const deviceUuid = process.env.MONARCH_DEVICE_UUID || crypto.randomUUID();
  const existingToken = process.env.MONARCH_TOKEN;

  const client = createMonarchClient({
    token: existingToken,
    deviceUuid,
  });

  console.log(`Device-UUID: ${deviceUuid}`);

  if (!existingToken) {
    const email =
      process.env.MONARCH_EMAIL || (await promptLine("Monarch email: "));
    const password =
      process.env.MONARCH_PASSWORD ||
      (await promptSecret("Monarch password: "));

    const mfaSecretEnv = process.env.MONARCH_MFA_SECRET?.trim();
    console.log("Logging in to https://api.monarch.com/auth/login/ ...");
    let loginResult = await client.login({
      email,
      password,
      ...(mfaSecretEnv ? { mfaCode: generateTotp(mfaSecretEnv) } : {}),
    });

    if (loginResult.status === "mfa_required") {
      console.log(`Monarch requested MFA (${loginResult.method}).`);
      if (loginResult.method === "email_otp") {
        const code = await promptLine(
          "Monarch emailed a verification code. Enter code: "
        );
        console.log("Submitting email verification code...");
        loginResult = await client.login({ email, password, emailOtp: code });
      } else {
        const rawEntry = (
          await promptSecret(
            "Enter 6-digit MFA code OR paste your Base32 TOTP seed (masked): "
          )
        ).trim();
        const compact = rawEntry.replace(/\s+/g, "");
        const mfaCode = /^\d{6}$/.test(compact)
          ? compact
          : generateTotp(compact);
        console.log("Submitting 6-digit TOTP code...");
        loginResult = await client.login({ email, password, mfaCode });
      }
    }

    if (loginResult.status !== "authenticated") {
      throw new Error("Authentication did not complete after MFA step.");
    }

    console.log(
      opts.printToken
        ? `Authenticated! Token: ${loginResult.token}`
        : `Authenticated! (token length: ${loginResult.token.length})`
    );
  } else {
    console.log("Using MONARCH_TOKEN from environment.");
  }

  const me = await client.getMe();
  const derivedTagName = `${me.firstName}'s note`;
  console.log(
    `\nProfile (me): id=${me.id} firstName="${me.firstName}" email=${me.email}`
  );
  console.log(`Derived per-person tag: "${derivedTagName}"`);

  const categories = await client.getCategories();
  console.log(`\nCategories: ${categories.length} total`);
  for (const cat of categories.slice(0, 10)) {
    console.log(`  - ${cat.id}: ${cat.name} (${cat.groupName ?? "ungrouped"})`);
  }

  const tags = await client.getTags();
  console.log(`\nTags: ${tags.length} total`);
  for (const tag of tags) {
    console.log(`  - ${tag.id}: ${tag.name} (${tag.color ?? "no color"})`);
  }

  const end = new Date();
  const start = new Date(end.getTime() - opts.days * 24 * 60 * 60 * 1000);
  const startDate = formatDate(start);
  const endDate = formatDate(end);

  const txns = await client.getTransactions({ startDate, endDate });
  const postedExpenses = txns.filter((t) => !t.pending && t.amount < 0);
  console.log(
    `\nTransactions (${startDate}..${endDate}): ${txns.length} total, ${postedExpenses.length} posted expenses`
  );
  for (const txn of postedExpenses.slice(0, 10)) {
    const tagList = txn.tags.map((t) => t.name).join(", ") || "none";
    console.log(
      `  - ${txn.id} | ${txn.date} | $${Math.abs(txn.amount).toFixed(2)} | ${txn.merchantName} | cat=${txn.categoryId ?? "none"} | needsReview=${txn.needsReview} | tags=[${tagList}]`
    );
  }

  if (!opts.writeTxnId) {
    console.log(
      "\nRead-only proof complete! Re-run with `--write-txn <id>` to test writing and reverting one safe transaction."
    );
    return;
  }

  const before = await client.getTransaction(opts.writeTxnId);
  if (!before) {
    throw new Error(`Transaction not found: ${opts.writeTxnId}`);
  }

  console.log("\nTarget transaction BEFORE write:");
  console.log(JSON.stringify(before, null, 2));

  const confirm = (
    await promptLine(
      `Proceed with temporary test write + immediate revert on ${before.id}? (y/N): `
    )
  ).toLowerCase();
  if (confirm !== "y") {
    console.log("Aborted write test.");
    return;
  }

  let userTag = tags.find(
    (t) => t.name.toLowerCase() === derivedTagName.toLowerCase()
  );
  if (!userTag) {
    console.log(`Creating missing tag "${derivedTagName}" ...`);
    userTag = await client.createTag(derivedTagName);
  }

  const originalTagIds = before.tags.map((t) => t.id);
  const nextTagIds = Array.from(new Set([...originalTagIds, userTag.id]));
  const proofMarker = "[Spent It API proof]";
  const nextNotes = before.notes
    ? `${before.notes}\n${proofMarker}`
    : proofMarker;
  const nextCategoryId = opts.writeCategoryId ?? before.categoryId;

  try {
    console.log("\nApplying temporary test update...");
    await client.updateTransaction(before.id, {
      categoryId: nextCategoryId,
      notes: nextNotes,
      needsReview: true,
      tagIds: nextTagIds,
    });

    const afterWrite = await client.getTransaction(before.id);
    console.log("Re-fetched AFTER write:");
    console.log(JSON.stringify(afterWrite, null, 2));

    if (!afterWrite?.notes.includes(proofMarker)) {
      throw new Error("Expected proof marker in transaction notes after write.");
    }
    if (!afterWrite.tags.some((t) => t.id === userTag.id)) {
      throw new Error("Expected per-person tag on transaction after write.");
    }
    if (!afterWrite.needsReview) {
      throw new Error("Expected needsReview=true after write.");
    }
    console.log("Write verified cleanly!");
  } finally {
    console.log("\nReverting transaction back to exact pre-claim snapshot...");
    await client.updateTransaction(before.id, {
      categoryId: before.categoryId,
      notes: before.notes,
      needsReview: before.needsReview,
      tagIds: originalTagIds,
    });

    const afterRevert = await client.getTransaction(before.id);
    console.log("Re-fetched AFTER revert:");
    console.log(JSON.stringify(afterRevert, null, 2));
  }

  console.log("\nWrite + revert proof complete!");
}

main().catch((err) => {
  console.error("\nMonarch proof failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});

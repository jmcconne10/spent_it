import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import appConfig from "../../../app.config.ts";
import { APP_VERSION, APP_VERSION_LABEL, IOS_BUILD_NUMBER } from "../version.ts";

describe("app version consistency", () => {
  it("keeps src/app/version.ts, package.json, and app.config.ts in sync", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "package.json"), "utf8")
    ) as { version: string };

    expect(pkg.version).toBe(APP_VERSION);
    expect(appConfig.version).toBe(APP_VERSION);
    expect(appConfig.ios?.buildNumber).toBe(IOS_BUILD_NUMBER);
    expect(APP_VERSION_LABEL).toBe(`v${APP_VERSION} (${IOS_BUILD_NUMBER})`);
  });
});

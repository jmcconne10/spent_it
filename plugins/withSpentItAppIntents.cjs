const fs = require("node:fs");
const path = require("node:path");
const { withXcodeProject, IOSConfig } = require("@expo/config-plugins");

/**
 * Adds LogPurchaseIntent.swift directly to the main SpentIt iOS app target
 * so Apple's AppIntents metadata processor indexes AppShortcuts for Siri & Shortcuts.
 */
module.exports = function withSpentItAppIntents(config) {
  return withXcodeProject(config, (mod) => {
    const projectRoot = mod.modRequest.projectRoot;
    const platformRoot = mod.modRequest.platformProjectRoot;
    const projectName = mod.modRequest.projectName || "SpentIt";

    const srcFile = path.join(
      projectRoot,
      "modules",
      "spent-it-native",
      "app-intents",
      "LogPurchaseIntent.swift"
    );
    const destDir = path.join(platformRoot, projectName);
    const destFile = path.join(destDir, "LogPurchaseIntent.swift");

    fs.mkdirSync(destDir, { recursive: true });
    fs.copyFileSync(srcFile, destFile);

    const project = mod.modResults;
    const relativePath = `${projectName}/LogPurchaseIntent.swift`;
    if (!project.hasFile(relativePath)) {
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
        filepath: relativePath,
        groupName: projectName,
        project,
      });
    }

    return mod;
  });
};

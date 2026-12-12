const fs = require("node:fs");
const path = require("node:path");
const { withXcodeProject } = require("@expo/config-plugins");

const WIDGET_TARGET_NAME = "SpentItWidgets";
const WIDGET_BUNDLE_ID = "com.joemcconnell.spentit.widgets";
const APP_GROUP_ID = "group.com.joemcconnell.spentit";

function buildWidgetInfoPlist(version, buildNumber) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>$(DEVELOPMENT_LANGUAGE)</string>
  <key>CFBundleDisplayName</key>
  <string>Spent It</string>
  <key>CFBundleExecutable</key>
  <string>$(EXECUTABLE_NAME)</string>
  <key>CFBundleIdentifier</key>
  <string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>$(PRODUCT_NAME)</string>
  <key>CFBundlePackageType</key>
  <string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>
  <key>CFBundleShortVersionString</key>
  <string>${version}</string>
  <key>CFBundleVersion</key>
  <string>${buildNumber}</string>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionPointIdentifier</key>
    <string>com.apple.widgetkit-extension</string>
  </dict>
</dict>
</plist>
`;
}

function buildWidgetEntitlements() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.application-groups</key>
  <array>
    <string>${APP_GROUP_ID}</string>
  </array>
</dict>
</plist>
`;
}

function applyWidgetBuildSettings(project, targetUuid, version, buildNumber) {
  const configurations = project.pbxXCBuildConfigurationSection();
  const targetConfigListUuid =
    project.pbxNativeTargetSection()[targetUuid].buildConfigurationList;
  const targetConfigList =
    project.pbxXCConfigurationList()[targetConfigListUuid];
  const targetConfigUuids = new Set(
    targetConfigList.buildConfigurations.map((c) => c.value)
  );

  for (const key of Object.keys(configurations)) {
    if (!targetConfigUuids.has(key)) {
      continue;
    }
    const settings = configurations[key].buildSettings;
    settings.PRODUCT_BUNDLE_IDENTIFIER = `"${WIDGET_BUNDLE_ID}"`;
    settings.INFOPLIST_FILE = `"${WIDGET_TARGET_NAME}/Info.plist"`;
    settings.CODE_SIGN_ENTITLEMENTS = `"${WIDGET_TARGET_NAME}/SpentItWidgets.entitlements"`;
    settings.MARKETING_VERSION = `"${version}"`;
    settings.CURRENT_PROJECT_VERSION = `"${buildNumber}"`;
    settings.IPHONEOS_DEPLOYMENT_TARGET = "16.4";
    settings.SWIFT_VERSION = "5.0";
    settings.TARGETED_DEVICE_FAMILY = '"1"';
    settings.GENERATE_INFOPLIST_FILE = "NO";
    settings.SKIP_INSTALL = "YES";
    settings.APPLICATION_EXTENSION_API_ONLY = "YES";
    settings.LD_RUNPATH_SEARCH_PATHS =
      '"$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"';
    settings.SWIFT_EMIT_LOC_STRINGS = "YES";
    settings.CODE_SIGN_STYLE = "Automatic";
  }
}

/**
 * Adds the native SwiftUI SpentItWidgets WidgetKit extension target to SpentIt.xcodeproj.
 */
module.exports = function withSpentItWidgets(config) {
  return withXcodeProject(config, (mod) => {
    const projectRoot = mod.modRequest.projectRoot;
    const platformRoot = mod.modRequest.platformProjectRoot;
    const version = config.version || "1.0.0";
    const buildNumber = config.ios?.buildNumber || "1";

    const destDir = path.join(platformRoot, WIDGET_TARGET_NAME);
    fs.mkdirSync(destDir, { recursive: true });

    const srcSwift = path.join(
      projectRoot,
      "modules",
      "spent-it-native",
      "widgets",
      "SpentItWidgets.swift"
    );
    fs.copyFileSync(srcSwift, path.join(destDir, "SpentItWidgets.swift"));
    fs.writeFileSync(
      path.join(destDir, "Info.plist"),
      buildWidgetInfoPlist(version, buildNumber)
    );
    fs.writeFileSync(
      path.join(destDir, "SpentItWidgets.entitlements"),
      buildWidgetEntitlements()
    );

    const project = mod.modResults;
    const existingTarget = project.pbxTargetByName(WIDGET_TARGET_NAME);
    if (existingTarget) {
      const targetEntry = Object.entries(
        project.pbxNativeTargetSection()
      ).find(([, val]) => val === existingTarget);
      if (targetEntry) {
        applyWidgetBuildSettings(project, targetEntry[0], version, buildNumber);
      }
      return mod;
    }

    const widgetGroup = project.addPbxGroup(
      ["SpentItWidgets.swift", "Info.plist", "SpentItWidgets.entitlements"],
      WIDGET_TARGET_NAME,
      WIDGET_TARGET_NAME
    );

    const mainGroupId = project.getFirstProject().firstProject.mainGroup;
    project.addToPbxGroup(widgetGroup.uuid, mainGroupId);

    // Ensure PBXTargetDependency / PBXContainerItemProxy sections exist so
    // xcode's addTarget wires the SpentIt -> SpentItWidgets target dependency.
    project.hash.project.objects.PBXTargetDependency =
      project.hash.project.objects.PBXTargetDependency || {};
    project.hash.project.objects.PBXContainerItemProxy =
      project.hash.project.objects.PBXContainerItemProxy || {};

    const target = project.addTarget(
      WIDGET_TARGET_NAME,
      "app_extension",
      WIDGET_TARGET_NAME,
      WIDGET_BUNDLE_ID
    );

    project.addBuildPhase(
      ["SpentItWidgets.swift"],
      "PBXSourcesBuildPhase",
      "Sources",
      target.uuid
    );
    project.addBuildPhase(
      [],
      "PBXResourcesBuildPhase",
      "Resources",
      target.uuid
    );
    project.addBuildPhase(
      [],
      "PBXFrameworksBuildPhase",
      "Frameworks",
      target.uuid
    );

    project.addFramework("WidgetKit.framework", {
      target: target.uuid,
      link: true,
    });
    project.addFramework("SwiftUI.framework", {
      target: target.uuid,
      link: true,
    });

    applyWidgetBuildSettings(project, target.uuid, version, buildNumber);

    return mod;
  });
};

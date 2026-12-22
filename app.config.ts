import type { ExpoConfig } from "expo/config";

const BUNDLE_ID = "com.joemcconnell.spentit";
const APP_GROUP_ID = "group.com.joemcconnell.spentit";

const config: ExpoConfig = {
  name: "Spent It",
  slug: "spent-it",
  version: "1.1.2",
  icon: "./assets/icon.png",
  orientation: "portrait",
  scheme: "spentit",
  userInterfaceStyle: "automatic",
  ios: {
    bundleIdentifier: BUNDLE_ID,
    buildNumber: "11",
    supportsTablet: false,
    entitlements: {
      "com.apple.security.application-groups": [APP_GROUP_ID],
    },
    infoPlist: {
      NSFaceIDUsageDescription:
        "Spent It uses Face ID to protect your purchase log and Monarch Money session.",
      ITSAppUsesNonExemptEncryption: false,
      LSApplicationQueriesSchemes: ["monarchmoney"],
      UIBackgroundModes: ["fetch"],
    },
  },
  plugins: [
    [
      "expo-build-properties",
      {
        ios: {
          useFrameworks: "dynamic",
        },
      },
    ],
    "expo-sqlite",
    "expo-secure-store",
    [
      "expo-local-authentication",
      {
        faceIDPermission:
          "Spent It uses Face ID to protect your purchase log and Monarch Money session.",
      },
    ],
    "expo-background-task",
    "./plugins/withSpentItAppIntents.cjs",
    "./plugins/withSpentItWidgets.cjs",
  ],
  extra: {
    appGroupId: APP_GROUP_ID,
  },
};

export default config;

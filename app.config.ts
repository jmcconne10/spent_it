import fs from "node:fs";
import path from "node:path";
import type { ExpoConfig } from "expo/config";

const BUNDLE_ID = "com.joemcconnell.spentit";
const APP_GROUP_ID = "group.com.joemcconnell.spentit";
const googleServicesPath = path.resolve(
  __dirname,
  "GoogleService-Info.plist"
);
const hasGoogleServices = fs.existsSync(googleServicesPath);

const config: ExpoConfig = {
  name: "Spent It",
  slug: "spent-it",
  version: "1.0.3",
  icon: "./assets/icon.png",
  orientation: "portrait",
  scheme: "spentit",
  userInterfaceStyle: "automatic",
  ios: {
    bundleIdentifier: BUNDLE_ID,
    buildNumber: "4",
    supportsTablet: false,
    ...(hasGoogleServices
      ? { googleServicesFile: "./GoogleService-Info.plist" }
      : {}),
    entitlements: {
      "com.apple.security.application-groups": [APP_GROUP_ID],
      "com.apple.developer.devicecheck.appattest-environment": "production",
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
    ...(hasGoogleServices
      ? ["@react-native-firebase/app", "@react-native-firebase/app-check"]
      : []),
  ],
  extra: {
    appGroupId: APP_GROUP_ID,
    firebaseConfigured: hasGoogleServices,
  },
};

export default config;

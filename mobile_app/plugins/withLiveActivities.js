/**
 * Config Plugin: withLiveActivities
 * 向 iOS Info.plist 注入 Live Activities 所需权限。
 * 在每次 `expo prebuild` 后自动生效，无需手动修改 plist。
 */
const fs = require("fs");
const path = require("path");
const { withAppDelegate, withInfoPlist } = require('@expo/config-plugins');

const withLiveActivities = (config) => {
  config = withAppDelegate(config, mod => {
    let source = mod.modResults.contents;
    if (!source.includes("private func registerReminderCleanup()")) {
      const member = "  var window:";
      const launch = "    let delegate = ReactNativeDelegate()";
      if (!source.includes(member) || !source.includes(launch)) throw new Error("Unexpected Expo AppDelegate template");
      const hooks = fs.readFileSync(path.join(__dirname, "reminderCleanup.swift.inc"), "utf8");
      mod.modResults.contents = "import BackgroundTasks\nimport UserNotifications\n" +
        source.replace(member, hooks + member).replace(launch, "    registerReminderCleanup()\n" + launch);
    }
    return mod;
  });
  return withInfoPlist(config, (config) => {
    // 开启 Live Activities 支持（必须）
    config.modResults['NSSupportsLiveActivities'] = true;
    // 开启高频更新支持（可选，支持 ActivityKit 每秒刷新）
    config.modResults['NSSupportsLiveActivitiesFrequentUpdates'] = true;
    return config;
  });
};

module.exports = withLiveActivities;

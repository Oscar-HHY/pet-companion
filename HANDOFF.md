# Pet Companion (萌宠无忧) — Handoff

**Last updated:** 2026-12-31 (session 22)
**Status:** v1.1.0 (build 5) is live. v1.2.0 (build 8, `b932910` on `feature/multi-pet`) was submitted for review 2026-12-24; its current review state was not checked. **The next update (calendar, care plans, pet theme colours, calendar widget with month buttons, reminder/avatar fixes) is on `feature/calendar-theme`: backend live, simulator-tested, not tried on a real phone.** The user has no open request; they will bring the next one.

**Next step (continue here), on `feature/calendar-theme`:**
1. Install a Release build on the phone (cable) and check: reminders arriving with pictures; calendar widget medium, large and month buttons; tinted Home Screen mode (dots rely on filled vs hollow); background cleanup of delivered reminders; Live Activity photo fallback; chat header colour.
2. Do not bump the version or archive until 1.2.0 is out. Build must be **9+**.

**1.2.0 release:** release mode is Manual, so after approval the user presses 发布 in App Store Connect; if rejected, read the message in App 审核. Ship **before 2027-03-29** (Memory Palace links in 1.1.0 start expiring). After it is live, merge `feature/multi-pet` into `main` and push. Not verified on a phone: two pets on the Lock Screen, real AI note and Save Image in the recap, battery/memory/reduce motion. **The app repo must stay public** (GitHub Issues is the App Store Support URL).

**Waiting on the user:**
- Look in App Store Connect whether 1.2.0 is approved, then press 发布 (carry-over).
- Optional (carry-over): ask GitHub Support (as Oscar-HHY) to purge cached old commits of `pet-companion`; they still open by direct link and show personal details and an unused old reviewer password.
- Optional (carry-over): ask Aliyun/Tencent Cloud filing support whether an individual may file an app with community, chat and AI. No mainland migration before that answer.
- Local backup of old history and secrets: `~/Desktop/Pet_Companionship_backup_20261224` (never upload).

- **Unlimited generation list** (`public.ai_unlimited_users`, server-only): listed accounts skip the 10-per-24h picture limit (chat 30/day and OCR 20/day unchanged). **Add others only when the user names the account**: `insert into public.ai_unlimited_users (user_id) select id from auth.users where email = '<email>';`
- **Simulator widget tests**: sign with "Apple Development" (ad hoc signing makes the pet choice fail). To see another time of day, boot with `SIMCTL_CHILD_TZ=<zone> xcrun simctl boot <id>`. The simulator's App Group still holds test pets (虎虎, 蓝蓝, 小白): don't open the normal app there with a real account.
- Device build: `cd mobile_app/ios && xcodebuild -workspace mobileapp.xcworkspace -scheme mobileapp -configuration Release -destination 'generic/platform=iOS' -derivedDataPath ~/Library/Caches/pet-combined-build/dd -allowProvisioningUpdates build`, then `xcrun devicectl device install app --device <IPHONE_DEVICE_ID> <dd>/Build/Products/Release-iphoneos/mobileapp.app`. Never build under `/tmp`.
- **Widget size limit**: iOS refuses a timeline archive over roughly 10 MB (grey placeholder). Pet widget worst case is 8.0 MB; re-measure before adding frames or entries (grep "Widget size limit" in the archive).
- Any future app change: bump build to **9+** (build numbers can't be reused in ASC), archive → upload → submit.
- **Reply to the user in Chinese.**

---

## How to resume next session

In Claude Code: `cd ~/Desktop/Pet_Companionship`, then:

> "Read `HANDOFF.md` and continue from where we left off."

- **Supabase**: use the Supabase MCP tools (`apply_migration`, `execute_sql`, `get_advisors`, `deploy_edge_function`, `get_logs`). **The supabase CLI is NOT installed on this Mac.** Edge functions are deployed via MCP `deploy_edge_function` with files `<fn>/index.ts` + `_shared/{ai,auth,usage}.ts`, `verify_jwt: true`.
- **Deno type-check** (no global deno): `~/.npm/_npx/7eac5a3a53225c60/node_modules/@deno/darwin-arm64/deno check supabase/functions/<fn>/index.ts`
- **Save tokens (user rule, 2026-12-23)**: applies to Claude and Codex. Limits live in `.claude/settings.json`, `.codex/config.toml`, `AGENTS.md`. Batch fixes into one Codex run, print only errors from builds, read line ranges and diffs instead of whole files.
- **Workflow (user preference)**: Claude writes specs/migrations and reviews; **Codex implements code** via `codex exec -s workspace-write -C ~/Desktop/Pet_Companionship -o <result.md> - < <task.md>` (codex at `~/.npm-global/bin/codex`).
- **Simulator**: iPhone 17 (`E40E03D2-D13A-489F-945D-F9586AD1FA18`); Metro: `cd mobile_app && npx expo start --clear --port 8081`.
- **Real device (cable)**: user's iPhone (iPhone17,3), command in Next step 2. Release builds keep working after unplugging.
- **Upload without Organizer**: `xcodebuild -exportArchive -archivePath <xcarchive> -exportOptionsPlist <plist: method app-store-connect, destination upload, teamID HW5J57WXQ8, signingStyle automatic> -exportPath <tmp> -allowProvisioningUpdates`.
- **Credentials not in git**: reviewer password is in `HANDOFF.secrets.local.md` (gitignored, local only).

---

## Release how-to

### Production archive command
```
cd mobile_app/ios
rm -rf build/mobileapp.xcarchive
xcodebuild -workspace mobileapp.xcworkspace -scheme mobileapp -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$PWD/build/mobileapp.xcarchive" \
  -allowProvisioningUpdates archive
open build/mobileapp.xcarchive   # Organizer → Distribute App → App Store Connect → Upload
```
"Upload Symbols Failed" warnings for React/Hermes/ReactNativeDependencies are benign.

### ⚠ Build-number gotcha
Main app `ios/mobileapp/Info.plist` **hardcodes `CFBundleVersion`**; the Live Activity extension uses `$(CURRENT_PROJECT_VERSION)`. Bump BOTH:
1. `sed -i '' 's/CURRENT_PROJECT_VERSION = N;/CURRENT_PROJECT_VERSION = N+1;/g' ios/mobileapp.xcodeproj/project.pbxproj`
2. `/usr/libexec/PlistBuddy -c "Set :CFBundleVersion N+1" ios/mobileapp/Info.plist`

---

## Decisions already locked in

| Topic | Choice |
|---|---|
| Bundle ID | `com.beichen.petcompanion` (+ `.CompanionLiveActivityExtension`) |
| App Store name | zh-Hans (primary) **萌宠无忧** · en-US **Pet Companion: Care & Memory** |
| Device support | iPhone-only |
| Xcode | `ios/mobileapp.xcworkspace`, scheme `mobileapp`, Automatic signing, `DEVELOPMENT_TEAM=HW5J57WXQ8` |
| Apple Developer Program | Individual, Team `HW5J57WXQ8`, Apple ID `<APPLE_ID>`, renews 2027-05-29 |
| Release mode | **Manual release** |
| Age rating / price | 13+ / Free |
| Privacy Policy URL | `https://oscar-hhy.github.io/pet-companion-privacy/` (separate repo) |
| Support | in-app `somethingimportant002@gmail.com`; App Store Support URL = GitHub Issues of `Oscar-HHY/pet-companion` |
| Reviewer accounts | `<REVIEWER_1_EMAIL>`, `<REVIEWER_2_EMAIL>` (real values in `HANDOFF.secrets.local.md`; `<REVIEWER_PASSWORD>` placeholder in committed docs). UUIDs `<REVIEWER_1_UUID>` / `<REVIEWER_2_UUID>` |
| Supabase | project `pzozanrirwjnlrgvqlzj`, AWS Seoul, Postgres 17, **Free plan** |
| RLS | `pets`/`pet_activities` SELECT public to authenticated, writes owner-only; health/medical/vaccine/weight/memory/AI tables owner-only; `ai_usage_events` service-role only |
| `pets` | several pets per user since 1.2.0 |
| Storage | `pets`, `avatars` public; `memory_media`, `medical_reports` private (signed URLs); paths `${userId}/…`, owner-folder-scoped writes |
| AI | Volcengine Ark (see above); data leaves Seoul to Beijing for AI processing — disclosed in-app + PRIVACY.md §4 |
| Mainland China App Store | **Not pursued**: needs ICP and app filing, a mainland backend, and maybe a company entity. Details: grep "Mainland China row" in the archive |

---

## Next update — session 20 (2026-12-30), backend live, tried in the simulator

User decisions: the calendar is our own widget only (no Apple Calendar sync); the theme colour changes the **whole app**; plans are per pet and the setup page must stress which pet it is for; "also apply to other pets" is optional.

Main files: `theme/petTheme.ts`, `components/CareCalendar.tsx`, `components/CarePlanSection.tsx`, `utils/{careCalendar,carePlans}.ts`, `services/{dewormingReminders,notifications,petWidget}.ts`, widget Swift in `ios/CompanionLiveActivityExtension/`. An uncleared monthly or deworming reminder is dropped after 7 days (`GRACE_DAYS`) and returns next cycle. Full table: grep "Behaviour" in the archive.

- **Notification limits**: iOS keeps 64 pending; we use at most 60 including vaccinations. With many daily plans, a plan falls back to a fixed daily repeat that rings even when already done.
- **Delivered-notification cleanup is best effort**: iOS decides when the background task (`com.beichen.petcompanion.reminder-cleanup`) runs, so removal can be later than 7 days if the app isn't opened.
- `AppDelegate.swift` and `Info.plist` changes are mirrored in `plugins/withLiveActivities.js` and `app.json`; change both sides together.
- **Not checked**: `delete-account` v12 has not been called; larger text sizes in the widget. Session 21 checks are in the archive.

## Session 22 (2026-12-31) — simulator pass, fixes, month buttons

| What | Files (`mobile_app/src` unless noted) | Detail |
|---|---|---|
| Expired pixel avatar | `screens/PetProfileScreen.tsx`, `services/notifications.ts` | Download needs status 200, then falls back to the pet photo; a bad cached file is removed. A picture failure no longer blocks a reminder |
| Reminder sync | `services/dewormingReminders.ts` | One failing reminder no longer stops the rest |
| Theme gaps | `components/PetAvatar.tsx`, `navigation/BottomTabNavigator.tsx`, `screens/ChatDetailScreen.tsx` | Header titles, menu icon and the happy badge follow the pet colour |
| Month buttons | `ios/CompanionLiveActivityExtension/CareCalendarWidget.swift` | Large widget, iOS 17+: ‹ ›, 本月; previous month to +3, the range `petWidget.ts` stores. Keys `careMonthOffset` / `careMonthDay` in the App Group; resets at midnight by design (not tested). iOS 16 not tested |

- **A `.disabled` widget button opens the app when tapped.** The arrows are only dimmed at the limits; the intent clamps the month.
- **`hermesc`**: `ios/Pods/hermes-engine/destroot/bin/hermesc` was replaced with the official copy (sha512 verified) and a Release build passed. `Pods/` is not in git, so a reinstall may bring the problem back: grep "hermesc" in the archive.
- Simulator state left changed: notifications allowed, selected pet is 虎虎. An older test app `local.uitests.xctrunner` is still installed there.

## v1.2.0 — still useful

- Shared data: App Group `group.com.beichen.petcompanion`, folder `PetCompanion/` (`pet.json` + pictures), written by `petWidget.ts` → native `syncPet`; `clearPet` on sign-out.
- **Known gaps**: if the app is killed during a companion session, the Live Activity keeps running and the app no longer shows it. `pets.pixel_avatar_url` is a temporary Ark URL, so avatars are lost on reinstall or a new phone.
- Widget animation, idle sheet timing and the `Button(intent:)` gotcha: grep "v1.2.0 (build 8)" in `HANDOFF_ARCHIVE.md`.

---

## Open items (non-blocking, cumulative)

0. **Ark model retirements**: image models are NOT auto-migrated and calls just fail. Check https://docs.volcengine.com/docs/ark/model-deprecation-notice regularly for `doubao-seedream-5-0-flash-260915` (constant in `generate-pixel-pet`) and `doubao-seed-2-1-lite-260915` (`AI_CHAT_MODEL` / `AI_VISION_MODEL` secrets). A new model must be activated in the Ark console before switching.

1. **Supabase Free tier**: auto-pauses after ~1 week idle; **no automated backups**. Consider Pro ($25/mo) before growth.
2. **Leaked-password protection**: Pro-only, can't enable on Free.
3. **Performance advisors** (not bugs at current scale): RLS policies calling `auth.uid()` per row, unindexed FKs. List: archive.
More open items (SMTP, permission strings, DB password rotation, monetization, CocoaPods), maintainability to-dos and Xcode signing gotchas: end of `HANDOFF_ARCHIVE.md`. CocoaPods is not usable on this Mac, so no new native modules.

---

## Git

- `feature/calendar-theme` branches from `feature/multi-pet`. `main` was last pushed 2026-12-24.
- `Oscar-HHY/pet-companion` is **public** and stays so (user decision). **Wrap-up commits are pushed automatically** after a secrets check; no force-push. Commits use the GitHub noreply address (repo-local `user.email`).
- Git auth: `gh auth git-credential`, gh logged in as **Oscar-HHY**. The old **Oscar2721** credential has no access here.
- Untracked `ChatGPT Image Oct 11, 2026, 03_27_57 PM.png` in repo root belongs to the user — leave it.
- `.gitignore` now ignores `*.secrets.local.md`.

## Archive

Older history, v1.1.0 details, AI latency notes, migrations and past signing/hermesc blockers are in `HANDOFF_ARCHIVE.md`. Search it with grep only when needed; do not read it at session start.

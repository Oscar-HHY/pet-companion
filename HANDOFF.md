# Pet Companion (萌宠无忧) — Handoff

**Last updated:** 2026-12-30 (session 21)
**Status:** v1.1.0 (build 5) is live. v1.2.0 (build 8, `b932910` on `feature/multi-pet`) was submitted for review 2026-12-24; its current review state was not checked this session. **The next update (calendar, care plans, pet theme colours, calendar widget) is on branch `feature/calendar-theme`. Its database changes and `delete-account` v12 are live (2026-12-30); the app opens in the simulator (login screen), but no feature has been tried on screen yet.**

**Next step (continue here), on `feature/calendar-theme`:**
1. **Fix `hermesc` before any Release or device build.** macOS kills it (exit 137) and the build may then find it deleted; Debug builds are not affected. Known fix: grep "hermesc" in `HANDOFF_ARCHIVE.md`. Not applied: it replaces a program macOS blocked, so get the user's OK first.
2. Run it in the simulator, then on the phone: theme on every screen, light and dark; calendar with two pets; add, edit, delete a plan and "also apply to"; reminders arriving; the calendar widget in medium and large.
3. Check these known unknowns: tinted Home Screen mode (dots rely on filled vs hollow); background cleanup of delivered reminders on a real phone.
4. Do not bump the version or archive until 1.2.0 is out. Build must be **9+**.

**1.2.0 release:** release mode is Manual, so after approval the user presses 发布 in App Store Connect; if rejected, read the message in App 审核. Ship **before 2027-03-29** (Memory Palace links in 1.1.0 start expiring). After it is live, merge `feature/multi-pet` into `main` and push. Not verified on a phone: two pets on the Lock Screen, real AI note and Save Image in the recap, battery/memory/reduce motion. **The app repo must stay public** (GitHub Issues is the App Store Support URL).

**Waiting on the user:**
- Look in App Store Connect whether 1.2.0 is approved, then press 发布 (carry-over).
- Optional (carry-over): ask GitHub Support (as Oscar-HHY) to purge cached old commits of `pet-companion`; they still open by direct link and show personal details and an unused old reviewer password.
- Optional (carry-over): ask Aliyun/Tencent Cloud filing support whether an individual may file an app with community, chat and AI. No mainland migration before that answer.
- Local backup of old history and secrets: `~/Desktop/Pet_Companionship_backup_20261224` (never upload).

- **Unlimited generation list** (`public.ai_unlimited_users`, server-only): listed accounts skip the 10-per-24h picture limit (chat 30/day and OCR 20/day unchanged). **Add others only when the user names the account**: `insert into public.ai_unlimited_users (user_id) select id from auth.users where email = '<email>';`
- **Simulator widget tests**: sign with "Apple Development" (ad hoc signing makes the pet choice fail). To see another time of day, boot with `SIMCTL_CHILD_TZ=<zone> xcrun simctl boot <id>`. The simulator's App Group still holds test pets (虎虎, 蓝蓝, 小白): don't open the normal app there with a real account.
- Device build: `cd mobile_app/ios && xcodebuild -workspace mobileapp.xcworkspace -scheme mobileapp -configuration Release -destination 'generic/platform=iOS' -derivedDataPath ~/Library/Caches/pet-combined-build/dd -allowProvisioningUpdates build`, then `xcrun devicectl device install app --device <IPHONE_DEVICE_ID> <dd>/Build/Products/Release-iphoneos/mobileapp.app`. Never build under `/tmp`.
- **Widget size limit**: iOS refuses a timeline archive that is too large (13.3 MB refused, 9.4 MB accepted) and shows a grey placeholder. Now 12 entries (2 h): normal rotation 6.2 MB, worst case (all grooming) 8.0 MB, all meow + stretch 4.1 MB. Re-measure (`*.chrono-timeline` files, chronod log "too large timeline archive") before adding frames, bigger pictures or entries.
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

## Next update — session 20 (2026-12-30), backend live, screens not tried

User decisions: the calendar is our own widget only (no Apple Calendar sync); the theme colour changes the **whole app**; plans are per pet and the setup page must stress which pet it is for; "also apply to other pets" is optional.

| Part | Files (`mobile_app/src` unless noted) | Behaviour |
|---|---|---|
| Theme | `theme/petTheme.ts`, `context/SettingsContext.tsx`, most screens | Colour follows the current pet. Login, register, EULA and semantic colours (errors etc.) unchanged |
| Calendar | `components/CareCalendar.tsx`, `utils/careCalendar.ts`, `utils/activityActions.ts` | Replaces the 日常互动/最近记录 panel; all pets, states done / due / missed; back-fill up to 30 days |
| Plans | `components/CarePlanSection.tsx`, `utils/carePlans.ts`, `PetDatabaseService.ts` | Daily (minutes goal for walk/play) or every 1–24 months; monthly due date counts from the last record; reminder on by default (20:00 daily, 09:00 monthly) |
| Reminders | `services/dewormingReminders.ts`, `services/notifications.ts`, `utils/deworming.ts`; `ios/mobileapp/AppDelegate.swift`, `plugins/reminderCleanup.swift.inc` | An uncleared deworming or monthly-plan reminder is dropped after 7 days (`GRACE_DAYS`), shown as 未完成, then returns on the next cycle date |
| Widget | `services/petWidget.ts`; `ios/CompanionLiveActivityExtension/CareCalendarWidget.swift`, `SharedPetStore.swift` | Large = month, medium = this week. Daily plans show only today's item as text, no dots |

- **Notification limits**: iOS keeps 64 pending; we use at most 60 including vaccinations. With many daily plans, a plan falls back to a fixed daily repeat that rings even when already done.
- **Delivered-notification cleanup is best effort**: iOS decides when the background task (`com.beichen.petcompanion.reminder-cleanup`) runs, so removal can be later than 7 days if the app isn't opened.
- `AppDelegate.swift` and `Info.plist` changes are mirrored in `plugins/withLiveActivities.js` and `app.json`; change both sides together.
- **Checked in session 21**: `tsc` clean; Debug simulator build; 11 temporary logic tests (plans, 7-day rule, re-anchoring, daily goal, 6-week grid, two pets, reminder dates) in two time zones; `care_plans` access rules tested live in a rolled-back transaction; security advisors show nothing about the new table. The tests are not in the repo.
- **Widget size**: rendered outside the Home Screen at default text size, a 6-week month with 4 pets fits (large 251 of 287 pt on the smallest iPhone, medium 99 of 116 pt). Larger text sizes not tried.
- **Not checked**: `delete-account` v12 has not been called; the theme changes screen by screen were not reviewed.

## v1.2.0 — still useful

- Shared data: App Group `group.com.beichen.petcompanion`, folder `PetCompanion/` (`pet.json` + pictures), written by `petWidget.ts` → native `syncPet`; `clearPet` on sign-out.
- **Known gaps**: if the app is killed during a companion session, the Live Activity keeps running and the app no longer shows it. `pets.pixel_avatar_url` is a temporary Ark URL, so avatars are lost on reinstall or a new phone.
- Widget animation, idle sheet timing and the `Button(intent:)` gotcha: grep "v1.2.0 (build 8)" in `HANDOFF_ARCHIVE.md`.

---

## Open items (non-blocking, cumulative)

0. **Ark model retirements**: image models are NOT auto-migrated and calls just fail. Check https://docs.volcengine.com/docs/ark/model-deprecation-notice regularly for `doubao-seedream-5-0-flash-260915` (constant in `generate-pixel-pet`) and `doubao-seed-2-1-lite-260915` (`AI_CHAT_MODEL` / `AI_VISION_MODEL` secrets). A new model must be activated in the Ark console before switching.

1. **Supabase Free tier**: auto-pauses after ~1 week idle; **no automated backups**. Consider Pro ($25/mo) before growth.
2. **Leaked-password protection**: Pro-only, can't enable on Free.
3. **Performance advisors** (not bugs at current scale): 63 RLS policies call `auth.uid()` per row (wrap as `(select auth.uid())`), 11 unindexed FKs (chat_messages, post_comments, memory_*, friendships, profile_visits).
More open items (SMTP, permission strings, DB password rotation, monetization, CocoaPods), maintainability to-dos and Xcode signing gotchas: end of `HANDOFF_ARCHIVE.md`. CocoaPods is not usable on this Mac, so no new native modules.

---

## Git

- `feature/calendar-theme` branches from `feature/multi-pet` (`69450a3`); first pushed 2026-12-30.
- `origin/main` (`Oscar-HHY/pet-companion`, public): `main` and `feature/multi-pet` pushed 2026-12-24. **Wrap-up commits are pushed automatically** after a secrets check (user rule, 2026-12-24); no force-push. The repo stays public (user decision). History was rewritten once on 2026-12-24 to remove personal details, so older commit ids no longer match; commits use the GitHub noreply address (repo-local `user.email`).
- Git auth: global `credential.https://github.com.helper` → `gh auth git-credential` (gh logged in as **Oscar-HHY**), set 2026-10-16. The macOS keychain still has an old **Oscar2721** GitHub credential with no access to these repos; it is no longer used for github.com.
- Untracked `ChatGPT Image Oct 11, 2026, 03_27_57 PM.png` in repo root belongs to the user — leave it.
- `.gitignore` now ignores `*.secrets.local.md`.

## Archive

Older history, v1.1.0 details, AI latency notes, migrations and past signing/hermesc blockers are in `HANDOFF_ARCHIVE.md`. Search it with grep only when needed; do not read it at session start.

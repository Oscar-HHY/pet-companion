# Pet Companion (萌宠无忧) — Handoff

**Last updated:** 2026-12-23 (session 18)
**Status:** **v1.1.0 (build 5) is LIVE on the App Store** (non-mainland regions). **v1.2.0 (build 7) is code-complete, not uploaded.** It includes all of v1.1.1 (never uploaded; user chose one release for both). v1.1.1's backend is live and compatible with 1.1.0.

**Next step:** 1) ✅ `generate-pixel-pet` v9 (pose prompt) deployed and tested 2026-12-23 (bath pose OK); 2) real-device check (blocked until the user accepts the new Apple Program License Agreement; then rebuild with `-allowProvisioningUpdates`); 3) push, update the privacy repo, archive + upload 1.2.0. Ship **before 2027-03-29** (Memory Palace links in 1.1.0 start expiring; commit `582e766` = v1.1.1 can ship alone if needed). Then: multi-pet support.
- Any future app change: bump build to **8+** (build numbers can't be reused in ASC), archive → upload → submit.
- **Reply to the user in Chinese.**

---

## How to resume next session

In Claude Code: `cd ~/Desktop/Pet_Companionship` (this Mac: `~/Desktop/Pet_Companionship`), then:

> "Read `HANDOFF.md` and continue from where we left off."

- **Supabase**: use the Supabase MCP tools (`apply_migration`, `execute_sql`, `get_advisors`, `deploy_edge_function`, `get_logs`). **The supabase CLI is NOT installed on this Mac.** Edge functions are deployed via MCP `deploy_edge_function` with files `<fn>/index.ts` + `_shared/{ai,auth,usage}.ts`, `verify_jwt: true`.
- **Deno type-check** (no global deno): `~/.npm/_npx/7eac5a3a53225c60/node_modules/@deno/darwin-arm64/deno check supabase/functions/<fn>/index.ts`
- **Save tokens (user rule, 2026-12-23)**: applies to Claude and Codex. Limits live in `.claude/settings.json`, `.codex/config.toml`, `AGENTS.md`. Batch fixes into one Codex run, print only errors from builds, read line ranges and diffs instead of whole files.
- **Workflow (user preference)**: Claude writes specs/migrations and reviews; **Codex implements code** via `codex exec -s workspace-write -C ~/Desktop/Pet_Companionship -o <result.md> - < <task.md>` (codex at `~/.npm-global/bin/codex`).
- **Simulator**: iPhone 17 (`E40E03D2-D13A-489F-945D-F9586AD1FA18`); Metro: `cd mobile_app && npx expo start --clear --port 8081`.
- **Real device (cable)**: user's iPhone (iPhone17,3) is in the dev provisioning profile and has Developer Mode on. Archive, then `xcrun devicectl device install app --device <id from 'xcrun devicectl list devices'> mobile_app/ios/build/mobileapp.xcarchive/Products/Applications/mobileapp.app`, then `xcrun devicectl device process launch --device <id> com.beichen.petcompanion`.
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

### ⚠ Xcode signing gotchas
- "Personal Team is not enrolled" → Xcode cached pre-enrollment state: ⌘Q Xcode and reopen.
- "No Accounts" → sign in at Xcode → Settings → Accounts.
- "PLA Update available" → accept the new agreement at developer.apple.com (may require ID verification in the Apple Developer app; contact Developer Support if there is no entry).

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
| Reviewer accounts | `<REVIEWER_1_EMAIL>`, `<REVIEWER_2_EMAIL>` (password in `HANDOFF.secrets.local.md`; `<REVIEWER_PASSWORD>` placeholder in committed docs). UUIDs `<REVIEWER_1_UUID>` / `<REVIEWER_2_UUID>` |
| Supabase | project `pzozanrirwjnlrgvqlzj`, AWS Seoul, Postgres 17, **Free plan** |
| RLS | `pets`/`pet_activities` SELECT public to authenticated, writes owner-only; health/medical/vaccine/weight/memory/AI tables owner-only; `ai_usage_events` service-role only |
| `pets` | one pet per user (`UNIQUE(user_id)`, upsert on `user_id`) |
| Storage | `pets`, `avatars` public; `memory_media`, `medical_reports` private (signed URLs); paths `${userId}/…`, owner-folder-scoped writes |
| AI | Volcengine Ark (see above); data leaves Seoul to Beijing for AI processing — disclosed in-app + PRIVACY.md §4 |
| Mainland China App Store | **Not pursued** — needs ICP备案 + App备案 + mainland backend (PIPL). Est. cost if ever: Aliyun 2C4G ≈ ¥199–298/yr (+ RDS ≈ ¥228/yr); the real work is migrating ~19 files / ~98 `.from()` calls / auth / storage / realtime / 4 edge functions; ICP may need a company entity. Recommendation: stay on Supabase; if migrating, self-host Supabase on a CN cloud. |

---

## v1.1.1 (build 6) — done in code, session 18 (2026-12-23)

- **Deworming reminders** (Health tab): `dewormings` table, `DewormingSection.tsx`, `utils/deworming.ts`; notification at 9:00 on the due date; shown in the notification sheet; the AI assistant reads them.
- **Memory Palace links**: new uploads store object paths; `signMemoryMedia` signs for 1 h on display and also accepts the old signed URLs, so rows were NOT converted (1.1.0 still reads them). 3 videos point to the deleted old Supabase project and can't be recovered: the app shows "unavailable".
- **Hugs/tissues and read state** use RPCs `toggle_post_interaction` / `mark_my_comments_read`. Security advisor warns about them (SECURITY DEFINER callable by signed-in users): intended, they only touch the caller's own id.
- **Contact info** lives in `user_private_profiles` (owner-only). A trigger moves values that 1.1.0 still writes; 1.1.0 shows the field blank until the user updates.
- **Pixel avatars** are stored by file name (`companionAvatars.ts`); absolute paths could go stale when an app update moves the container. Localized daily-limit message.
- About screen reads the version from `app.json`.
- **Verified**: tsc, deno check, Release simulator build + launch, live API test with the reviewer accounts (RPCs, privacy, media signing, assistant). **Not verified**: tapping through the new UI, real notification delivery on a device.
- **At release (1.2.0)**: copy `PRIVACY.md` to the `Oscar-HHY/pet-companion-privacy` repo (`privacy.md` + `README.md`) and set its effective date; What's New text is in `APP_STORE_LISTING.md`. Version lives in pbxproj ×4, `Info.plist`, `app.json`, `package.json` + lock.

---

## v1.2.0 (build 7) — done in code, session 18 (2026-12-23)

- **Widget** `PetWidget.swift` (small, medium, Lock Screen circular + rectangular): pose and mood follow the time of day; medium shows the next vaccination/deworming; tap to pat on iOS 17+.
- **Shared data**: App Group `group.com.beichen.petcompanion`, folder `PetCompanion/` (`pet.json` + 480 px pictures + `live_` 110 px ones). Written by `petWidget.ts` → native `syncPet` on launch, foreground and data changes; `clearPet` on sign-out. `pets` is already an array for multi-pet.
- **Live Activity** reads the shared picture (base64 kept only as a fallback), pat button, bigger pet. Continuous animation is not possible (Apple limits updates to ~2 s animations).
- Pose-specific generation (walk/bath/play), pet picture attached to reminders, no more "create a profile" flash while the pet profile loads or fails to load.
- **Widget gotcha**: an image with `widgetAccentedRenderingMode(.accentedDesaturated)` inside a `Button(intent:)` label makes taps open the app. Keep the transparent button on top of the picture. The log line "Failed to fetch metadata for …Intent" is harmless.
- **Release**: the App Group must be registered for both bundle IDs; archiving with `-allowProvisioningUpdates` does it.
- **Verified in the simulator** with sample pictures: avatar → widget sync, small + medium widgets, pat and reset, Dynamic Island start and pat (timer keeps running). **Not verified**: real device, Lock Screen widgets, tinted Home Screen, reminder delivery with picture, clearing on sign-out, real pose images.
- **Known gaps**: if the app is killed during a companion session, the Live Activity keeps running and the app no longer shows it (starting a new one replaces it). `pets.pixel_avatar_url` is a temporary Ark URL, so avatars are lost on reinstall or a new phone; upload them to Storage (good fit for multi-pet).

**Maintainability (not started):** baseline migration for the core tables (only in local `schema.sql`) + align 7 older migration filenames with the remote versions (don't `db push` until then); CI with tsc/ESLint/RLS tests; install CocoaPods, then align Expo deps (`npx expo install --check`; `expo-file-system` is 55, SDK 54 expects 19); split `PetDatabaseService.ts` by domain and merge its 5 copies of the upload code; split big screens only when touching them.

---

## Open items (non-blocking, cumulative)

0. **Ark model retirements**: image models are NOT auto-migrated and calls just fail. Check https://docs.volcengine.com/docs/ark/model-deprecation-notice regularly for `doubao-seedream-5-0-flash-260915` (constant in `generate-pixel-pet`) and `doubao-seed-2-1-lite-260915` (`AI_CHAT_MODEL` / `AI_VISION_MODEL` secrets). A new model must be activated in the Ark console before switching.

1. **Supabase Free tier**: auto-pauses after ~1 week idle; **no automated backups**. Consider Pro ($25/mo) before growth.
2. **Leaked-password protection**: Pro-only, can't enable on Free.
3. **Performance advisors** (not bugs at current scale): 63 RLS policies call `auth.uid()` per row (wrap as `(select auth.uid())`), 11 unindexed FKs (chat_messages, post_comments, memory_*, friendships, profile_visits).
4. **Forgot-password email**: Free built-in SMTP is rate-limited → configure custom SMTP (e.g. Brevo) — server-side, no re-review.
5. `EMAIL_CONFIRM_REDIRECT_URL` in `supabaseClient.ts` is still the Apple EULA placeholder (only matters if a link-based email flow is ever enabled; email confirmation is OFF, reset uses an 8-digit OTP).
6. `app.json` permission strings still say "Pet Companion" (cosmetic).
7. Rotate Supabase DB password (deferred).
8. Monetization: v1.x later, freemium subscription preferred over ads.
10. Leftover partial CocoaPods gem install in `~/.gem` (from a failed `gem install cocoapods` on system Ruby 2.6, session 14) — harmless; CocoaPods is still NOT usable on this Mac, so no new native modules (e.g. expo-image-manipulator for photo downscaling) until it is installed (needs a newer Ruby, e.g. Homebrew).

---

## Git

- `origin/main` (`Oscar-HHY/pet-companion`, public): local commits from session 18 are not pushed yet (user wants everything to go out together). **Ask the user before every push.**
- Git auth: global `credential.https://github.com.helper` → `gh auth git-credential` (gh logged in as **Oscar-HHY**), set 2026-10-16. The macOS keychain still has an old **Oscar2721** GitHub credential with no access to these repos; it is no longer used for github.com.
- Untracked `ChatGPT Image Oct 11, 2026, 03_27_57 PM.png` in repo root belongs to the user — leave it.
- `.gitignore` now ignores `*.secrets.local.md`.

## Archive

Older history, v1.1.0 details, AI latency notes, migrations and past signing/hermesc blockers are in `HANDOFF_ARCHIVE.md`. Search it with grep only when needed; do not read it at session start.

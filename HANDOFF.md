# Pet Companion (萌宠无忧) — Handoff

**Last updated:** 2026-12-24 (session 19)
**Status:** **v1.1.0 (build 5) is LIVE on the App Store** (non-mainland regions). **v1.2.0 (build 8), code `b932910` on `feature/multi-pet` (pushed), was uploaded to App Store Connect 2026-12-24 17:19; submitted for review the same day (状态: 正在等待审核; review can take up to 48 h).** Same code is on the user's iPhone. Backend is live and compatible with 1.1.0: migrations `20261224090000`, `20261224120000`, `20261224160000`; `generate-pixel-pet` v14 (`stretch`, `duo`), `pet-recap`.
- Confirmed by the user on the phone: moving widget, monthly deworming reminder, multi-pet.
- New since then: (1) one widget per pet (Edit Widget → pet), (2) widget talks about real records, (3) monthly recap (`PetRecapScreen`, `pet-recap`), (4) affinity (`affinity.ts`, `pet_pats`), (5) two pets together (`DuoCard`, pose `duo`, snapshot id `duo_<a>_<b>`), plus pet names no longer cut off in `PetSwitcher`.

**Next step (continue here):**
1. **Wait for Apple's review of 1.2.0 (8).** Release mode is Manual: after approval the user must press 发布 in App Store Connect. If rejected, read the message in App 审核 first. Ship **before 2027-03-29** (Memory Palace links in 1.1.0 start expiring).
2. The user tried two pets together on the phone: OK. Not verified: two pets on the Lock Screen; real AI note and Save Image in the recap; battery, memory and reduce motion on a real phone.
3. Done in App Store Connect 2026-12-24: privacy policy published (privacy repo `62d9b2b`), What's New and new descriptions (zh + en), 11 privacy data types published (match `APP_STORE_PRIVACY_LABELS.md`), new age-rating answers (social media = yes; under-13 block, location sharing, dating = no). Ratings rose: 13+ in 171 regions, 16+ in 2 regions (not identified), Brazil A16, Korea 15+; 12+ on systems older than 26. **The app repo must stay public**: its GitHub Issues page is the App Store Support URL. Mainland China distribution would need a security assessment and an AIGC declaration.
4. Backup schema `backup_20261224` was dropped 2026-12-24 with the user's OK; live tables checked intact.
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
| Reviewer accounts | `<REVIEWER_1_EMAIL>`, `<REVIEWER_2_EMAIL>` (real values in `HANDOFF.secrets.local.md`; `<REVIEWER_PASSWORD>` placeholder in committed docs). UUIDs `<REVIEWER_1_UUID>` / `<REVIEWER_2_UUID>` |
| Supabase | project `pzozanrirwjnlrgvqlzj`, AWS Seoul, Postgres 17, **Free plan** |
| RLS | `pets`/`pet_activities` SELECT public to authenticated, writes owner-only; health/medical/vaccine/weight/memory/AI tables owner-only; `ai_usage_events` service-role only |
| `pets` | several pets per user since 1.2.0 |
| Storage | `pets`, `avatars` public; `memory_media`, `medical_reports` private (signed URLs); paths `${userId}/…`, owner-folder-scoped writes |
| AI | Volcengine Ark (see above); data leaves Seoul to Beijing for AI processing — disclosed in-app + PRIVACY.md §4 |
| Mainland China App Store | **Not pursued** — needs ICP备案 + App备案 + mainland backend (PIPL). Est. cost if ever: Aliyun 2C4G ≈ ¥199–298/yr (+ RDS ≈ ¥228/yr); the real work is migrating ~19 files / ~98 `.from()` calls / auth / storage / realtime / 4 edge functions; ICP may need a company entity. Recommendation: stay on Supabase; if migrating, self-host Supabase on a CN cloud. |

---

v1.1.1 (build 6, deworming reminders etc., inside 1.2.0): details in `HANDOFF_ARCHIVE.md`.

## v1.2.0 (build 8) — done in code, session 18 (2026-12-23)

- **Widget** `PetWidget.swift` (small, medium, Lock Screen circular + rectangular): pose and mood follow the time of day; medium shows the next vaccination/deworming; tap to pat on iOS 17+.
- **Shared data**: App Group `group.com.beichen.petcompanion`, folder `PetCompanion/` (`pet.json` + 480 px pictures + `live_` 110 px ones). Written by `petWidget.ts` → native `syncPet` on launch, foreground and data changes; `clearPet` on sign-out. `pets` is already an array for multi-pet.
- **Live Activity** reads the shared picture (base64 kept only as a fallback), pat button, bigger pet.
- Pose-specific generation (walk/bath/play), pet picture attached to reminders, no more "create a profile" flash while the pet profile loads or fails to load.
- **Animated widget** (small/medium): WidgetKit has no free-running animation, but `Text(date, style: .timer)` ticks each second. `PetLick/PetMeow/PetBreath.ttf` (made by `mobile_app/scripts/make-widget-fonts.py`) draw only the last digit as a square or blank; used as a mask they toggle frame 2. Public APIs only, but an iOS update could break it; the 10-minute action rotation (lick/pose/meow/lick/pose/sleep, asleep 22:00–07:00) still works then. Frames come from one generated 2x2 "idle" sheet (sit, mouth open, lick, asleep), cropped and aligned in `SharedPetStore.writeIdle`; breathing is a local 3% stretch. Lock Screen widgets stay still.
- **Idle sheet generation takes 50–75 s; two at once hit Supabase's 150 s limit** (546), so the function gives up at 140 s with `upstream_timeout`.
- **Widget gotcha**: an image with `widgetAccentedRenderingMode(.accentedDesaturated)` inside a `Button(intent:)` label makes taps open the app. Keep the transparent button on top of the picture. The log line "Failed to fetch metadata for …Intent" is harmless.
- **Release**: the App Group must be registered for both bundle IDs; archiving with `-allowProvisioningUpdates` does it.
- **Verified in the simulator** with sample pictures: avatar → widget sync, small + medium widgets, pat and reset, Dynamic Island start and pat (timer keeps running); animated frames, pat while animated, generator screen with the 动态 card. **Not verified**: animation on a real device, sleep breathing, Lock Screen widgets, tinted Home Screen, reminder delivery with picture, clearing on sign-out, real pose images.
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

- `origin/main` (`Oscar-HHY/pet-companion`, public): `main` and `feature/multi-pet` pushed 2026-12-24. **Wrap-up commits are pushed automatically** after a secrets check (user rule, 2026-12-24); no force-push. The repo stays public (user decision). History was rewritten once on 2026-12-24 to remove personal details, so older commit ids no longer match; commits use the GitHub noreply address (repo-local `user.email`).
- Git auth: global `credential.https://github.com.helper` → `gh auth git-credential` (gh logged in as **Oscar-HHY**), set 2026-10-16. The macOS keychain still has an old **Oscar2721** GitHub credential with no access to these repos; it is no longer used for github.com.
- Untracked `ChatGPT Image Oct 11, 2026, 03_27_57 PM.png` in repo root belongs to the user — leave it.
- `.gitignore` now ignores `*.secrets.local.md`.

## Archive

Older history, v1.1.0 details, AI latency notes, migrations and past signing/hermesc blockers are in `HANDOFF_ARCHIVE.md`. Search it with grep only when needed; do not read it at session start.

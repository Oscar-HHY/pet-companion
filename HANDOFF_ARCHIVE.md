# Handoff archive (not needed at session start)

## Resolved blockers (2026-10-12 → 10-16)

- **Apple ID verification / new PLA**: archive failed with "PLA Update available"; agreeing required ID verification with no entry in the Developer app. Went through Apple Developer Support (case 102994297833); user completed verification 2026-10-16 and signing works again.
- **Xcode "No Accounts"**: user signed in via Xcode → Settings → Accounts.
- **`hermesc` killed (exit 9) and deleted by macOS during archive** ("Bundle React Native code and images" phase). Cause: project files carry a `com.apple.quarantine` attribute from WeChat transfer, so macOS removes the unsigned binary when it runs. Fix: download the same react-native tarball from registry.npmjs.org with curl (no quarantine), copy `package/sdks/hermesc/osx-bin/hermesc` to both `mobile_app/node_modules/react-native/sdks/hermesc/osx-bin/` and `mobile_app/ios/Pods/hermes-engine/destroot/bin/`. Recurs after any reinstall of node_modules/Pods from a quarantined source.
- **Build number 4 was already used** in App Store Connect → bumped to build 5.

---

## v1.1.0 — what shipped in code (sessions 13–14, 2026-10-10 → 10-13)

### Features
1. **AI 宠物助手 (Pet Assistant)** — `PetAssistantScreen.tsx` + `PetAssistantService.ts`, entry from drawer. ChatGPT-style:
   - Opens on a new empty chat; left slide-in panel (80% width) lists conversations (newest first), delete with confirm; header "new chat" button.
   - Per-user consent screen before first use (AsyncStorage `ai_assistant_consent_${userId}`).
   - Edge function **`pet-assistant-chat`** (v6): request `{message, tz?, conversation_id?}` → `{reply, remaining, conversation_id, title}`. Loads ALL the caller's records with their JWT (RLS): pet, health questionnaires, medical records incl. OCR text, vaccinations, weights, 90-day activities, Memory Palace diaries (30k-char budget) + video/voice titles. History = last 10 messages of that conversation. Conversation created only after a successful answer; title = first 30 chars of the first question. Limit **30 answers / rolling 24h**.
2. **病历拍照识别 (Medical report OCR)** — HealthScreen medical-record modal: upload up to 6 photos → edge function **`extract-medical-report`** (v7) → pre-fills clinic/date/diagnosis/treatment/meds/notes (never overwrites typed input) and stores full `report_ocr_text` on the record (that's what the assistant reads). **Explicit per-user consent Alert before first OCR** (AsyncStorage `ai_ocr_consent_${userId}`) — App Store 5.1.2(i). Limit **20 / 24h**. Photos in private bucket `medical_reports/${userId}/…`; removed photos / cancelled uploads / deleted records clean up their files.
3. Medical records gained `visit_date`; vaccinations gained `vaccine_name` (both in UI).
4. **delete-account** (v8) also wipes `ai_chat_messages`, `ai_conversations`, `ai_usage_events`, and the `medical_reports` bucket.

### AI provider (all via secrets, switchable without an app release)
- **Volcengine Ark Beijing** — `AI_BASE_URL=https://ark.cn-beijing.volces.com/api/v3`, `AI_CHAT_MODEL` = `AI_VISION_MODEL` = `doubao-seed-2-1-lite-260915`, **one shared `AI_API_KEY`** (falls back to `SEEDREAM_API_KEY`). No separate key needed for OCR vs chat.
- `_shared/ai.ts` → `chatCompletionStream()` (only client): SSE streaming, `thinking: {type:'disabled'}` (sent only to volces.com hosts), 120 s timeout, logs one line per call: `[ai:<chat|ocr>] outcome=… headers_ms=… first_content_ms=… total_ms=… usage=…` — **read this in edge-function logs first when AI fails.**
- **Latency lessons (Seoul → Beijing):** (a) never send images as base64 — a 2.7 MB PNG body got no response in 120 s; images now go as **10-min signed URLs** that Ark downloads (OCR ≈ 19 s). (b) Doubao Seed has **deep thinking ON by default** → chat timed out at 60 s once records grew; disabled → answers in seconds.

### DB migrations (all applied to prod via MCP, files in `supabase/migrations/`)
| File | What |
|---|---|
| `20261010000000_pet_assistant.sql` | `ai_chat_messages`, `ai_usage_events` (RLS on, no policies = service-role only), `medical_reports` bucket + owner-folder policies, `medical_records.visit_date/report_image_paths/report_ocr_text`, `vaccinations.vaccine_name` |
| `20261011000000_ai_tables_service_role_grants.sql` | grants for service_role on AI tables |
| `20261011010000_ai_conversations.sql` | `ai_conversations` (owner RLS); `ai_chat_messages.conversation_id` NOT NULL FK ON DELETE CASCADE; insert policy requires owning the conversation |
| `20261013000000_lock_down_report_view_and_drop_dead_fn.sql` | **Security fix**: `content_reports_with_content` (SECURITY DEFINER moderation view exposing reporter names + reported private chat text) was SELECT-able by every signed-in user → revoked from anon/authenticated (dashboard/postgres still works). Dropped unused + broken `mark_messages_as_read` (ambiguous `sender_id = sender_id`). |

### Review pass (session 14) — results
- `tsc --noEmit` ✅, `deno check` on all 3 changed functions ✅ (fixed a pre-existing type error in `delete-account` `listAllUnder` param), no `console.log` in app src.
- Fixed: OCR had no explicit consent (compliance); unused non-streaming `chatCompletion` removed; malformed SSE chunk no longer turns into a 500.
- Tried adding `expo-image-manipulator` (downscale report photos to 2048 px) — **reverted** because **CocoaPods is not installed on this Mac** (and system Ruby 2.6 is too old for CocoaPods 1.16 deps). Picker `quality: 0.7` JPEG keeps typical photos ~2–5 MB, under the 8 MB OCR limit. Adding any new native module later needs CocoaPods (→ Homebrew + newer Ruby first).
- Deployed functions verified identical to local files.

---

## Release checklist for v1.1.0 (all done — live on the App Store)

1. ✅ Version bumped: `MARKETING_VERSION 1.1.0` / build **5** (4 was already used in ASC) (pbxproj ×4 + hardcoded `Info.plist CFBundleVersion` + `app.json version`).
2. ✅ `PRIVACY.md` updated (effective 2026-10-12, zh/en in sync). The **live policy is a different repo** (`Oscar-HHY/pet-companion-privacy`, files `privacy.md` + identical `README.md`) — copied and pushed 2026-10-16; verified live. Any future policy change must be copied there too.
3. ✅ Committed and pushed to `origin/main` (with user's OK).
4. ✅ Archive (command below) → Organizer → Distribute → App Store Connect → Upload.
5. ✅ Tested via cable install (not TestFlight) on the user's iPhone: AI assistant (new/switch/delete chat; ask about 萌爪动物医院 record), real camera-photo OCR (incl. consent alert), quick regression (login, post, pet profile).
6. ✅ App Store Connect: create version **1.1.0**, select build 5, "What's New" (新增 AI 宠物助手、病历拍照识别), update **App Privacy** (confirm Photos / Health / Other User Content cover report photos + AI chat; data is sent to Volcengine Ark for processing), App Review notes: where the AI features are + that consent is asked first; reviewer1 account has seed data.
7. ✅ Submitted 2026-10-16 → approved → user clicked Release (manual release).
8. ✅ Post-launch smoke test of the live App Store build passed (confirmed 2026-11-14).

## History (condensed)
- **S1–9**: compliance fixes, migrations, edge functions (generate-pixel-pet, delete-account), RLS sweep, chat realtime, vaccine reminders, rename → 萌宠无忧, iPhone-only, ASC record.
- **S10**: full submission — reviewer accounts + seed, 8 zh screenshots, pixel-cat icon, cross-account avatar-cache fix, About/support email, builds 1→3, App Privacy labels, storage lockdown migration, submitted.
- **S11**: auth/email facts (email confirmation OFF; reset = 8-digit OTP; recovery template shows `{{ .Token }}`).
- **S12**: mainland-China availability investigated → deferred.
- **S13–14 (2026-10-10 → 10-13)**: v1.1.0 AI assistant (multi-conversation) + medical report OCR, Ark latency fixes, version bump, review pass + DB security fix; release blocked on Apple ID verification.
- **S15 (2026-10-16)**: ID verification done; fixed quarantined hermesc; cable-installed Release build on iPhone, user tested OK; uploaded 1.1.0 (build 5); updated live privacy policy repo; App Privacy labels + review notes; **submitted for review**; pushed all commits; switched git GitHub auth to Oscar-HHY.
- **S16 (2026-11-14)**: v1.1.0 approved, released by the user, live smoke test passed → v1.1.0 live.
- **S17 (2026-12-21)**: code review; server-side fixes live without an app release: migration `20261221080837` (profile email always kept empty via trigger, `pixel` usage kind) and `generate-pixel-pet` (10 attempts / rolling 24h, counted before the paid call, so failures count too). Pixel avatars were failing in production because Ark retired `doubao-seedream-5-0-260128` on 2026-11-24; v8 uses `doubao-seedream-5-0-flash-260915` (user chose the cheapest, ~¥0.12/image) and logs upstream errors. User confirmed a real generation works in the live app.
- **S18 (2026-12-23)**: v1.1.1 (deworming + all to-do items) coded, backend live; v1.2.0 (widget, pat, poses) coded and tested in the simulator; wrap-up routine now includes an ignore check and automatic commits.

## v1.1.1 (build 6) — done in code, session 18 (2026-12-23)

- **Deworming reminders** (Health tab): `dewormings` table, `DewormingSection.tsx`, `utils/deworming.ts`; notification at 9:00 on the due date; shown in the notification sheet; the AI assistant reads them.
- **Memory Palace links**: new uploads store object paths; `signMemoryMedia` signs for 1 h on display and also accepts the old signed URLs, so rows were NOT converted (1.1.0 still reads them). 3 videos point to the deleted old Supabase project and can't be recovered: the app shows "unavailable".
- **Hugs/tissues and read state** use RPCs `toggle_post_interaction` / `mark_my_comments_read`. Security advisor warns about them (SECURITY DEFINER callable by signed-in users): intended, they only touch the caller's own id.
- **Contact info** lives in `user_private_profiles` (owner-only). A trigger moves values that 1.1.0 still writes; 1.1.0 shows the field blank until the user updates.
- **Pixel avatars** are stored by file name (`companionAvatars.ts`); absolute paths could go stale when an app update moves the container. Localized daily-limit message.
- About screen reads the version from `app.json`.
- **Verified**: tsc, deno check, Release simulator build + launch, live API test with the reviewer accounts (RPCs, privacy, media signing, assistant). **Not verified**: tapping through the new UI, real notification delivery on a device.
- **At release (1.2.0)**: copy `PRIVACY.md` to the `Oscar-HHY/pet-companion-privacy` repo (`privacy.md` + `README.md`) and set its effective date; What's New text is in `APP_STORE_LISTING.md`. Version lives in pbxproj ×4, `Info.plist`, `app.json`, `package.json` + lock.


## v1.2.0 details moved out of HANDOFF.md (2026-12-24, session 19)

- **Live Activity** reads the shared picture (base64 kept only as a fallback), pat button, bigger pet.
- Pose-specific generation (walk/bath/play), pet picture attached to reminders, no more "create a profile" flash while the pet profile loads or fails to load.
- **Release**: the App Group must be registered for both bundle IDs; archiving with `-allowProvisioningUpdates` does it.
- **Verified in the simulator** with sample pictures: avatar → widget sync, small + medium widgets, pat and reset, Dynamic Island start and pat (timer keeps running); animated frames, pat while animated, generator screen with the 动态 card. **Not verified**: animation on a real device, sleep breathing, Lock Screen widgets, tinted Home Screen, reminder delivery with picture, clearing on sign-out, real pose images.
- Backup schema `backup_20261224` was dropped 2026-12-24 with the user's OK; live tables checked intact.
- Done in App Store Connect 2026-12-24: privacy policy published (privacy repo `62d9b2b`), What's New and new descriptions (zh + en), 11 privacy data types published (match `APP_STORE_PRIVACY_LABELS.md`), new age-rating answers (social media = yes; under-13 block, location sharing, dating = no). Ratings rose: 13+ in 171 regions, 16+ in 2 regions (not identified), Brazil A16, Korea 15+; 12+ on systems older than 26. **The app repo must stay public**: its GitHub Issues page is the App Store Support URL. Mainland China distribution would need a security assessment and an AIGC declaration.

---

# Moved from HANDOFF.md on 2026-12-30

v1.1.1 (build 6, deworming reminders etc., inside 1.2.0): details in `HANDOFF_ARCHIVE.md`.

## v1.2.0 (build 8) — done in code, session 18 (2026-12-23)

- **Widget** `PetWidget.swift` (small, medium, Lock Screen circular + rectangular): pose and mood follow the time of day; medium shows the next vaccination/deworming; tap to pat on iOS 17+.
- **Shared data**: App Group `group.com.beichen.petcompanion`, folder `PetCompanion/` (`pet.json` + 480 px pictures + `live_` 110 px ones). Written by `petWidget.ts` → native `syncPet` on launch, foreground and data changes; `clearPet` on sign-out. `pets` is already an array for multi-pet.
- **Animated widget** (small/medium): WidgetKit has no free-running animation, but `Text(date, style: .timer)` ticks each second. `PetLick/PetMeow/PetBreath.ttf` (made by `mobile_app/scripts/make-widget-fonts.py`) draw only the last digit as a square or blank; used as a mask they toggle frame 2. Public APIs only, but an iOS update could break it; the 10-minute action rotation (lick/pose/meow/lick/pose/sleep, asleep 22:00–07:00) still works then. Frames come from one generated 2x2 "idle" sheet (sit, mouth open, lick, asleep), cropped and aligned in `SharedPetStore.writeIdle`; breathing is a local 3% stretch. Lock Screen widgets stay still.
- **Idle sheet generation takes 50–75 s; two at once hit Supabase's 150 s limit** (546), so the function gives up at 140 s with `upstream_timeout`.
- **Widget gotcha**: an image with `widgetAccentedRenderingMode(.accentedDesaturated)` inside a `Button(intent:)` label makes taps open the app. Keep the transparent button on top of the picture. The log line "Failed to fetch metadata for …Intent" is harmless.
- **Known gaps**: if the app is killed during a companion session, the Live Activity keeps running and the app no longer shows it (starting a new one replaces it). `pets.pixel_avatar_url` is a temporary Ark URL, so avatars are lost on reinstall or a new phone; upload them to Storage (good fit for multi-pet).


Mainland China row, moved 2026-12-30:

| Mainland China App Store | **Not pursued** — needs ICP备案 + App备案 + mainland backend (PIPL). Est. cost if ever: Aliyun 2C4G ≈ ¥199–298/yr (+ RDS ≈ ¥228/yr); the real work is migrating ~19 files / ~98 `.from()` calls / auth / storage / realtime / 4 edge functions; ICP may need a company entity. Moving the database alone is not enough (checked 2026-12-24): App Store Connect also asks for a security assessment report and an AIGC declaration (existing mainland apps by 2027-01-31); an app that only calls a filed model usually needs 登记, to confirm with the local 网信办; community/chat needs moderation, and whether an individual may file such an app is unconfirmed. Recommendation: stay on Supabase; if migrating, self-host Supabase on a CN cloud. |

### ⚠ Xcode signing gotchas
- "Personal Team is not enrolled" → Xcode cached pre-enrollment state: ⌘Q Xcode and reopen.
- "No Accounts" → sign in at Xcode → Settings → Accounts.
- "PLA Update available" → accept the new agreement at developer.apple.com (may require ID verification in the Apple Developer app; contact Developer Support if there is no entry).

**Maintainability (not started):** baseline migration for the core tables (only in local `schema.sql`) + align 7 older migration filenames with the remote versions (don't `db push` until then); CI with tsc/ESLint/RLS tests; install CocoaPods, then align Expo deps (`npx expo install --check`; `expo-file-system` is 55, SDK 54 expects 19); split `PetDatabaseService.ts` by domain and merge its 5 copies of the upload code; split big screens only when touching them.

4. **Forgot-password email**: Free built-in SMTP is rate-limited → configure custom SMTP (e.g. Brevo) — server-side, no re-review.
5. `EMAIL_CONFIRM_REDIRECT_URL` in `supabaseClient.ts` is still the Apple EULA placeholder (only matters if a link-based email flow is ever enabled; email confirmation is OFF, reset uses an 8-digit OTP).
6. `app.json` permission strings still say "Pet Companion" (cosmetic).
7. Rotate Supabase DB password (deferred).
8. Monetization: v1.x later, freemium subscription preferred over ads.
10. Leftover partial CocoaPods gem install in `~/.gem` (from a failed `gem install cocoapods` on system Ruby 2.6, session 14) — harmless; CocoaPods is still NOT usable on this Mac, so no new native modules (e.g. expo-image-manipulator for photo downscaling) until it is installed (needs a newer Ruby, e.g. Homebrew).


## Moved from HANDOFF.md on 2026-12-31 (session 22)

- **Checked in session 21**: `tsc` clean; Debug simulator build; 11 temporary logic tests (plans, 7-day rule, re-anchoring, daily goal, 6-week grid, two pets, reminder dates) in two time zones; `care_plans` access rules tested live in a rolled-back transaction; security advisors show nothing about the new table. The tests are not in the repo.
- **Widget size**: rendered outside the Home Screen at default text size, a 6-week month with 4 pets fits (large 251 of 287 pt on the smallest iPhone, medium 99 of 116 pt). Larger text sizes not tried.
- **Not checked**: `delete-account` v12 has not been called; the theme changes screen by screen were not reviewed.

- **Widget size limit**: iOS refuses a timeline archive that is too large (13.3 MB refused, 9.4 MB accepted) and shows a grey placeholder. Now 12 entries (2 h): normal rotation 6.2 MB, worst case (all grooming) 8.0 MB, all meow + stretch 4.1 MB. Re-measure (`*.chrono-timeline` files, chronod log "too large timeline archive") before adding frames, bigger pictures or entries.

3. **Performance advisors** (not bugs at current scale): 63 RLS policies call `auth.uid()` per row (wrap as `(select auth.uid())`), 11 unindexed FKs (chat_messages, post_comments, memory_*, friendships, profile_visits).

- `feature/calendar-theme` branches from `feature/multi-pet` (`69450a3`); first pushed 2026-12-30.
- `origin/main` (`Oscar-HHY/pet-companion`, public): `main` and `feature/multi-pet` pushed 2026-12-24. **Wrap-up commits are pushed automatically** after a secrets check (user rule, 2026-12-24); no force-push. The repo stays public (user decision). History was rewritten once on 2026-12-24 to remove personal details, so older commit ids no longer match; commits use the GitHub noreply address (repo-local `user.email`).

- Git auth: global `credential.https://github.com.helper` → `gh auth git-credential` (gh logged in as **Oscar-HHY**), set 2026-10-16. The macOS keychain still has an old **Oscar2721** GitHub credential with no access to these repos; it is no longer used for github.com.

### Calendar update, session 20 file table

| Part | Files (`mobile_app/src` unless noted) | Behaviour |
|---|---|---|
| Theme | `theme/petTheme.ts`, `context/SettingsContext.tsx`, most screens | Colour follows the current pet. Login, register, EULA and semantic colours (errors etc.) unchanged |
| Calendar | `components/CareCalendar.tsx`, `utils/careCalendar.ts`, `utils/activityActions.ts` | Replaces the 日常互动/最近记录 panel; all pets, states done / due / missed; back-fill up to 30 days |
| Plans | `components/CarePlanSection.tsx`, `utils/carePlans.ts`, `PetDatabaseService.ts` | Daily (minutes goal for walk/play) or every 1–24 months; monthly due date counts from the last record; reminder on by default (20:00 daily, 09:00 monthly) |
| Reminders | `services/dewormingReminders.ts`, `services/notifications.ts`, `utils/deworming.ts`; `ios/mobileapp/AppDelegate.swift`, `plugins/reminderCleanup.swift.inc` | An uncleared deworming or monthly-plan reminder is dropped after 7 days (`GRACE_DAYS`), shown as 未完成, then returns on the next cycle date |
| Widget | `services/petWidget.ts`; `ios/CompanionLiveActivityExtension/CareCalendarWidget.swift`, `SharedPetStore.swift` | Large = month, medium = this week. Daily plans show only today's item as text, no dots |

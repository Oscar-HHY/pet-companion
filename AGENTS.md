# Rules for Codex in this repo
- Stack: Expo SDK 54 / React Native (`mobile_app/src`), native Swift module + widget extension (`mobile_app/ios`), Supabase edge functions (`supabase/functions`).
- Read only the files named in the task and what they directly import. Search with `rg -n`, read line ranges, never dump whole large files, logs, lock files, `Pods/` or `build/`.
- Smallest diff that does the job. No unrelated refactors, new dependencies, pods, version bumps or commits. Keep other uncommitted work.
- UI text goes through `src/i18n/index.ts` (zh + en).
- Verify only what the task asks for (normally `npx tsc --noEmit` in `mobile_app`; print errors only).
- Final report: at most 5 lines — what changed, checks run, open risks.

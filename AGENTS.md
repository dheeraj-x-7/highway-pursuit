# AGENTS.md — Instructions for Coding Agents

This file tells any coding agent (AI or human) how to work on Highway Pursuit. Read it fully
before you change anything.

## 1. Read the approved documents first

Before changing code, read the documents that cover your task:

- `README.md` — project status and document map.
- `docs/GAME_DESIGN.md` — rules, numbers, V1 scope and non-goals.
- `docs/TECHNICAL_ARCHITECTURE.md` — modules, loop, bridge, data flow.
- `docs/VISUAL_DESIGN.md` — palette, typography, UI layouts, assets.
- `docs/PERFORMANCE_PLAN.md` — budgets, graphics profiles, measurement method.
- `docs/DEVELOPMENT_ROADMAP.md` — phases and acceptance criteria.
- `docs/ARCHITECTURE_DECISIONS.md` — accepted decisions (ADRs).

The documents are the source of truth. If code and a document disagree, stop and report the
conflict. Do not silently pick one.

## 2. Follow the approved architecture

- React UI and the Three.js engine are separate layers. The only link is the typed
  `GameBridge` in `src/shared/`. React code (`src/app/`) must not import `three`. Engine
  code (`src/game/`) must not import React.
- Use plain Three.js with WebGL 2. Do not add react-three-fiber or another 3D wrapper.
- Vehicle motion uses the custom arcade model (`VehicleBody`). Do not add a physics library.
- Keep the fixed 60 Hz step, player-anchored world, pooled segments and pooled vehicles as
  described in `TECHNICAL_ARCHITECTURE.md`.
- Put gameplay values in `src/game/config/balance.ts` and graphics values in
  `src/game/config/graphicsProfiles.ts`. Do not hard-code magic numbers in systems.
- UI state comes from `GameSnapshot` through `useSyncExternalStore`. Do not add Redux,
  Zustand, MobX or similar.
- No post-processing pipeline in V1 (ADR-009).
- Do not change an accepted ADR. If a decision must change, propose a new ADR that
  supersedes it and get approval first.

## 3. Respect the hardware limitations

Target machine: Windows 11, AMD Ryzen 7 7730U, 16 GB RAM, integrated AMD Radeon Graphics,
no dedicated GPU. The game must also run on mid-range phones.

- Desktop target: 45–60 FPS. Mobile target: 30–60 FPS. These are floors, not wishes.
- No ray tracing, real-time reflections, heavy post-processing, large textures or open-world
  scenes.
- Pool objects. Do not allocate in the frame loop (no `new Vector3()` in updates).
- Do not add draw calls or lights casually. Check `renderer.info` before and after rendering
  changes.
- Keep per-frame React work at zero. HUD updates go through the 15 Hz snapshot.
- If a change may cost frame time, measure it with `?debug=perf` and report the numbers.

## 4. One development phase at a time

- Do only the phase the user approved. **Phase 0 is complete. Do not start Phase 1 until the
  user approves it.**
- Do not start work from a later phase, even small parts of it, unless the user asks.
- Check the phase acceptance criteria in `docs/DEVELOPMENT_ROADMAP.md` before you say the
  phase is complete. Missing criteria mean the phase is not complete.
- If a phase reveals a problem with the plan, stop and report it. Do not re-plan on your own.

## 5. Avoid unnecessary dependencies

- Runtime dependencies are exactly `react`, `react-dom` and `three`. Development
  dependencies are Vite, TypeScript, Tailwind CSS, ESLint, Prettier and Vitest.
- Do not install any other package without the user's explicit approval and a new ADR.
- Do not add a service, SDK, analytics tool, UI kit, state library, physics engine, audio
  library, icon library or animation library.
- Prefer a few lines of own code over a dependency for small needs.
- Do not run `npm install <anything>` or change `package.json` outside Phase 1 or an approved
  task. The Phase 0 documents intentionally created no `package.json` and no `node_modules`.

## 6. Avoid unrelated changes

- Change only files needed for the current task. Do not refactor, reformat or "improve" code
  that is outside the task.
- Do not rename files or move modules without approval.
- Do not change documentation wording unless the task requires it. If you change a rule or
  number, update every document that mentions it so the docs stay consistent.
- Do not create new documentation files unless the user asks.
- Do not add comments that explain nothing, do not leave debug logs in code paths, and do not
  commit commented-out code.
- Do not commit or push except through the GitHub workflow in §12 (approved task or phase,
  all checks passed). Do not deploy or tag unless the user asks.
- Keep the user's existing files, branches, credentials and configuration.

## 7. Preserve existing working functionality

- Before editing a module, read it and its tests.
- Make the smallest change that meets the task.
- Do not weaken, skip or delete tests to make a build pass.
- Do not hide errors with empty `catch` blocks or by disabling TypeScript checks.
- If existing behavior must change, say what changed and why in the report.
- After your change, the project must still build, lint and pass tests.

## 8. Test every completed phase

Run the checks that match your change and the phase acceptance criteria:

| Command | Purpose | Expected in V1 phases |
| --- | --- | --- |
| `npm run build` | Type-check and production build | Exit 0 |
| `npm run lint` | ESLint | Exit 0, no errors |
| `npm test` | Vitest unit tests for pure logic | Exit 0, all pass |
| `npm run dev` | Manual check in the browser | Starts; manual checklist in the phase report |
| `?debug=perf` overlay | FPS, frame time, draw calls, triangles, resolution scale, pool counts | Meets the phase's performance gate |

- These scripts do not exist until Phase 1 creates them. Do not invent results if they are
  missing; report "not available".
- For rendering, input, audio or UI work, run the game and check the behavior yourself. If
  you cannot run it (for example, no browser access), say so.
- Write unit tests for new pure logic (vehicle math, collisions, scoring, save validation,
  police state transitions, spawn rules). Do not write browser or end-to-end tests in V1.
- Measure performance on the development machine where the phase gate asks for it. Put the
  real numbers in the report.
- Every phase report must also include a short manual checklist result (what was tried, on
  which browser, at which window size or device).

## 9. Report honestly

Every phase or task report must include:

1. **What changed** — a list of every changed or created file with a one-line reason.
2. **Checks run** — each command and its real result (pass/fail, exit code, test counts,
   measured FPS/draw calls when relevant).
3. **Not checked** — anything you did not or could not run (for example, "not tested on a
   real phone — no device available").
4. **Acceptance criteria** — each criterion from the roadmap marked met or not met, with
   evidence.
5. **Open issues** — failures, risks, decisions the user must make.
6. **Git** — the commit hash and push status after a successful commit and push (§12).

Rules:

- **Never claim a test passed if you did not run it.** Write "not run" and why.
- Do not describe a build as proof that the game works in the browser. Say what you actually
  saw.
- If a check failed, report the failure and its cause. Do not report a partial pass as a pass.
- Do not claim a performance improvement without measured numbers.
- If the work is incomplete, say it is incomplete and what remains.

## 10. Reporting format (template)

```markdown
## Phase N report — <name>

Status: complete / incomplete / blocked

### Changed files
- `path/to/file` — reason

### Checks run
- `npm run build` — pass (exit 0)
- `npm run lint` — pass (exit 0)
- `npm test` — pass (X tests)
- Manual: <browser, window size, steps, what was observed>

### Not checked
- <item> — reason

### Acceptance criteria
- [x] criterion — evidence
- [ ] criterion — not met because ...

### Open issues / decisions needed
- ...

### Git
- Commit: `<short hash>` on `main`
- Push: pushed to `origin/main` / not pushed — reason
```

## 11. Code conventions (from Phase 1 onward)

- TypeScript strict mode; avoid `any`; prefer explicit types on public functions.
- Modules are plain ES modules with named exports. Default exports only for React screen
  components where Helpful.
- File names: `PascalCase.ts` for modules exporting a class or a React component,
  `camelCase.ts` for functions and constants.
- No circular imports between systems. Shared types live in `src/shared/`.
- Units: meters, seconds, m/s internally. Convert to km/h only for display.
- Use the single seeded RNG from `src/game/core/Rng.ts` in gameplay code for reproducible
  tests.
- Comments explain "why", not "what". Keep them short.
- Commit and push only through the GitHub workflow in §12. Use short imperative subjects
  and one logical change per commit.

## 12. GitHub workflow

This local project is connected to `origin`:
`https://github.com/dheeraj-x-7/highway-pursuit.git`. The active branch is `main`. Work
directly in this local project and push to `origin/main`.

After each approved development task or phase:

1. Inspect the changes with `git status` and `git diff`. Check that only files needed for the
   task changed, and that no secret, credential, `.env` file or `node_modules` is included.
2. Run the relevant build, lint and tests (§8).
3. If every check passes, create one meaningful Git commit on `main` with a short imperative
   subject.
4. Push the commit with `git push origin main`.

Rules:

- Do not push untested or broken changes. If a check fails, do not commit or push.
- Never force-push (`--force`, `--force-with-lease`). Never overwrite remote history. Never
  delete branches or tags on `origin`.
- Never commit secrets, credentials, API keys, passwords, `.env` files or `node_modules`.
  The root `.gitignore` excludes them.
- If a push fails, report the exact error and do not claim success. If the push is rejected
  because the remote has new commits, fetch and inspect them first. Reconcile only when it is
  safe. Stop and ask the user when manual conflict resolution is needed.
- After each successful push, report the commit hash, the branch (`main` → `origin/main`) and
  the push status in the task report (§10).

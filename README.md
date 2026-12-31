# RELAY · Incident Command

A live incident room and postmortem tool for a small healthcare IT team: declare, run, notify under HIPAA, and learn from it.

**Live demo (published design):** https://afthab-incident-command.vercel.app

**RELAY redesign preview:** https://incident-command-git-redesign-syed260801-8454s-projects.vercel.app

The command deck puts the active incident queue, an interactive schematic of the clinic network, the selected incident and recorded event playback in one workspace. The screenshots below are from the redesign preview at 1440 × 900.

Cedarline Health is a fictional outpatient group: 9 clinics across North Carolina, South Carolina, Tennessee and Virginia, a remote revenue-cycle team and 162 staff, covered by HIPAA. Its IT team is three people plus a privacy officer and a communications lead. Incident Command is where they run an incident from the first alert to the published postmortem. All people, vendors, incidents and patient counts in it are invented.

## The problem

When the file server at a clinic starts encrypting itself at 9 pm, a small IT team does not lack effort. It lacks structure, and the same things go wrong every time:

1. **Nobody declares.** People work the problem in a group chat for an hour before anyone says "this is a SEV1", so leadership hears late and nobody owns the call.
2. **Roles blur.** The person fixing the server is also answering the CEO and trying to remember what happened when. Updates stop, the timeline is rebuilt from memory the next day.
3. **The HIPAA clock is invisible.** The 60-day notice deadline starts at discovery, not when someone finally opens the breach question. The four-factor assessment is skipped, so the incident is either over-reported or, worse, quietly not reported.
4. **Postmortems blame and then evaporate.** "Human error" goes in the root cause, action items have no owner or date, and the same outage happens again in six months.

## What it does

- **Declare in one screen.** Five incident types (ransomware, lost or stolen device, EHR outage, misdirected email with PHI, phishing compromise). A severity matrix turns plain questions (is patient care stopped, at how many clinics; is PHI involved and how many records; is it spreading; is a core system down; is malware active) into SEV1 to SEV4, shows why, and sets the acknowledge, update and resolve targets and who gets paged. The commander can override with a written reason, which is logged.
- **Four roles.** Incident Commander, Communications, Operations and Scribe. Each browser tab acts as one role ("Acting as" in the header). Permissions are enforced in the data layer, not just hidden in the UI: only Communications and the commander post stakeholder updates, only the commander changes status, severity or signs the HIPAA determination.
- **Big clocks.** Elapsed time, time to the next stakeholder update (overdue clocks turn orange), and a live ticker of every active incident across the top of every page.
- **Timeline with a keyboard quick-add.** Press `/` from anywhere in the room, type, press Enter. Prefix `d:` for a decision, `a:` for an action, `n:` for a note; Alt+1 to Alt+4 switch type. Backdate with `14:05` or `-15m`. Status, severity, role and runbook changes log themselves. Filter and export as CSV.
- **Runbooks as checklists.** A runbook per incident type in four phases (contain, assess, recover, notify), each step tagged with the role that owns it and flagged when it feeds the HIPAA record. Steps can be marked not applicable with a reason. Ticking a step writes it to the timeline.
- **Stakeholder updates from templates.** Clinic staff, leadership, and partners and vendors each get a template filled from the incident (status, sites, workaround, next update time). Anything left in `[brackets]` blocks posting. Posting resets the update clock.
- **HIPAA breach assessment and notification clock.** Walks the 45 CFR 164.402 definition in order (is it PHI, was it secured, does an exception apply, then the four-factor low-probability assessment) and works out every notice owed with a countdown: individuals, media per state, HHS (immediately or in the annual log), business associate notice, substitute notice, law enforcement delay, and a "check your state" list for state attorney general rules. The commander signs the determination; changing any answer removes the signature.
- **Breach clock page.** Every running deadline across all incidents, the annual HHS log per calendar year with a "record filing" action, and the full assessment register as CSV.
- **Blameless postmortems.** Starting one fills summary, impact, detection, response and a key timeline from the scribe's log. Add what went well and poorly, contributing factors by category, the five whys and action items with owners and due dates. A live lint flags blaming language ("should have", "human error", "failed to", staff names) and publishing is blocked until it is fixed and the minimum sections are done. SEV1 and SEV2 incidents cannot be closed until their postmortem is published. Download as Markdown or print.
- **Action items tracked to closure.** Across all incidents: open, overdue, closed on time, mean days to close, reassign, and close as "won't do" only with a reason.
- **Metrics.** MTTA and MTTR (mean and median), targets met per severity, by type, and monthly bars, over 90 days or 12 months.
- **Live across tabs.** Open two tabs, act as a different role in each, and changes appear in the other immediately, with a presence line showing which roles are in which incident.
- **Demo data.** 21 past and live incidents, including a live SEV1 ransomware incident and a phishing breach with 1,318 affected people across four states. "Reset demo data" in the footer restores it.

## Screenshots

![RELAY command deck with interactive clinic theatre and event replay](docs/screenshots/board.png)

| Incident room                                                                               | HIPAA breach assessment                                                                                 |
| :------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------ |
| ![The live ransomware incident with timeline and roles](docs/screenshots/incident-room.png) | ![A presumed breach with the 60-day notification clock running](docs/screenshots/breach-assessment.png) |

![The breach clock: every notice deadline, the annual HHS log and the assessment register](docs/screenshots/breach-clock.png)

Mobile layouts at 375 px, with the same metrics and action controls as the desktop application:

| Monthly metrics                                                             | Action items                                                                            |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| ![Monthly series arranged for a phone](docs/screenshots/mobile-metrics.png) | ![Action records with touch-sized status controls](docs/screenshots/mobile-actions.png) |

## How it works

Everything runs in the browser. There is no server and no account. On first visit the app builds the demo dataset relative to today, stores it in IndexedDB, and every change goes through a small repository that checks permissions, validates input and writes timeline events in one transaction.

```mermaid
flowchart LR
  D["Declare<br/>severity matrix"] --> I["Incident<br/>roles, status, clocks"]
  I --> T["Timeline<br/>quick-add, auto events"]
  I --> R["Runbook<br/>checklist per type"]
  I --> U["Updates<br/>templates, cadence"]
  I --> B["Breach assessment<br/>164.402 to 164.414"]
  B --> C["Notice clock<br/>individuals, media,<br/>HHS, BA, state"]
  T --> P["Postmortem<br/>auto-filled, linted"]
  P --> A["Action items<br/>owner, due, closure"]
  I --> M["Metrics<br/>MTTA, MTTR"]
  subgraph Tab sync
    S["BroadcastChannel<br/>field-level merge"]
  end
  I -.-> S
```

### The rules

**Severity.** The most severe matching criterion wins.

| Level | Any of                                                                                                                            | Acknowledge | Updates      | Resolve | Postmortem  |
| :---- | :-------------------------------------------------------------------------------------------------------------------------------- | :---------- | :----------- | :------ | :---------- |
| SEV1  | care stopped at 2+ clinics; malware actively encrypting or spreading; spread across sites; confirmed PHI exposure of 500+ records | 15 min      | every 30 min | 4 h     | required    |
| SEV2  | care stopped at one clinic; a core system down; confirmed PHI under 500; possible PHI of 500+                                     | 30 min      | every 60 min | 8 h     | required    |
| SEV3  | care slower with a workaround; possible PHI under 500; a single device or account                                                 | 4 h         | every 4 h    | 3 d     | recommended |
| SEV4  | anything else                                                                                                                     | 24 h        | daily        | 10 d    | optional    |

**MTTA** is detection to declaration (the moment there is an owner). **MTTR** is detection to resolution. Each incident is scored against its own severity's targets.

**HIPAA breach determination** (45 CFR 164.402), in this order:

1. Not PHI: no notification.
2. Unknown: the assessment is open, and the clock is still running from discovery.
3. Secured PHI (encrypted to HHS guidance with the key safe, or destroyed): not "unsecured PHI", so no notice. A note on how it was secured is required.
4. One of the three exceptions in 164.402(1) applies: not a breach. A note is required.
5. Any factor rated medium or high: breach.
6. All four factors rated low, each with a written justification: low probability of compromise, not a breach.
7. Otherwise: **presumed breach**, which is how the rule treats an impermissible use or disclosure until the assessment shows otherwise.

**Deadlines**, all in calendar days:

- Individuals (164.404): without unreasonable delay and no later than 60 days after discovery. Discovery is the first day the breach is known, or would have been known with reasonable diligence, to any workforce member or agent.
- Media (164.406): when **more than 500** residents of one state or jurisdiction are affected, prominent media outlets serving that state, on the same 60-day limit. The regulation says "more than 500", so exactly 500 in a state does not trigger it.
- HHS (164.408): for breaches affecting **500 or more** individuals in total, at the same time as the individual notices. For fewer than 500, keep a log and report no later than 60 days after the end of the calendar year of discovery (1 March, or 29 February in a leap year).
- Business associate (164.410): notify the covered entity no later than 60 days after the associate's own discovery. If the associate acts as Cedarline's agent, its discovery date counts as Cedarline's; otherwise Cedarline's clock starts when it is told.
- Substitute notice (164.404(d)(2)): 10 or more people with out-of-date contact details need a website notice or major print or broadcast media plus a toll-free number; fewer than 10 can be reached by another written, phone or other means.
- Law enforcement delay (164.412): a written statement delays notice until the date it gives. An oral statement delays it for at most 30 days from when it was made. The tool reads the delay as pushing the deadline out to the later of the normal deadline and the end of the delay, which is the conservative reading.
- State law: listed per state with affected residents as "check your state", because state deadlines, attorney general notice and credit monitoring rules vary and some are stricter than HIPAA.

**Not legal advice.** The app says this wherever the breach rules appear. It is decision support for a privacy officer, who should confirm every determination and deadline with counsel.

**Tab sync.** Each record is stored with a per-field hybrid logical clock stamp. Tabs broadcast changed records on a BroadcastChannel and merge them field by field (last writer wins per field), so two tabs editing different fields of the same incident both keep their change, and applying the same change twice or out of order gives the same result. Timeline events are a grow-only set. Tabs send a presence heartbeat every 4 seconds and drop peers after 12.

### Project layout

```
src/
  domain/   pure logic: severity, breach, sync, metrics, actions, postmortem, quickadd, runbooks, templates, lifecycle, time, csv
  data/     Dexie schema, repository (permissions, validation, timeline writes), people and the demo seed
  app/      store (state, BroadcastChannel sync, presence), shell, hooks
  pages/    one file per screen, lazy loaded; the incident room's tabs live in pages/room
  ui/       shared components (clocks, badges, buttons, fields, dialog)
e2e/        Playwright smoke tests and the README screenshot script
```

## Framework mapping

| Requirement                                                                                                 | What in Incident Command supports it                                                                                   |
| :---------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- |
| HIPAA 164.308(a)(6)(i) and (ii): security incident procedures; identify, respond, mitigate, document        | Declaration with a severity matrix, roles, runbooks per type, a timestamped timeline and the published postmortem      |
| HIPAA 164.402: breach definition, exceptions and the four-factor risk assessment                            | The breach assessment, its required justifications and the signed determination                                        |
| HIPAA 164.404, 164.406, 164.408, 164.410, 164.412: notices and timing                                       | The notification clock, the breach clock page, the annual HHS log and the recorded sent dates                          |
| HIPAA 164.414 and 164.530(j): burden of proof and documentation                                             | Signed determinations, the assessment register CSV and the timeline as the record of what was known when               |
| SOC 2 CC7.3 to CC7.5: evaluate events, respond to incidents, recover                                        | Severity classification, roles and runbooks, recovery steps, stakeholder updates, postmortems and tracked action items |
| ISO/IEC 27001:2022 A.5.24 to A.5.28: incident management planning, assessment, response, learning, evidence | Playbooks, the matrix, the incident room, postmortems and action items, the exportable timeline                        |

Mappings are a reasonable professional reading of each framework. They are not an official crosswalk from HHS, the AICPA or ISO, and none of this is legal advice.

## Run it locally

Requires Node 22 and pnpm.

```bash
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 pnpm install
pnpm dev            # http://localhost:5401
```

Other scripts:

```bash
pnpm build          # typecheck and production build into dist/
pnpm preview        # serve dist/ on port 5401 with the production security headers
pnpm lint           # ESLint, zero warnings allowed
pnpm typecheck      # TypeScript strict mode
pnpm test           # Vitest unit and repository tests
pnpm test:e2e       # Playwright smoke tests against the production build (uses installed Google Chrome)
pnpm screenshots    # regenerate docs/screenshots at 1440x900
```

Things to try:

1. Open the live ransomware incident. Press `/`, type `d: restore from the offline snapshot` and press Enter.
2. Switch "Acting as" to Ops and open Updates: posting is refused. Switch to Comms, pick Leadership and post.
3. On the HIPAA breach tab, rate all four factors low with a reason each and watch the presumed breach clear and the 60-day clock disappear. Rate one high and it comes back.
4. Open the Greenville circuit outage, start its postmortem, write "should have" anywhere and see the blameless lint stop publishing.
5. Open a second tab as Scribe on the same incident and log something. It appears in the first tab straight away.
6. Declare a new incident and watch the severity change as you answer the matrix questions.

## Tests

- **Unit and repository tests (Vitest), `src/**/*.test.ts`: 172 tests in 11 files.**
  - `breach` (35): every determination path in order, justification length rules, discovery for internal, agent and independent business associates, the 60-day individual deadline, media at more than 500 per state (500 exactly does not trigger it), HHS immediate at 500 or more, the annual deadline (1 March, 29 February in leap years, a 31 December discovery), states never added together for media, written and oral law enforcement delays, substitute notice thresholds, met, late, open and overdue status.
  - `severity` (17): each matrix criterion, highest wins, defaults per type, acknowledge and resolve targets, the next-update clock and overdue state.
  - `sync` (16): stamp encoding and ordering, the hybrid clock, field-level merge that is commutative, associative and idempotent, concurrent edits to different fields, event set merge, presence expiry, message validation.
  - `postmortem` (22): auto-fill from the timeline, key timeline selection and offsets, refill, blameless lint, five whys depth and root cause, publish blockers, due date in business days, Markdown export.
  - `actions` (11), `metrics` (10), `quickadd` (10), `lifecycle` (10), `misc` (11): action status rules and on-time stats; MTTA and MTTR means, medians, per severity, monthly buckets; quick-add prefixes and backdating; role permissions and status transitions including the close gate; time helpers, runbooks, templates and the CSV formula-injection guard.
  - `data/seed` (13), `data/repo` (17): the seed is consistent and every planted case shows up; the repository against an in-memory IndexedDB: seeding once when two tabs race, declaring with yearly ids, overrides needing a reason, role refusals, placeholder checks on updates, backdated entries, the SEV1 close gate, runbook reasons, a breach assessment through to a signed determination and notices, the annual filing, postmortem blockers, an action item to closure, two tabs editing the same incident, and reset.
- **End-to-end (Playwright), `e2e/smoke.spec.ts`: 10 tests** against the production build, served with the same security headers as production: the board and its Start here panel, declaring an incident, the quick-add line, runbook and role-gated updates, clearing a presumed breach and signing it, drafting, linting and publishing a postmortem, closing overdue action items, two tabs syncing with presence, phone width (375 px) with no sideways scroll and the menu, and a pass through every page asserting the CSP and other headers with no console errors or CSP violations.

## Security notes

- **No data leaves the browser.** No backend, no analytics, no third-party requests, no cookies. Data lives in this browser's IndexedDB; "Reset demo data" or clearing site data removes it. Tab sync uses BroadcastChannel, which never leaves the browser.
- **Strict headers** (see `vercel.json`):
  - `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; ... object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'`. No inline scripts or styles and no `unsafe-eval`.
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`
  - `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`
  - `Permissions-Policy` disabling camera, microphone, geolocation, payment, USB and similar features.
- **Sync messages are validated** before they are merged; malformed messages are ignored.
- **CSV export guards against formula injection**: cells starting with `=`, `+`, `-`, `@`, tab or carriage return are prefixed so spreadsheet apps treat them as text.
- **Fonts are self-hosted** (Barlow and Barlow Condensed via Fontsource). No font CDN.
- **Honest limits.** "Acting as" demonstrates role separation; it is not authentication, and anyone with the page can pick any role. Sync is between tabs of one browser, not between people; a real deployment would put the same merge logic behind a server with identity.

## Built by

Built by [Syed Afthab](https://afthab-in.github.io/).

MIT licensed. See [LICENSE](LICENSE).

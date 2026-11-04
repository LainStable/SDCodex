# Stage 7 — Critic Review

**Target:** `docs/designs/automated-test-suite.md`, FeatureRange lines 1–540
**Standard:** `resources/document_standards/feature-spec-standard.md`
**Reviewers:** `egm-design` (Hostile Design Critic), `egm-structural` (Structural Layout Validator), `egm-style` (Technical Copy Editor)
**GoldfishContext:** `AGENTS.md`, `MEMORY.md`, `backend/sdcodex/rebuilder.py`, `backend/sdcodex/__init__.py`

**Scope note.** The protocol maps `feature-spec-standard` to `egm-design` and
`egm-structural`; `egm-style` is unmapped and audits readability against the
same standard.

---

## Verdict

**Do not proceed to implementation.** Three reviewers, working from three
distinct lenses, reached the same conclusion and found overlapping root
causes.

| Reviewer | Blocker | Major | Nit |
|---|---|---|---|
| `egm-design` | 2 | 9 | 2 |
| `egm-structural` | 2 | 7 | 7 |
| `egm-style` | 3 | 15 | 28 |

**Distinct root causes behind 42 findings:**

1. **The placement decision is incoherent** — all three reviewers.
2. **The document's risk analysis is dispersed, not absent** — structural.
3. **The design argues for a failure mode that no longer exists** — design.
4. **The document asserts conclusions instead of demonstrating them** — style.

---

## Blocker — The placement rules cannot all hold (all three reviewers)

**Design B1 · Structural (duplication + taxonomy) · Style B3**

The document states that the suite *"writes only inside `testing/`, and never
inside the deployed application tree that the container serves"* (188–189),
while planning to add `run_tests.sh`, `backend/tests/`, `backend/conftest.py`,
`testing/app/src/lib/*.test.ts` **inside that deployed tree** (196–234,
487–490), and to modify `testing/app/package.json` — which the document
itself says the image build reads.

The design critic's objection is the sharpest form: **inert source files are
still modifications to the protected deployment**, and `package.json` is not
inert because `npm ci` reads it. The document's own rule is about avoiding any
edit, not merely avoiding runtime effects.

**Evidence.** The Placement Rules section (728–783) admits the contradiction
and argues the files are harmless. But the specification half never resolves
it, and the structural reviewer shows the rules are stated **three
mutually inconsistent ways** — *"additions to the `testing/` tree and nothing
else"*, *"never inside the deployed application tree"*, and *"The frontend
test files are **the only** additions to `testing/app/`"* — with no
cross-reference between them.

**Compounding it:** the style reviewer asks the question nobody answered —
**who writes to `testing/`, and where does that author commit?** Since
`testing/` is a working tree of the same repository with the same `origin`,
a commit made there advances the project's history, and the document says so
itself: *"a `git pull` in `testing/` moves the deployed instance forward"*.

**Required.** Choose one coherent model:

1. **Dedicated test repository** — new, separately owned, containing only test
   code and orchestration. The deployed `testing/` tree is untouched.
2. **Core-owned tests** — tests live in core (`backend/tests/`,
   `app/src/**/*.test.ts`); the deployed tree is untouched because a test
   suite never runs inside a deployment. This satisfies every rule AGENTS.md
   actually states.
3. **Explicitly exception the deployed tree** — define exactly which files may
   change, how deployment identity is verified, and how those changes are kept
   out of the deployed image.

---

## Blocker — Nothing binds the tested tree to a revision (design)

**Design B2**

The suite lives in one working tree, imports code by filesystem path from
another, and tests *"the core tree"* while `testing/` is 25 commits behind. **No
requirement binds the tested core checkout to the commit being proposed,
pushed, or released.**

The document treats this as solved by saying *"the fixtures resolve the core
checkout by path"*. A path identifies a directory, not a revision.

**Why this is a Blocker rather than a Major:** it creates a false-green risk
at the exact point the suite exists to protect — the core update/rebuild flow.
A regression can pass locally and be absent from CI, or a CI run can exercise
stale code while reporting success. The project already maintains a separately
drifting Docker test deployment; a second independently drifting source tree
compounds it.

**Required.** Specify a revision contract: the tested tree must be at an
exact Git commit recorded in the test report; the suite must fail on a dirty
tree or explicitly report uncommitted changes; CI must check out the candidate
core commit and run against that checkout; the release process must state
which commit the suite passed. Also decide whether the suite targets the
working tree during development, a candidate merge commit, or the deployed
revision — those are different products.

---

## Blocker — The suite does not test the failure it justifies itself with (design)

**Design Major, raised to Blocker by this review**

The stated root problem is the rebuild self-kill: *"the rebuild ran in a thread
inside the app container, so `me.stop()` killed its own process. All six
logged rebuilds died at 'stopping old self', the container swap never ran"*
(37–41).

**Verified against the source: `me.stop()` no longer exists.** There is no
`.stop()` call anywhere in `rebuilder.py` or `swap_helper.py`. The flaw was
fixed by delegating the irreversible swap to a short-lived helper container
(`rebuilder.py:517`, `entrypoint=["python", "-m", "sdcodex.swap_helper"]`),
and `MEMORY.md:25` records the fix. The design critic states this directly:
*"The current implementation no longer performs `me.stop()` in that thread."*

Meanwhile the suite **explicitly excludes** the code where any recurrence
would live: *"The Docker-dependent half of the rebuild — `_rebuild_container()`,
the blue-green swap, the sibling lifecycle — is not unit tested"* (293–297).

So the design's headline justification is a defect that is already fixed, and
the proposed suite would not have caught it. Testing `_resolve_ports()` and
`_interp()` establishes nothing about the blue-green mechanism.

**Required.** Either add a disposable, uniquely-named Docker integration
project (never `sdcodex:latest`, never the protected container, randomised
names/ports with teardown), or extract the swap specification and
orchestration state machine into a pure, exhaustively testable component with
contract tests for the Docker adapter. **At minimum**, revise the root-problem
argument so it does not imply the suite prevents recurrence of the
documented self-kill incident.

The current-architecture risks that need naming instead: the helper launches
but crashes before swapping; the sibling is healthy but missing required
runtime configuration; the old container is removed while the new one is not
actually serving the expected host port; stale sibling/helper containers
conflict with later runs.

---

## Blocker — The mandatory "Risks & Mitigations" section does not exist (structural)

**Structural Blocker 1**

The standard requires a section identifying *"security implications,
scalability limits, and how they will be mitigated"*. **No such section
exists.** Verified: zero occurrences of a `Risks` heading anywhere in the
document.

The content exists, but is smeared across four sections with different
intents: security risks under `### Security and privacy` (453–468);
scalability under `### Runtime and cost` (470–480); scope under `## Non-Goals`
(78–89) **and again** under `### What is not being built` (352–364);
residual unknowns under `## Open Questions` (140–160) — which is positioned
*before* the architecture, and three of whose five questions are answered
later in the document.

Measured: within the Non-Functional Requirements section, "failure mode",
"scalab", "mitigat" and "risk" appear **zero** times.

**Required.** Add a `## Risks & Mitigations` section naming failure modes,
security implications, scalability limits and their mitigations. This is
template compliance, not a stylistic preference.

---

## Blocker — `Non-Goals` and `What is not being built` state the same exclusions twice (structural)

**Structural Blocker 2 · Style M8 · Design (Alternatives Rule)**

Verified item-for-item:

| Non-Goals (78–89) | What is not being built (352–364) |
|---|---|
| Not a browser-based end-to-end suite | No browser-based end-to-end suite |
| Not a coverage-percentage gate | No coverage percentage gate |
| Not a rewrite of production code | No refactoring of production code to add injection points |
| — | No Docker-based integration environment |

Only the plugin-repositories exclusion is unique to the second list — and it
smuggles in a new normative scope claim that appears nowhere in the Goals /
Non-Goals contract.

**Required.** Keep `## Non-Goals` as the single normative scope section;
reduce `### What is not being built` to a pointer plus the one genuinely
additional item, or fold that item into Non-Goals. Two lists will drift.

---

## Blocker — The Alternatives section evaluates preferences, not viable designs (design · style M15)

**Design Major · Style M15**

The Alternatives Rule requires *"specific, documented reasons"* and a proof
that other viable designs were considered. Several rationales misstate the
alternative:

- **Alternative A** is rejected because its *"natural implementation"* would
  use the protected deployment. A viable Docker integration would use a
  disposable project with unique names, ports, image tags and volumes — which
  the document itself acknowledges at 529–532, but never evaluates as an
  alternative.
- **Alternative B** treats core placement as contradicting the
  never-edit-deployment rule. A test directory in the core source repository
  does not modify the separate deployed tree.
- **Alternative C** is a *sequencing* argument ("no test suite exists to
  protect a refactor"), not a technical rejection.
- **Alternative D** rejects the browser suite on cost grounds without
  addressing its additional coverage value.

And the most obvious alternative to the placement decision is **not evaluated
at all**: put the suite in `testing/` but test the `testing/` tree — accept
the stale code and test the deployed instance. The document's answer to it is
one sentence in the middle of a bulleted list (201–205), when it is the
strongest argument the document has and belongs in the Alternatives section.

**Required.** Re-evaluate at least: core-owned unit tests plus CI with the
protected deployment read-only; a dedicated test repository separate from the
deployed checkout; disposable Docker integration with unique
project/image/container names; extracting and testing the rebuild state
machine before full integration.

**Attribution — a correction to the style review.** The style reviewer rates
the five *"Rejected by author:"* prefixes a standard violation. **The standard
forbids attributing a rejection "to a maintainer without linking their issue,
discussion, or PR."** The author is not a maintainer, so the document complies
literally. This is recorded as a wording nit, not a violation.

---

## Major — The isolation claim is not established

**Design Major · Style B2**

`create_app()` is not a pure factory. Verified in source: it loads installed
plugins (`__init__.py:232`), starts the remote-update probe thread
(`:236`) — which performs `git ls-remote` against GitHub — and initializes
the download manager (`:243`).

The suite's `sys.path` fixture inserts the **core** `backend/` directory, so
`updater.root_dir()` resolves to the **core checkout root** and
`load_plugins` loads the core tree's `plugins/*` into the test process —
registering their Flask blueprints in the shared `sys.modules`. That is
precisely the collision class AGENTS.md warns about.

The design also asserts that `DATABASE_URL` takes precedence over `db_path`
— the reviewer is right, though the mechanism is subtler than stated:
`_database_path(db_path)` prefers `db_path` (`__init__.py:20–22`), but
`SQLALCHEMY_DATABASE_URI` (`:134–136`) prefers `DATABASE_URL` unconditionally,
and the URI is what SQLAlchemy connects to. So `db_path` still steers
`db_file` (and therefore where the secret-key file is written) while
`DATABASE_URL` decides the real database.

**Required.** Name one authoritative database configuration path; ensure both
inputs resolve to the same temporary file; specify lifecycle hooks or context
configuration for plugin loading, update probing, download-manager workers,
secret-key creation and background-thread cleanup; assert the resolved URI and
secret-key paths stay under `tmp_path`.

---

## Major — The "never touches Docker" guarantee is asserted, not tested

**Design Major**

The spec promises the deployment's *"container, image tag and filesystem are
identical"* after a run. The mechanism merely monkeypatches
`rebuilder._docker_client()`. That prevents code under test from obtaining
the real client *if the patch is correctly scoped*; it does not prove the
global invariant. A missed call path, a subprocess, a direct Docker SDK
import or an accidental `docker` CLI invocation would violate the rule
undetected — in a module that controls container names and performs
destructive container removal.

**Required.** Add an environment-safety test that records container
IDs/images/names/mounts and image digests before and after, fails on any
change to protected resources, detects `docker` CLI invocation, and — where
possible — runs with the Docker socket unavailable.

---

## Major — The Compose-split test asserts an implementation, not a contract

**Design Major · Style M7**

The architecture says *"asserts three things"*; CUJ 3 lists a **different**
three; the plan lists **four**. The sets are not the same.

Two of the proposed assertions are structurally vacuous:
`updater._ensure_markers` *appends* the markers when missing and
`apply_volume_config` only ever writes the override file — so "the core file
contains no marker" and "the override contains the marker" are guaranteed by
the code. And *"the marker-delimited region parses as valid YAML"* slices a
fragment that is not a YAML document: `updater.py:1101–1105` writes lines
indented under `volumes:`/`environment:` keys that live *outside* the markers.

**Required.** The valuable assertion is: *"the override file parses as valid
YAML, the plugin-tagged entries appear only between the markers, and
`services.sdcodex.volumes` / `.environment` contain exactly the tagged
lines."* Define the assertion set once in the spec half and have CUJ 3 and
the plan reference it.

---

## Major — The static link check cannot establish a routing contract

**Design Major**

The proposed regex over `href` values misses links generated in JavaScript,
single-quoted attributes, `src` references, form actions, query/fragment
variations, relative links without `.html`, wrong plugin ids, and links whose
target slug does not exist. It also never checks that every
`nav_items[].page` in a manifest has a corresponding HTML file — which is
part of the routing contract AGENTS.md describes.

**Required.** Use an HTML parser, validate both `href` and `src`, and add
manifest-to-file and file-to-slug consistency checks. Define the supported
route grammar before defining "valid".

---

## Major — Decision tracking is broken (structural · style M10)

**Structural Major 4 · Style M10 · Design Major (CI)**

`## Open Questions` poses five questions. Four are answered later in the
document, none is marked closed:

- *Docker stubbing depth* — answered at 299–304 ("This is the whole of the
  'Docker stubbing depth' answer"), 160 lines later.
- *Frontend runner* — partially answered at 323–327.
- *Language* — answered by the two-runner design at 216–217.
- *Plugin coverage* — answered at 361–364.

Only *CI trigger* remains genuinely open. **And the CI question cannot be
answered as posed**, because the architecture has no CI-able unit: a CI job
cloning core has no `testing/` sibling, and a CI job in `testing/` resolves
its subject through an environment variable pointing at a checkout CI does not
have.

Compounding this, `## Future Improvements` re-proposes three designs the
document explicitly rejected — Alternative A (as *"a rebuild smoke test
against a disposable daemon"*), Alternative D (as *"browser-level UI
coverage"*), and a property-based variant of the port tests that contradicts
Goal 2 — without marking any of them as revived.

**Required.** Mark each question Open or Resolved in place; resolve the CI
trigger in the specification; record revived alternatives as deferred
alternatives with their reasoning rather than as future improvements.

---

## Major — The "single command" contract is stated four times with three different stage sets

**Structural Major 5 · Style M26 · Design (CI)**

- 237: *"backend suite, then the frontend suite, then the plugin checks"* — three.
- 241–251 (diagram): three boxes, but drawn with **four** columns of `|` —
  a malformed diagram.
- 790–792 (plan): *"Plugin stage: `pytest` from `testing/backend/`"* — the
  plugin check is a **pytest** module in the same directory as the backend
  suite, so it **already runs in the backend stage**. The "third stage" and
  the `--plugin-only` flag describe a stage that does not exist separately.

The command surface is Goal #1 and the central user-facing contract of the
feature. Restating it in four places with a mismatched taxonomy lets the spec,
the diagram and the plan drift independently.

**Required.** State the pipeline once, in the spec half, and reference it.

---

## Major — `## Technical Plan (Architecture)` conflates two document layers

**Structural Major 6**

The standard names the section `Proposed Architecture`; the document names it
`Technical Plan (Architecture)` — and then places a *scope* statement
(`### What is not being built`) inside it, which is what produced the
duplicate Non-Goals list. The actual Technical Plan is a separate H2 at 541
using the same word "Plan".

**Required.** Rename to `## Proposed Architecture` and move the scope
statement out of it.

---

## Major — The "one command" promise is not an enforcement mechanism

**Design Major**

The goal is that failures occur *"before a change reaches the deployment"*,
yet no pre-push hook, CI workflow, required status check, branch protection or
release gate is specified — and the design says the suite lives in a separate
repository reading another checkout by path. A developer-run script in a
separate repository does not satisfy the stated goal.

**Required.** Specify the enforcement architecture: where CI runs, what it
checks out, how the protected deployment stays isolated, which status check is
required, and whether release automation consumes the result.

---

## Major — The dependency strategy is not safely achievable as stated

**Design Major**

The suite pins its own test dependencies and reads production dependencies
from the core tree *"at run time"*, with no isolated environment, no
resolution policy, and no statement of whether production requirements are
installed alongside the test requirements. If installed together, a production
dependency can upgrade the runtime under test; if only test requirements are
installed, the imports fail because Flask and SQLAlchemy are absent. The
frontend has the same problem with `node_modules` and the TypeScript config.

**Required.** Specify an isolated virtual environment; whether production
requirements are installed, checked, or a prerequisite; how the frontend
runner resolves core dependencies and TypeScript configuration without writing
into core; and the behaviour when core dependencies are missing.

---

## Major — The security section omits the exposures that matter

**Design Major**

Unaddressed: temporary databases and secret-key files may hold password hashes
or session data and need restrictive permissions and cleanup; test artifacts
and failure output may leak environment variables, cookies, tokens or database
contents; the core checkout is imported across a trust boundary without
verification that it is the intended repository; the suite reads the deployed
`.env` and Compose files, so real GitHub tokens can reach fixtures or error
logs; and the network prohibition does not exclude localhost, where a
developer's live SDCodex instance may be running.

**Required.** Add a data-handling and trust-boundary section covering artifact
redaction, temporary-file permissions and cleanup, repository identity
verification, localhost exclusion, and explicit rules for reading `.env` and
SQLite data from the protected deployment.

---

## Major — Success criteria are not measurable

**Design Nit raised to Major · Style M2**

*"Runs every test"*, *"meaningful red result"* and *"must complete in
seconds"* have no numeric thresholds. A requirement with no threshold cannot
fail.

The style reviewer catalogues the vague quantifiers: *"a few seconds"* (254),
*"must complete in seconds"* (473), *"a large install"* (86), *"twenty
places"* (203), *"a suite developers wait on is a suite developers skip"* (473),
*"a single combined summary is worth more than a few seconds of wall-clock
saving"* (253–256). The comparison that justifies sequential stages is
between two unquantified quantities.

**Required.** Give every performance and cost claim a number with its source,
or restate it as a decision rule.

---

## Major — Terminology drift across sections (style)

**Style M3 · Structural (Additional Resources)**

One concept, many names. The `testing/` directory is called *"the sibling
`testing/` repository"*, *"the sibling repository"*, *"the test
environment"*, *"the deployed test directory"* and *"the core test
environment"* across 18, 166, 177, 131, 374 and 390. The document explicitly
argues that `testing/` is **not** "the test environment" (and then says it
is, at 177). The frontend runner is "Vitest", "Node's own test runner",
"Node-native" and "Node's built-in test runner". The subject under test is
"the core tree", "the core checkout" and "core's `app/src/lib/categories.ts`".

**Required.** Declare one canonical name per entity in a short glossary near
the top and use it verbatim.

---

## Major — The Overview is advocacy, and the document argues rather than shows (style)

**Style B2 · B3 · M4 · M5**

*"a frontend suite that covers the fallback chains and path-parsing helpers
where silent regressions have previously originated"* asserts a causal
history the document never evidences — the architecture section describes
those targets as *risks*, and only `fanIcon.tsx` appears in the project record
as a real past problem.

*"a thing to observe, not a thing to test"* is a slogan, and the actual
argument — that `testing/` is 25 commits behind and its sources differ from
core's — is buried mid-bullet as the section's strongest sentence. The
commit-distance figure is then stated twice in two forms (*"twenty-five
commits"* / *"25 commits"*) and pinned to "at the time of writing", so it is a
stale number inside a design that depends on it.

**Required.** Cut the Overview to what the feature is and covers; move the
placement rationale to the section that argues it; lead with the
stale-code argument; state the commit distance once, dated, with the command
that produces it.

---

## Nit — Consolidated

| # | Finding | Reviewer |
|---|---|---|
| 1 | The dated correction blockquote interrupts the Problem narrative and addresses "the statement above" — a fresh reader has no referent. Fold it into the prose. | style B1/B14, structural |
| 2 | The Problem stacks three unlabelled arguments in three failure domains; the CUJs read as unrelated criteria because the problems are never named as a set. | style B2 |
| 3 | `Future Improvements` restates three rejected designs as future work with no revival marker. | structural, style M12 |
| 4 | `Rollout` sits under Non-Functional Requirements but is a delivery-plan topic. | structural |
| 5 | The Overview says *"exactly as they are"* — a byte-level claim the document cannot support, since the suite writes into `testing/`. | style N4 |
| 6 | *"twenty-five commits"* vs *"25 commits"* vs *"the nine port scenarios"* vs *"the nine scenarios previously only argued about"* vs *"the nine documented scenarios"*. | style N5 |
| 7 | CUJ 2's title says *"get told if it is wrong"*; its Then clause says *"identifies which behaviours changed"* — different claims. | style N6 |
| 8 | *"That gap has already cost the project once"* — contradicted by the next sentence's *"All six logged rebuilds"*. | style N8 |
| 9 | `--- PLUGIN ENV START ---` is introduced in the Problem statement, then never referenced again in any assertion. | structural |
| 10 | The backend suite's third bolded lead (*"The Docker SDK client is stubbed at one seam"*) is an implementation detail of the second, not a third testing level. | structural |
| 11 | `Additional Resources` lists core and `testing/` paths without distinguishing them — undermining the very distinction the architecture treats as load-bearing. | structural |
| 12 | The Goals ↔ CUJ correspondence is left implicit; CUJ 5 has no matching Goal bullet. | structural |
| 13 | The `me.stop()` narrative quotes a log string that the current code no longer emits. | style N18 |
| 14 | `DESIGN.md` is listed as "not directly relevant" and then used to set a standard for a suite that does not exist. | style N22 |
| 15 | No explicit statement of who runs the suite, from which repository root, with what invocation. | style N27 |
| 16 | The document references "the brief" three times without ever identifying it. | style M11/N16 |
| 17 | *"five inputs"* for `_resolve_ports` — it has six. The error undermines the property-based argument it appears in. | style M13 |
| 18 | The document header carries no version or last-updated field while the body carries a dated correction from the same day. | style N28 |

---

## Cross-stage synthesis

Stages 5 and 7 independently found the same false claims, from opposite
directions:

| Claim | Stage 5 (with source) | Stage 7 (with source) |
|---|---|---|
| `_docker_client()` is the only Docker constructor | **False** — `swap_helper.py:63` builds its own | (design) the Docker surface is not stubbable at one point |
| `baseModelFromPath` is the fallback chain | **False** — pure path-token matcher | — |
| `DATABASE_URL` vs `db_path` precedence | **Confirmed** the URI path wins | (design) isolation not established |
| "never touches Docker" | — | **Asserted, not tested** |
| Risks & Limits section | — | **Does not exist as a heading** |

Stage 6 (no context) found the *self-containment* face of the same problems:
the nine scenarios unnamed, no import-resolution mechanism, placement rules
stated three ways.

**The combined picture.** Stage 5 proved the document contains false
statements about the code. Stage 7 proved the document lacks a required
section, duplicates scope in two places, and tracks its own decisions
badly. Stage 6 proved a naive reader cannot implement the plan from the
document alone. These are the same underlying defect seen three ways: **the
document is a record of decisions rather than a demonstration of them.**

---

## Recommendation

Do not proceed to implementation. The substantive analysis is good — the
seam-based approach is right, the alternatives are mostly real, and the
"reuse existing seams" argument is the best content in the document. What is
missing is the demonstration layer.

**Suggested order of work:**

1. **Settle placement** (all three reviewers). This unblocks CUJ 1, the CI
   question, the import-resolution mechanism and the revision contract.
2. **Add `## Risks & Mitigations`** and delete the duplicate scope list.
3. **Correct the four false claims** against source.
4. **State the nine scenarios with inputs and expected outputs**, and
   enumerate the four tiers. This is the suite's raison d'être and it is
   currently external to the document.
5. **Fix the decision-tracking** — mark questions open or resolved, mark
   revived alternatives as deferred.
6. **Decide the frontend runner** and delete the Placement Rules section, whose
   premise the Dockerfile disproves.
7. **State the pipeline once**, with the stage list and the invocation.
8. Then **apply the editorial pass** — terminology glossary, uncalibrated
   claims, the correction blockquote, the vague quantifiers.

Once placement is settled, this becomes a solid, small, well-targeted suite —
which is what the project needs, and what it currently lacks.

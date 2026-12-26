# How it was built

One developer and coding agents, mostly Claude Code. This page says who did
what, what keeps an agent's work honest here, and where the agent's
conclusions were wrong and how that was caught.

## Who does what

- **The owner decides and owns git.** An agent edits files and stops. It never
  commits, pushes, merges, tags or opens a pull request; it hands over the
  commands, as one block or a script, for the change that can ship now. The
  rules are in [`AGENTS.md`](../AGENTS.md), which Claude Code and Codex both
  read, and the writing git commands are refused by the agent's permission
  settings, not left to its good behaviour.
- **Production is the owner's too.** A migration comes with a script the owner
  runs. What an agent may do on the production database is read, and try SQL
  inside `BEGIN … ROLLBACK` on the owner's own account.
- **A new dependency, a deploy, anything written to an outside service** waits
  for an explicit yes.

## The process

1. **Say the plan before the first edit**, with what it costs, so it can be
   cancelled. The stricter the change is to undo, the more of the plan.
2. **Measure before fixing.** A defect seen once is a hypothesis. The answers'
   eval asks every question three times and counts a question correct only
   when all three answers are (pass^3).
3. **Write the target down before the run.** "Two more questions right in all
   three answers, no question that was right in all three becoming wrong in
   two." A target written after the numbers is a description of them.
4. **One change, one pull request,** with a test that fails on `main` without
   it. Done means `lint`, `typecheck`, the unit tests, the build, the Python
   tests for a change in `evals/`, and `gitleaks` over the changed files.
5. **CI decides the merge:** the unit tests and the Playwright run are
   required; the evals (every push to a branch), CodeQL and gitleaks (pull
   requests, pushes to `main`, every Monday) are not, but are read.

What the app and the eval must agree on (the message a model is sent, the
search floors, the chunking, the daily limits) is written once, in
`*.eval-contract.json` files, and tests on both sides hold the TypeScript and
the Python to them. An eval of a message the app never sends would measure
something that does not ship.

## Where the agent was wrong

Each of these was a confident conclusion, and each was caught by a
measurement, not by reading the reasoning.

**Numbers from the wrong branch (01.12.2026).** Asked for the size of the
project, the agent counted the working copy, which was on a feature branch
with uncommitted work. Three figures were off. Since then a number about the
project is read from `main` or from a CI log.

**Figures from the wrong build (07.12.2026).** The bundle sizes the README
gave for 4.21.0 were measured on the owner's machine, with its own `.env`,
which sets more of the app's variables than CI does: 0.4 kB more than CI
measured for the same code. It came out at the next release, when the table
was compared with CI's log; 4.22.0 corrected it, and the table now takes
CI's figures.

**"These four CVs are scans" (28.11.2026).** Indexing refused four PDFs in
production as scans with no text, and the agent repeated it. Each had a text
layer: the converter that reads a PDF's text on the free path gave nothing
back for a tagged PDF whose structure tree does not lead to the text. Such a
PDF is now read a second time with its tree hidden, and all four came back
with their text.

**"Mixing two versions is a defect every answer shows" (04.12.2026).** Drawn
from one assistant session, where an answer blended two CVs. Asking again
gave three figures, each with its own file, all correct. Measured over three
answers to each question, the common failure was a different one: silence
about the second version (7 of 18 answers), not mixing (3 of 18). The work
was replanned around that.

**A simplification that changed the meaning (05.12.2026).** Told to avoid
over-engineering, the agent replaced "the five nearest files for each file"
with "the twenty nearest pairs" in a SQL function. No test covered SQL. On
production, in an account with six CVs, the twenty were taken by the pairs
among five of them, and the CV the answer cited had none. Asking through the
assistant after the deploy showed it; the next migration put the per-file
limit back. SQL is now tried on the owner's data, rolled back, before the
pull request.

**A prompt change that met its target and broke citations (06.12.2026).**
Telling the model which files are versions of one document met the written
target: three more questions right in all three answers, none worse. But the
model began naming files instead of citing excerpts as [1], [2], which is how
the Ask page links an answer to its sources. The target had not named
citations. The next run had to keep them as well, written down before it
ran, and none of the four wordings was kept
([the runs](../evals/README.md#two-versions-of-one-cv)).

## What the cases have in common

A claim from one observation, or a check that did not cover the thing that
changed. Review of the agent's reasoning would have accepted all six. What
caught them was a number: a count on `main`, CI's own measurement, the PDF's
text read another way, three samples instead of one, a query on real data, a
second metric.

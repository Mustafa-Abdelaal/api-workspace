#!/usr/bin/env python3
"""Flag commits whose test-file diff removes more assertions than it adds, or adds skip/only/todo markers.
Usage: test_weakening.py <since-date>. Runs in the current git repo."""
import re, subprocess, sys
since = sys.argv[1] if len(sys.argv) > 1 else "2026-05-27"
TEST = re.compile(r"(^|/)(tests?/|e2e/)|\.(test|spec)\.[tj]sx?$|Test\.php$")
ASSERT = re.compile(r"\b(expect\(|assert[A-Z]\w*\(|\$this->assert|toHave|toBe|toEqual|toMatch)")
SKIP = re.compile(r"\b(it|test|describe)\.(skip|only|todo)\(|markTestSkipped|markTestIncomplete|->skip\(|#\[Skip|@skip")
log = subprocess.run(["git", "log", f"--since={since}", "--format=@@C %H %s", "-p", "--unified=0", "--no-color"],
                     capture_output=True, text=True, errors="replace").stdout
commits, cur, f = [], None, None
for line in log.splitlines():
    if line.startswith("@@C "):
        cur = {"id": line[4:14], "subj": line[45:], "add": 0, "rem": 0, "skip": 0}; commits.append(cur); continue
    if line.startswith("+++ b/"): f = line[6:]; continue
    if cur is None or f is None or not TEST.search(f): continue
    if line.startswith("+") and not line.startswith("+++"):
        cur["add"] += bool(ASSERT.search(line)); cur["skip"] += bool(SKIP.search(line))
    elif line.startswith("-") and not line.startswith("---"):
        cur["rem"] += bool(ASSERT.search(line))
flag = [c for c in commits if c["skip"] or (c["rem"] - c["add"] >= 3)]
print(f"commits={len(commits)} flagged={len(flag)} net-assertion-drop>=3={sum(1 for c in flag if c['rem']-c['add']>=3)} skip-markers={sum(1 for c in flag if c['skip'])}")
for c in flag[:25]: print(c["id"], f"+{c['add']} -{c['rem']} skip={c['skip']}", c["subj"][:70])

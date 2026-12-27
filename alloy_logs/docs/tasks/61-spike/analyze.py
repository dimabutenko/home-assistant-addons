import collections, json, re
msgs = json.load(open("trace.json", encoding="utf-8"))
# stage kinds by path, from the block
kinds, stack, depth = {}, [["", 0, 0]], 0
for raw in open("journal.alloy", encoding="utf-8"):
    code = re.sub(r'"(?:\\.|[^"\\])*"|`[^`]*`|//.*', "", raw)
    m = re.match(r"\s*stage\.(\w+)\b", code)
    if m:
        stack[-1][1] += 1
        path = stack[-1][0] + str(stack[-1][1])
        kinds[path] = m[1]
        stack.append([path + ".", 0, depth])
    for ch in code:
        if ch == "{": depth += 1
        elif ch == "}":
            depth -= 1
            if len(stack) > 1 and stack[-1][2] == depth: stack.pop()
top = max(int(p) for p in kinds if "." not in p)
steps = collections.defaultdict(list)
for m in msgs:
    s = re.match(r"\[STEP ([\d.]+)\] id=(\d+)(.*)$", m, re.S)
    if s: steps[int(s[2])].append((s[1], s[3]))
print("stages parsed", len(kinds), "top level", top, "| ids", len(steps))
done = {i for i, s in steps.items() if s[-1][0] == str(top)}
print("reach the end", len(done), "| [OUT]", sum(m.startswith("[OUT]") for m in msgs))
def final_line(s):
    line = None
    for _, rest in s:
        f = re.match(r' line=("(?:\\.|[^"\\])*")', rest)
        if f: line = f[1]
    return line
def unq(q):
    return q[1:-1].encode("latin-1", "backslashreplace").decode("unicode_escape", errors="replace")
out = collections.Counter(re.match(r"\[OUT\]: timestamp: .*?, entry: (.*), labels: \{", m, re.S)[1] for m in msgs if m.startswith("[OUT]"))
mine = collections.Counter(unq(final_line(steps[i])) for i in done)
ascii_only = lambda c: collections.Counter({k: v for k, v in c.items() if k.isascii() and "\\" not in k})
a, b = ascii_only(out), ascii_only(mine)
print("final lines equal to [OUT] (ascii, no backslash):", sum((a & b).values()), "of", sum(a.values()))
lost = collections.Counter((s[-1][0], ) for i, s in steps.items() if i not in done)
print("unfinished by last step -> kinds of the stages after it:")
for (path,), n in lost.most_common(12):
    parts = path.split("."); nxt = ".".join(parts[:-1] + [str(int(parts[-1]) + 1)])
    print(f"  {n:5}  last {path:8} {kinds.get(path, 'input'):12} next {nxt:8} {kinds.get(nxt, '(end of block)'):10} first inside next: {kinds.get(nxt + '.1', '-')}")
changed = collections.Counter(kinds.get(p, "input") for s in steps.values() for p, r in s if r)
total = collections.Counter(kinds.get(p, "input") for s in steps.values() for p, r in s)
print("steps that changed something:", sum(changed.values()), "of", sum(total.values()), {k: f"{changed[k]}/{total[k]}" for k in total})

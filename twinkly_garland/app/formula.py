"""The formula engine: a tiny, safe expression language that is compiled to a Python function. Every pattern layer of an
effect (app/layered.py) is such a formula.

A formula is a few lines like

    n = rise(x*5, y*3, t, 6)
    palette("fire", n * 2 - y)

evaluated for every LED and every frame. The code is parsed with `ast` and only a small
whitelist is accepted (numbers, arithmetic, comparisons, ?: conditionals, calls of the functions below,
assignments to plain names). No attributes, indexing, loops, imports or strings (except the palette name),
so the formula cannot reach anything outside this module.

Variables: x y (position, y: 0 = bottom .. 1 = top, x in the real proportions), u v (0..1 across the lit
area), r a (distance and angle, in turns, from the centre), i n (LED index and count), t (0..1 loop phase),
w h (width and height of the area), seed, the names the caller adds and names assigned earlier.
The palette name "theme" stands for the palette the caller passes in (the colours of the layer).
"""
import ast
import math
import re

import numpy as np

from . import palettes, vformula

TAU = 2 * math.pi
MAX_SRC, MAX_NODES, MAX_LINES = 4000, 900, 60
NAME_RE = re.compile(r"^[A-Za-z0-9 _-]{1,32}$")  # the name of an effect
BASE_VARS = ["x", "y", "u", "v", "r", "a", "i", "n", "t", "w", "h", "seed", "now", "pace"]
CONSTS = ["tau", "pi"]
DEFAULT_PALETTE = "rainbow"  # palette("theme", v) when the caller passes none


class FormulaError(ValueError):
    def __init__(self, message: str, line: int | None = None):
        super().__init__(message)
        self.msg, self.line = message, line

    def __str__(self) -> str:
        return f"line {self.line}: {self.msg}" if self.line else self.msg


# ---- functions available to formulas -----------------------------------------------------------------
# name -> (min args, max args, description). The implementations (numpy) are in vformula.IMPL; prev(x, y) is passed in per scene.
FUNCS = {
    'sin': (1, 1, 'sin(a): sine, a in radians (use tau*cycles*t)'),
    'cos': (1, 1, 'cos(a)'),
    'atan2': (2, 2, 'atan2(y, x): angle in radians'),
    'abs': (1, 1, 'abs(a)'),
    'sqrt': (1, 1, 'sqrt(a), 0 for negatives'),
    'exp': (1, 1, 'exp(a)'),
    'floor': (1, 1, 'floor(a)'),
    'fract': (1, 1, 'fract(a): fractional part, 0..1'),
    'sign': (1, 1, 'sign(a): -1, 0 or 1'),
    'min': (2, 2, 'min(a, b)'),
    'max': (2, 2, 'max(a, b)'),
    'clamp': (3, 3, 'clamp(a, lo, hi)'),
    'step': (2, 2, 'step(edge, a): 1 when a >= edge else 0'),
    'smoothstep': (3, 3, 'smoothstep(lo, hi, a): smooth 0..1 ramp'),
    'mix': (3, 3, 'mix(a, b, k): a*(1-k) + b*k, works with colours too'),
    'tri': (1, 1, 'tri(a): triangle wave 0..1, period 1'),
    'dist': (4, 4, 'dist(x1, y1, x2, y2)'),
    'noise': (2, 2, 'noise(x, y): smooth random 0..1'),
    'noise3': (3, 3, 'noise3(x, y, z): 3D noise 0..1'),
    'tnoise': (4, 4, 'tnoise(x, y, t, k): noise that evolves over the loop and repeats exactly (k = whole cycles, 1..16)'),
    'rise': (4, 4, 'rise(x, y, t, k): noise drifting upward |k| cells per loop (negative k: down), exactly looping'),
    'hash': (1, 2, 'hash(a, b): fixed random number 0..1 for the pair, e.g. hash(i, seed) per LED'),
    'palette': (2, 2, 'palette("name", v): colour at v (0..1) of a palette, clamped; palette("theme", v) takes the palette of the round'),
    'cpalette': (2, 2, 'cpalette("name", v): the same but v wraps around (for cycling colours); cpalette("theme", v) takes the palette of the round'),
    'hsv': (3, 3, 'hsv(h, s, v): colour from hue, saturation, value (0..1)'),
    'rgb': (3, 3, 'rgb(r, g, b): colour, 0..1 each'),
    'gray': (1, 1, 'gray(a): grey colour'),
    'rotx': (3, 3, 'rotx(x, y, turns): x of the point (x, y) rotated by an angle in turns (use with roty)'),
    'roty': (3, 3, 'roty(x, y, turns): y of the point (x, y) rotated by an angle in turns'),
    'mirror': (2, 2, 'mirror(a, n): fold the angle a (turns) into n mirrored segments, 0..0.5/n (kaleidoscope: px = r*cos(tau*mirror(a, 6)))'),
    'wrap': (2, 2, 'wrap(x, p): x repeated with period p (tiling)'),
    'sat': (1, 1, 'sat(a): clamp to 0..1'),
    'prev': (2, 2, 'prev(x, y): colour of the PREVIOUS frame at that position: feedback for trails, zooming tunnels, fading (the 10 s preview runs one warm-up loop first)'),
}
PALETTE_FUNCS = {"palette", "cpalette"}

# ---- compile -----------------------------------------------------------------------------------------

class _Ops(ast.NodeTransformer):
    """/, % and ** go through safe helpers (no division by zero, no huge numbers); the palette "theme" becomes the
    hidden argument _theme (the palette name of the scene's round)."""
    def visit_Call(self, node):
        self.generic_visit(node)
        if (isinstance(node.func, ast.Name) and node.func.id in PALETTE_FUNCS and node.args
                and isinstance(node.args[0], ast.Constant) and node.args[0].value == "theme"):
            node.args[0] = ast.copy_location(ast.Name(id="_theme", ctx=ast.Load()), node.args[0])
        return node

    def visit_BinOp(self, node):
        self.generic_visit(node)
        name = {ast.Div: "_div", ast.Mod: "_mod", ast.Pow: "_pow"}.get(type(node.op))
        if name:
            return ast.copy_location(ast.Call(func=ast.Name(id=name, ctx=ast.Load()), args=[node.left, node.right], keywords=[]), node)
        return node


def _err(msg, node=None):
    return FormulaError(msg, getattr(node, "lineno", None))


def _check(node, scope):
    t = type(node)
    if t is ast.Constant:
        if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
            raise _err("only numbers are allowed here (text is only used for palette names)", node)
    elif t is ast.Name:
        if node.id in FUNCS:
            raise _err(f"'{node.id}' is a function, call it with brackets: {node.id}(...)", node)
        if node.id not in scope:
            raise _err(f"unknown name '{node.id}'", node)
    elif t is ast.BinOp:
        if type(node.op) not in (ast.Add, ast.Sub, ast.Mult, ast.Div, ast.Mod, ast.Pow):
            raise _err("this operator is not supported", node)
        _check(node.left, scope), _check(node.right, scope)
    elif t is ast.UnaryOp:
        if type(node.op) not in (ast.USub, ast.UAdd):
            raise _err("only unary + and - are supported", node)
        _check(node.operand, scope)
    elif t is ast.Compare:
        if any(type(o) not in (ast.Lt, ast.LtE, ast.Gt, ast.GtE, ast.Eq, ast.NotEq) for o in node.ops):
            raise _err("this comparison is not supported", node)
        _check(node.left, scope)
        for c in node.comparators:
            _check(c, scope)
    elif t is ast.BoolOp:
        for v in node.values:
            _check(v, scope)
    elif t is ast.IfExp:
        _check(node.test, scope), _check(node.body, scope), _check(node.orelse, scope)
    elif t is ast.Call:
        if not isinstance(node.func, ast.Name) or node.func.id not in FUNCS:
            raise _err("unknown function", node)
        name = node.func.id
        lo, hi, _doc = FUNCS[name]
        if node.keywords or not (lo <= len(node.args) <= hi):
            raise _err(f"{name}() takes {lo if lo == hi else f'{lo}-{hi}'} argument(s)", node)
        args = node.args
        if name in PALETTE_FUNCS:
            first = args[0]
            if not (isinstance(first, ast.Constant) and isinstance(first.value, str)):
                raise _err(f'{name}() needs a palette name in quotes first: {name}("fire", v)', node)
            if first.value != "theme" and first.value not in {p["name"] for p in palettes.listing()}:
                raise _err(f"unknown palette '{first.value}'", node)
            args = args[1:]
        for a in args:
            _check(a, scope)
    else:
        raise _err(f"{t.__name__} is not allowed in a formula", node)


_compiled: dict = {}

def compile_formula(src: str, param_names: tuple = ()):
    """Validate and compile; returns the array function f(x, y, u, v, r, a, i, n, t, w, h, seed, now, pace, prev, _theme, *params)."""
    key = (src, param_names, palettes.VERSION)
    if key in _compiled:
        return _compiled[key]
    if len(src) > MAX_SRC or src.count("\n") >= MAX_LINES:
        raise FormulaError(f"the formula is too long (max {MAX_SRC} characters, {MAX_LINES} lines)")
    try:
        tree = ast.parse(src, mode="exec")
    except SyntaxError as exc:
        raise FormulaError(f"syntax error: {exc.msg}", exc.lineno) from None
    except (RecursionError, MemoryError, ValueError):
        raise FormulaError("the formula is too complicated") from None
    if sum(1 for _ in ast.walk(tree)) > MAX_NODES:
        raise FormulaError("the formula is too complicated (too many operations)")
    if not tree.body:
        raise FormulaError("the formula is empty: write a colour expression, e.g. palette(\"fire\", y)")
    scope = set(BASE_VARS) | set(CONSTS) | set(param_names)
    reserved = set(BASE_VARS) | set(CONSTS) | set(FUNCS) | set(param_names)
    for st in tree.body[:-1]:
        if not (isinstance(st, ast.Assign) and len(st.targets) == 1 and isinstance(st.targets[0], ast.Name)):
            raise _err("only 'name = expression' lines are allowed before the last line", st)
        name = st.targets[0].id
        if name in reserved or name.startswith("_"):
            raise _err(f"'{name}' is already used (built-in names: {', '.join(BASE_VARS)}), choose another name", st)
        _check(st.value, scope)
        scope.add(name)
    last = tree.body[-1]
    if not isinstance(last, ast.Expr):
        raise _err("the last line must be the colour expression (not an assignment)", last)
    _check(last.value, scope)

    tree = _Ops().visit(tree)
    args = BASE_VARS + ["prev", "_theme"] + list(param_names)  # prev(x, y) and the theme palette are passed in per scene (no shared state in the code)
    try:
        fn, line_map = vformula.build(tree, args)
    except TypeError as exc:  # the last line is a yes/no
        raise FormulaError(str(exc)) from None
    if len(_compiled) > 60:
        _compiled.pop(next(iter(_compiled)))
    fn.uses_prev = re.search(r"(?<![A-Za-z0-9_])prev\s*\(", src) is not None
    fn.line_map = line_map  # line of the generated function -> line the user wrote
    _compiled[key] = fn
    return fn


# ---- render ----------------------------------------------------------------------------------------------

def _line_of(exc, fn=None) -> int | None:
    tb, line = exc.__traceback__, None
    while tb:
        if tb.tb_frame.f_code.co_filename == "<formula>":
            line = tb.tb_lineno
        tb = tb.tb_next
    return getattr(fn, "line_map", {}).get(line, line) if line else None


class Prepared:
    """Per-LED constants of a layout, computed once."""
    def __init__(self, layout: list):
        xs, ys = [p["x"] for p in layout], [p["y"] for p in layout]
        x0, x1, y0, y1 = getattr(layout, "box", None) or (min(xs), max(xs), min(ys), max(ys))
        self.w, self.h = (x1 - x0) or 1.0, (y1 - y0) or 1.0
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        self.n = len(layout)
        x, y = np.array(xs, dtype=np.float64), np.array(ys, dtype=np.float64)
        self.arrays = (x, y, (x - x0) / self.w, (y - y0) / self.h, np.hypot(x - cx, y - cy),
                       np.arctan2(y - cy, x - cx) / TAU, np.arange(self.n, dtype=np.float64))  # x y u v r a i
        self.x0, self.y0 = x0, y0
        self._pts = list(zip(xs, ys))

    GRID = 32
    KNN = 4


def make_prev(prep: "Prepared", k: float):
    """prev(x, y) for one scene: reads the previous frame. Returns (function, state);
    set state["frame"] to the bytes of the frame just produced."""
    state = {"frame": None}
    return vformula.make_prev(prep, k, state), state


def apply_shade(buf: bytes, weights: list) -> bytes:
    """A picture (r, g, b of every LED) with every LED multiplied by its own factor."""
    a = np.frombuffer(buf, dtype=np.uint8).astype(np.float64).reshape(-1, 3)
    return (a * np.asarray(weights, dtype=np.float64)[:, None]).astype(np.uint8).tobytes()


def eval_frame(fn, prep: Prepared, t: float, now: float, seed: float, vals: list, k: float, prevfn=None,
               pace: float = 1.0, theme: str | None = None) -> bytes:
    """One frame: the formula for all LEDs at once. Raises FormulaError for mistakes in the formula
    (with the line the user wrote when the error comes from a line of the formula)."""
    n, w, h = prep.n, prep.w, prep.h
    try:
        with np.errstate(all="ignore"):
            res = fn(*prep.arrays, n, t, w, h, seed, now, pace, prevfn or vformula.prev_unbound, theme or DEFAULT_PALETTE, *vals)
            return vformula.frame_bytes(res, n, k)
    except FormulaError:
        raise
    except Exception as exc:  # a mistake in the formula (e.g. a colour used as a number)
        line = _line_of(exc, fn)
        msg = str(exc) if isinstance(exc, TypeError) and str(exc).startswith("the last line") else f"{type(exc).__name__}: {exc}"
        raise FormulaError(msg, line) from None


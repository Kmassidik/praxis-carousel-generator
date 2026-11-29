import Base

# Formal Verification of Praxis Carousel Generator Invariants (Bend 2)
# Verified mechanically by the Lean-proven BendTT kernel via:
#   bend formal/carousel_laws.bend --verdict

# ============================================================
# 1. HR-08: Exact Export Dimensions (1080x1350 & 1080x1080)
# ============================================================

type Aspect is Data:
  Portrait{}
  Square{}

def export_width(a: Aspect) -> U32:
  match a:
    case Portrait{}:
      1080
    case Square{}:
      1080

def export_height(a: Aspect) -> U32:
  match a:
    case Portrait{}:
      1350
    case Square{}:
      1080

# LAW HR-08a: Every valid v1 aspect exports at width 1080 px.
law hr08_width_exact:
  for a: Aspect
  {export_width(a) == 1080 : U32}

def hr08_width_exact(a):
  match a:
    case Portrait{}:
      {==}
    case Square{}:
      {==}

# LAW HR-08b: Portrait height is 1350 px and Square height is 1080 px.
law hr08_portrait_height:
  {export_height(Portrait{}) == 1350 : U32}

def hr08_portrait_height():
  {==}

law hr08_square_height:
  {export_height(Square{}) == 1080 : U32}

def hr08_square_height():
  {==}

# ============================================================
# 2. HR-02 & HR-03: Slide Isolation & Deck Length Preservation
# ============================================================

def slide_count(xs: List<U32>) -> Nat:
  match xs:
    case Nil{}:
      0n
    case Con{_, t}:
      1n+slide_count(t)

def replace_slide(xs: List<U32>, idx: Nat, v: U32) -> List<U32>:
  match xs idx:
    case Nil{} _:
      Nil{}
    case Con{_, t} 0n:
      Con{v, t}
    case Con{h, t} 1n+p:
      Con{h, replace_slide(t, p, v)}

# LAW HR-02/03a: Replacing any slide never alters total slide count.
law replace_preserves_count:
  for xs: List<U32>
  for idx: Nat
  for v: U32
  {slide_count(replace_slide(xs, idx, v)) == slide_count(xs) : Nat}

def replace_preserves_count(xs, idx, v):
  match xs idx:
    case Nil{} _:
      {==}
    case Con{_, t} 0n:
      {==}
    case Con{h, t} 1n+p:
      %replace_preserves_count(t, p, v) : {1n+slide_count(replace_slide(t, p, v)) == 1n+_ : Nat}
      {==}

# LAW HR-02/03b: Editing slide 0 leaves the entire tail of slides strictly identical.
def tail_slides(xs: List<U32>) -> List<U32>:
  match xs:
    case Nil{}:
      Nil{}
    case Con{_, t}:
      t

law edit_slide0_isolates_tail:
  for h: U32
  for t: List<U32>
  for v: U32
  {tail_slides(replace_slide(Con{h, t}, 0n, v)) == t : List<U32>}

def edit_slide0_isolates_tail(h, t, v):
  {==}

# ============================================================
# 3. Optimistic Concurrency: Revision Strictly Increases
# ============================================================

def next_revision(r: Nat) -> Nat:
  1n+r

law revision_increases:
  for r: Nat
  {next_revision(r) == 1n+r : Nat}

def revision_increases(r):
  {==}

def main() -> U32:
  export_width(Portrait{})

---
layout: gui-doc
title: "The Algebra of .me"
description: "One constant, a mounted .me, and its intersections: five axioms, and the relations that follow from them."
mepath:
  - text: Cleaker
    url: https://neurons-me.github.io/Cleaker/
  - text: Docs
    url: https://neurons-me.github.io/Cleaker/docs/
canonical: https://neurons-me.github.io/Cleaker/docs/en/The-Algebra-of-Me.html
image: https://neurons-me.github.io/Cleaker/docs/assets/algebra-of-me-og.png
image_width: 1200
image_height: 630
image_alt: "The Algebra of .me — The singularity is .me. Three .me as sets, me(a), me(b) and me(c), with their intersections."
crumb: the algebra of me
scripts:
  - /assets/algebra-live/algebra-live.js?v=1
related:
  - The-Model.html
  - Statuses.html
  - /.me/docs/Audiences.html
  - /.me/docs/Syntax.html
---
# The Algebra of .me

> **The singularity is .me.**

Everything starts from a `.me` and grows out of it: a name that is always the same, a tree mounted on it, and the audiences that decide who opens each part of that tree. Five axioms, then the relations that follow from them.

Each axiom is one formal line, one sentence, one `me://` example.

---

## Axioms

### Ax1 — One constant

```
seed(N) = N        id(N) = keccak256("this.me/identity:v1::" + N)
```

A namespace is a public name. Its seed is the name itself, so anyone can compute its identity hash: it protects nothing, and it never rotates. It is the axis. Everything around it (owners, keys, the server's key, who opens what) is mechanism, and mechanism can rotate.

`me://cleaker.me` is the same axis for every viewer, before anyone signs in.

<div data-live="AxIdentity"></div>

### Ax2 — Mounting

```
cleaker(me, N)  ⟹  me ↪ N        <handle>.<root>  ≡  <root>/@<handle>
```

`cleaker(me)` mounts a `.me` on the axis, and the tree grows from that `.me`: `keys`, `wallet`, `contacts`, and whatever it declares. A handle under a root is the same place written two ways.

`me://jabellae.cleaker.me:read/contacts.friends` is the same path as `cleaker.me/@jabellae/contacts/friends`.

<!-- diagram:ax2 -->
<div class="doc-svg" data-max="600px" markdown="0"><svg viewBox="0 30 600 220" role="img" aria-label="cleaker mounts the .me in its namespace (a dashed ring, jabellae.cleaker.me); the tree grows from the .me: keys (namespace), wallet (balance), contacts (friends, groups)" xmlns="http://www.w3.org/2000/svg"><path d="M142 130 C 206.0 130 206.0 58 270 58" fill="none" stroke="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" stroke-width="3.5" opacity=".6"/><path d="M142 130 C 206.0 130 206.0 130 270 130" fill="none" stroke="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" stroke-width="3.5" opacity=".6"/><path d="M142 130 C 206.0 130 206.0 202 270 202" fill="none" stroke="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" stroke-width="3.5" opacity=".6"/><path d="M333.6 58 C 348.6 58 348.6 58 363.6 58" fill="none" stroke="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" stroke-width="2.5" opacity=".4"/><circle cx="367.6" cy="58" r="5" fill="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" opacity=".6"/><text x="379.6" y="63" text-anchor="start" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="400" fill="currentColor" opacity=".7">namespace</text><circle cx="270" cy="58" r="8" fill="var(--mui-palette-background-paper, #111a1f)" stroke="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" stroke-width="3.5"/><text x="286" y="63" text-anchor="start" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="14" font-weight="700" fill="currentColor" opacity=".9">keys</text><path d="M350.4 130 C 365.4 130 365.4 130 380.4 130" fill="none" stroke="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" stroke-width="2.5" opacity=".4"/><circle cx="384.4" cy="130" r="5" fill="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" opacity=".6"/><text x="396.4" y="135" text-anchor="start" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="400" fill="currentColor" opacity=".7">balance</text><circle cx="270" cy="130" r="8" fill="var(--mui-palette-background-paper, #111a1f)" stroke="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" stroke-width="3.5"/><text x="286" y="135" text-anchor="start" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="14" font-weight="700" fill="currentColor" opacity=".9">wallet</text><path d="M367.2 202 C 382.2 202 382.2 186 397.2 186" fill="none" stroke="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" stroke-width="2.5" opacity=".4"/><circle cx="401.2" cy="186" r="5" fill="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" opacity=".6"/><text x="413.2" y="191" text-anchor="start" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="400" fill="currentColor" opacity=".7">friends</text><path d="M367.2 202 C 382.2 202 382.2 218 397.2 218" fill="none" stroke="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" stroke-width="2.5" opacity=".4"/><circle cx="401.2" cy="218" r="5" fill="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" opacity=".6"/><text x="413.2" y="223" text-anchor="start" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="400" fill="currentColor" opacity=".7">groups</text><circle cx="270" cy="202" r="8" fill="var(--mui-palette-background-paper, #111a1f)" stroke="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" stroke-width="3.5"/><text x="286" y="207" text-anchor="start" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="14" font-weight="700" fill="currentColor" opacity=".9">contacts</text><circle cx="96" cy="130" r="48" fill="var(--mui-palette-background-paper, #111a1f)" stroke="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" stroke-width="2.5" stroke-dasharray="6 6" opacity=".8"/><circle cx="96" cy="130" r="32" fill="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))"/><text x="96" y="136" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="17" font-weight="700" fill="var(--mui-palette-background-paper, #111a1f)">.me</text><text x="96" y="68" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="14" font-weight="700" fill="currentColor" opacity=".8">cleaker</text><text x="96" y="204" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="400" fill="currentColor" opacity=".7">jabellae.cleaker.me</text></svg><figcaption>cleaker mounts the <code>.me</code> in its namespace (the dashed ring) and the tree grows from it. <code>jabellae.cleaker.me/contacts.friends</code> and <code>cleaker.me/@jabellae/contacts/friends</code> are the same path.</figcaption></div>
<!-- /diagram:ax2 -->

### Ax3 — Intersections are audiences

```
me(a) ∪ me(b)   any one of them opens         W_i = wrap(pub_i, K)
me(a) ∩ me(b)   only both together open        K = s_a ⊕ s_b
A \ x           everyone in A except x         resolved when sealing
{self}          a secret scope _()             the owner opens, a guest gets nothing
```

<!-- diagram:ax3 -->
<div class="doc-svg" data-max="700px" markdown="0"><svg viewBox="-8 40 700 150" role="img" aria-label="Four audiences, shaded where the value opens: me(a) union me(b), any one opens; me(a) intersection me(b), only both together; A minus x, all but x, resolved at sealing; {self}, a secret scope, only the owner" xmlns="http://www.w3.org/2000/svg"><defs><clipPath id="ck-ax3-a2"><circle cx="238" cy="88" r="34"/></clipPath></defs><circle cx="38" cy="88" r="34" fill="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" fill-opacity=".42"/><circle cx="82" cy="88" r="34" fill="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" fill-opacity=".42"/><circle cx="38" cy="88" r="34" fill="none" stroke="currentColor" stroke-width="2" opacity=".7"/><circle cx="82" cy="88" r="34" fill="none" stroke="currentColor" stroke-width="2" opacity=".7"/><text x="26" y="93" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="700" fill="currentColor" opacity=".9">a</text><text x="94" y="93" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="700" fill="currentColor" opacity=".9">b</text><text x="60" y="150" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="700" fill="currentColor" opacity=".9">me(a) ∪ me(b)</text><text x="60" y="170" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12" font-weight="400" fill="currentColor" opacity=".65">any one opens</text><circle cx="282" cy="88" r="34" fill="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" fill-opacity=".42" clip-path="url(#ck-ax3-a2)"/><circle cx="238" cy="88" r="34" fill="none" stroke="currentColor" stroke-width="2" opacity=".7"/><circle cx="282" cy="88" r="34" fill="none" stroke="currentColor" stroke-width="2" opacity=".7"/><text x="226" y="93" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="700" fill="currentColor" opacity=".9">a</text><text x="294" y="93" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="700" fill="currentColor" opacity=".9">b</text><text x="260" y="150" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="700" fill="currentColor" opacity=".9">me(a) ∩ me(b)</text><text x="260" y="170" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12" font-weight="400" fill="currentColor" opacity=".65">only both together</text><circle cx="430" cy="74" r="28" fill="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" fill-opacity=".42"/><circle cx="474" cy="74" r="28" fill="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" fill-opacity=".42"/><circle cx="430" cy="74" r="28" fill="none" stroke="currentColor" stroke-width="2" opacity=".7"/><circle cx="474" cy="74" r="28" fill="none" stroke="currentColor" stroke-width="2" opacity=".7"/><circle cx="452" cy="112" r="28" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="5 5" opacity=".45"/><text x="420" y="74" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="700" fill="currentColor" opacity=".9">a</text><text x="484" y="74" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="700" fill="currentColor" opacity=".9">b</text><text x="452" y="126" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="700" fill="currentColor" opacity=".45">x</text><text x="452" y="160" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="700" fill="currentColor" opacity=".9">A \ x</text><text x="452" y="178" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12" font-weight="400" fill="currentColor" opacity=".65">all but x, at sealing</text><circle cx="620" cy="88" r="34" fill="color-mix(in srgb, var(--mui-palette-primary-main, #90caf9) 72%, var(--mui-palette-text-primary, #e8eded))" fill-opacity=".42"/><circle cx="620" cy="88" r="34" fill="none" stroke="currentColor" stroke-width="2" opacity=".7"/><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" opacity=".85"><rect x="609" y="86" width="22" height="17" rx="3"/><path d="M613 86 V80 a7 7 0 0 1 14 0 V86"/></g><text x="620" y="150" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="700" fill="currentColor" opacity=".9">{self} = _()</text><text x="620" y="170" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12" font-weight="400" fill="currentColor" opacity=".65">only the owner</text></svg><figcaption>Shaded: who opens the value. <code>∪</code> wraps the key once per member; <code>∩</code> splits it into shares that are all needed; <code>\</code> leaves a member out when sealing; <code>{self}</code> is a secret scope, <code>_()</code>.</figcaption></div>
<!-- /diagram:ax3 -->

The algebra of `.me` is not over addresses: it is over who can open a value. Every secret scope is an audience, and the smallest audience is `{self}`. There is no NOT and no threshold; a key once read cannot be un-read, so removal works forward, by resealing.

**`A \ x` is resolved when sealing.** The audience is computed once, at the moment a value is sealed: the sealed value carries a wrap (or a share) for every member of `A` except `x`, and none for `x`. It is not a rule checked later. Changing `A` afterwards does not touch values already sealed; and if `x` could open an earlier seal, excluding `x` means sealing the value again under a new key, which `x` never receives.

**The notation.** In `.me` syntax the dot builds the path and `()` writes on it (`me.whatever(what)`); an operator is a bracketed key called on a path. `me.wallet["_"]("vault-key")` is the `_` operator called on the path `wallet` with `"vault-key"`: it declares a secret scope there. Written `_()` in the axioms, as a short form. More in [.me Syntax](https://neurons-me.github.io/.me/docs/Syntax.html) and [.me Operators](https://neurons-me.github.io/.me/docs/Operators.html).

Which of these each implementation runs today is listed in [.me Audiences](https://neurons-me.github.io/.me/docs/Audiences.html#status-by-implementation).

`me.wallet["_"]("vault-key")` seals `wallet`: `me://jabellae.cleaker.me:read/wallet.note` opens for jabellae and returns nothing to a guest.

### Ax4 — Namespace ≠ location

```
position = N @ surface        port, path in the URL, query  ∉  N
```

The port, the URL and `?ref=` say where you are (the transport, the surface), not which namespace you are in. `cleaker.me` reached through port 8161 is still `cleaker.me`, not a smaller namespace.

`cleaker.me @ neurons-me.github.io` is the namespace `cleaker.me` seen from the page `neurons-me.github.io`; the page grants nothing inside it.

<div data-live="AxLocation"></div>

### Ax5 — Authority never comes from the seed

```
write(N, p) accepted  ⟺  proof(p) verifies against the key anchored in claim(N)        id(N) ⊬ authority
```

What governs a namespace is a key anchored in its claim. The identity hash is a label anyone can compute (Ax1), so it is never authority: knowing the name opens nothing.

`me://jabellae.cleaker.me:write/profile.name` is accepted only with a proof signed by the key registered in jabellae's claim.

<div data-live="AxAuthority"></div>

---

## Theorems: relations

The relations between namespaces follow from the axioms. Their targets are always a namespace and a path, never a location (Ax4).

### T1 — Relation as function

```
R : N_viewer → N_target
```

A relation maps whoever is looking to what they reach.

`me://jabellae.cleaker.me:read/board` maps any viewer to jabellae's board.

### T2 — Refinement

```
B adds a handle or a path to A   ⟹   B ⊑ A
```

A handle under a root (Ax2) or a path under a namespace is more specific, and lies inside it. A port, a URL or a query adds nothing to the namespace (Ax4), so they never refine it.

Refinement is **structural**: `B ⊑ A` says where `B` sits in the tree, not who may open it. Who opens a value is an audience (Ax3), and going down never widens it: a path inside a secret scope stays sealed with it (a guest reading `wallet.note` under a sealed `wallet` gets nothing), and it can be sealed further on its own.

`jabellae.cleaker.me/board ⊑ jabellae.cleaker.me ⊑ cleaker.me`; `cleaker.me:8161` is not ⊑ `cleaker.me`, it is `cleaker.me` through another door.

### T3 — Composition

```
(R_B ∘ R_A)(v) = R_B(R_A(v))
```

Relations chain: where the first one leads is where the second one starts.

`/?` (the viewer's own namespace) followed by `board` reaches `me://jabellae.cleaker.me:read/board` when jabellae is the viewer.

### T4 — The self: `/?`

```
I(v) = v        defined only for a viewer that proves (Ax5)
```

`/?` binds the namespace to whoever is looking. Binding needs a who that can prove; an anonymous viewer has no self to map to.

`cleaker.me/?` is jabellae's own place when jabellae is signed in, and nothing for a guest.

### T5 — Existence: `/`

```
E(v) = N        for every viewer v, including none
```

`/` is the namespace without anyone looking: it exists before identity (Ax1), and every viewer reaches the same thing.

`me://cleaker.me:read/` resolves the same for every viewer, signed in or not.

---

## Where each part is implemented

- **The algebra** (syntax, secret scopes, audiences): [.me Audiences](https://neurons-me.github.io/.me/docs/Audiences.html), [Algebra of Contexts](https://neurons-me.github.io/.me/docs/Algebra-of-Contexts.html), [Seed](https://neurons-me.github.io/.me/docs/Seed.html).
- **Mounting and namespaces** (`cleaker(me)`, `me://`, statuses): [The Model](./The-Model.html), [Statuses](./Statuses.html).
- **The mesh** (resolving a namespace across surfaces): [monad](https://neurons-me.github.io/monad/).

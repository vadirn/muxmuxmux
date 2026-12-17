# @muxmuxmux/core

## 0.4.0

### Minor Changes

- d90789c: Each `subscribe` call now makes its own subscription, as Svelte's `writable` and `@muxmuxmux/machine` already do. A listener subscribed twice now hears each change twice; before, the second call joined the first subscription. Each unsubscribe function ends only its own subscription. Before, it removed the listener by function, so an old unsubscribe could end a newer subscription. If a listener's first call throws, `subscribe` ends only the subscription it added. The unsubscribe function now returns `undefined`, as its `() => void` type says; before, it returned a boolean.

## 0.3.0

### Minor Changes

- 31ee512: Subscribers now hear every state in order when a subscriber changes the state. Before, a later subscriber could end on an old state while `get()` returned the new one. A `set` or move made inside a subscriber now waits until every subscriber has heard the current state. A subscriber that throws no longer stops the others: the first error reaches the call that started the round, and the rest are rethrown in microtasks. A subscriber that unsubscribes during a round drops the states queued for it. If it subscribes again, it starts from the current state. Subscribers that keep changing the state stop at 1,000 nested levels with an error, instead of overflowing the stack. A subscriber that changes the state during its first call now hears the new state. A machine subscriber whose first call throws now unsubscribes again, so the machine stops instead of running with no subscriber.

## 0.2.1

### Patch Changes

- 59eed69: The skill's frontmatter now holds only `name` and `description`, so Agent Skills validators accept it. The README lists each way to load the skill, including the new Claude Code plugin.
- e79c77c: The skill now gives the quick test for choosing between core and `@muxmuxmux/machine`, and points to the machine's skill for the full guide. Its upload example no longer has a cancel that a late result could undo.

## 0.2.0

### Minor Changes

- 5be09e4: Method return types are now the union across states, plus `undefined` when a state lacks the method. Arguments must suit every state that defines the method. Exporting a controller no longer fails declaration emit with TS4023.
- 5be09e4: Methods named `get`, `set` or `subscribe` now fail to compile with "reserved by the store; rename this method". Before, TypeScript accepted them and the runtime silently ignored them.

### Patch Changes

- 5be09e4: The package now ships a full README and an agent skill at `skills/muxmuxmux/SKILL.md`, so coding agents can learn the API from `node_modules`.

## 0.1.1

### Patch Changes

- Explicitly set package type to module

# @muxmuxmux/machine

## 0.2.0

### Minor Changes

- 31ee512: Subscribers now hear every state in order when a subscriber changes the state. Before, a later subscriber could end on an old state while `get()` returned the new one. A `set` or move made inside a subscriber now waits until every subscriber has heard the current state. A subscriber that throws no longer stops the others: the first error reaches the call that started the round, and the rest are rethrown in microtasks. A subscriber that unsubscribes during a round drops the states queued for it. If it subscribes again, it starts from the current state. Subscribers that keep changing the state stop at 1,000 nested levels with an error, instead of overflowing the stack. A subscriber that changes the state during its first call now hears the new state. A machine subscriber whose first call throws now unsubscribes again, so the machine stops instead of running with no subscriber.

## 0.1.1

### Patch Changes

- 0a91a99: The package now ships an agent skill at `skills/muxmuxmux-machine/SKILL.md`, so coding agents can learn the API from `node_modules`. The skill holds the full guide to choosing between `@muxmuxmux/core` and the machine.
- 59eed69: The package now carries the `tanstack-intent` keyword, so the TanStack Intent registry lists its skill. The README lists each way to load the skill, including the new Claude Code plugin.

## 0.1.0

### Minor Changes

- eaef3d6: Add `@muxmuxmux/machine`, state machines whose states own their work. Every method gets the current visit first, and `visit.to` moves only while that visit is current, so late results move nothing. `enter(visit)` runs on each entry, and `visit.signal` aborts when the state ends. `once`, `when` and `hold` cover waiting and composition, an optional graph limits moves, and `useMachine` from `@muxmuxmux/machine/react` binds a machine to a component.

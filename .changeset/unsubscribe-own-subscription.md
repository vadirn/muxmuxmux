---
"@muxmuxmux/core": minor
---

Each `subscribe` call now makes its own subscription, as Svelte's `writable` and `@muxmuxmux/machine` already do. A listener subscribed twice now hears each change twice; before, the second call joined the first subscription. Each unsubscribe function ends only its own subscription. Before, it removed the listener by function, so an old unsubscribe could end a newer subscription. If a listener's first call throws, `subscribe` ends only the subscription that call made. The unsubscribe function now returns `undefined`, as its `() => void` type says; before, it returned a boolean.

---
"@muxmuxmux/core": patch
"@muxmuxmux/machine": patch
---

Subscribers now hear every state in order when a subscriber changes the state. Before, a later subscriber could end on an old state while `get()` returned the new one. A `set` or move made inside a subscriber now waits until every subscriber has heard the current state. A subscriber that throws no longer stops the others: the first error reaches the call that started the round, and the rest are rethrown in microtasks. A subscriber that unsubscribes during a round drops the states queued for it. If it subscribes again, it starts from the current state. Subscribers that keep changing the state stop at 1,000 nested levels with an error, instead of overflowing the stack. A subscriber that changes the state during its first call now hears the new state. A machine subscriber whose first call throws now unsubscribes again, so the machine stops instead of running with no subscriber.

---
"@muxmuxmux/core": patch
---

The unsubscribe function that `subscribe` returns now removes only its own subscription. Before, it removed the listener by function. So after a listener unsubscribed and subscribed again, the old unsubscribe function removed the new subscription. A listener subscribed while already subscribed still shares that subscription, and either unsubscribe function removes it.

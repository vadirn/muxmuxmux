import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { controller, inspectMethods } from "./index";

describe("controller", () => {
	it("should manage controller lifecycle: state, subscriptions, and updates", () => {
		const ctrl = controller("idle", {
			idle: {},
			running: {},
		});

		// Initial state
		expect(ctrl.get()).toBe("idle");

		// Immediate subscriber notification
		const subscriber = vi.fn();
		ctrl.subscribe(subscriber);
		expect(subscriber).toHaveBeenCalledWith("idle");
		subscriber.mockClear();

		// State update triggers notification
		ctrl.set("running");
		expect(ctrl.get()).toBe("running");
		expect(subscriber).toHaveBeenCalledWith("running");

		// Unsubscribe stops notifications
		const unsubscribe = ctrl.subscribe(subscriber);
		subscriber.mockClear(); // Clear the immediate call
		unsubscribe();
		ctrl.set("idle");
		expect(subscriber).not.toHaveBeenCalled();
	});

	it("should not notify subscribers if state value does not change", () => {
		const ctrl = controller("idle", {
			idle: {},
			running: {},
		});

		const subscriber = vi.fn();
		ctrl.subscribe(subscriber);
		subscriber.mockClear();

		ctrl.set("idle");
		expect(subscriber).not.toHaveBeenCalled();
	});

	it("should dispatch methods based on state and handle transitions", () => {
		const idleStart = vi.fn();
		const runningStop = vi.fn();

		const ctrl = controller("idle", {
			idle: { start: idleStart },
			running: { stop: runningStop },
		});

		// Dispatch in idle state
		ctrl.start();
		expect(idleStart).toHaveBeenCalled();

		// Unavailable method returns undefined
		const result = ctrl.stop();
		expect(result).toBeUndefined();
		expect(runningStop).not.toHaveBeenCalled();

		// Transition and dispatch in new state
		ctrl.set("running");
		ctrl.stop();
		expect(runningStop).toHaveBeenCalled();
	});

	it("should allow accessing methods via inspectMethods", () => {
		const idleStart = vi.fn();
		const runningStop = vi.fn();

		const ctrl = controller("idle", {
			idle: { start: idleStart },
			running: { stop: runningStop },
		});

		const ctrlMethods = inspectMethods(ctrl);
		expect(ctrlMethods).toBeDefined();
		expect(ctrlMethods.idle).toBeDefined();
		expect(ctrlMethods.idle.start).toBe(idleStart);
		expect(ctrlMethods.running.stop).toBe(runningStop);
	});

	it("should handle multiple state transitions with arguments", () => {
		const handleAction = vi.fn();
		const nextFn = vi.fn(() => {
			const current = ctrl.get();
			if (current === "red") ctrl.set("yellow");
			else if (current === "yellow") ctrl.set("green");
			else ctrl.set("red");
		});

		const ctrl = controller("red", {
			red: { next: nextFn, action: handleAction },
			yellow: { next: nextFn },
			green: { next: nextFn },
		});

		expect(ctrl.get()).toBe("red");

		ctrl.next();
		expect(ctrl.get()).toBe("yellow");

		ctrl.next();
		expect(ctrl.get()).toBe("green");

		ctrl.next();
		expect(ctrl.get()).toBe("red");

		// Arguments passed correctly
		ctrl.action("arg1", "arg2", { key: "value" });
		expect(handleAction).toHaveBeenCalledWith("arg1", "arg2", { key: "value" });
	});
});

describe("notification order", () => {
	/** A controller whose subscriber walks s1 → s2 → … one level deeper per step */
	function chain(levels: number) {
		const states = Object.fromEntries(
			Array.from({ length: levels + 2 }, (_, i) => [`s${i}`, {}]),
		);
		const ctrl = controller("s0", states);
		ctrl.subscribe((state) => {
			const step = Number(String(state).slice(1));
			if (step >= 1 && step <= levels) ctrl.set(`s${step + 1}`);
		});
		return ctrl;
	}

	it("should notify every subscriber of every state in order when a subscriber sets state", () => {
		const ctrl = controller("idle", { idle: {}, a: {}, b: {} });
		const first: string[] = [];
		const later: string[] = [];
		ctrl.subscribe((state) => {
			first.push(state);
			if (state === "a") ctrl.set("b");
		});
		ctrl.subscribe((state) => later.push(state));

		ctrl.set("a");
		expect(first).toEqual(["idle", "a", "b"]);
		expect(later).toEqual(["idle", "a", "b"]);
		expect(ctrl.get()).toBe("b");
	});

	it("should let a listener that sets state during its first call hear the new state", () => {
		const ctrl = controller("a", { a: {}, b: {} });
		const heard: string[] = [];
		ctrl.subscribe((state) => {
			heard.push(state);
			if (state === "a") ctrl.set("b");
		});

		expect(heard).toEqual(["a", "b"]);
		expect(ctrl.get()).toBe("b");
	});

	it("should leave nothing subscribed when the first call throws", () => {
		const ctrl = controller("a", { a: {}, b: {} });
		const listener = vi.fn(() => {
			throw new Error("boom");
		});

		expect(() => ctrl.subscribe(listener)).toThrow("boom");
		ctrl.set("b");
		expect(listener).toHaveBeenCalledTimes(1);
	});

	it("should keep the earlier subscription when a second subscribe of the same function throws", () => {
		const ctrl = controller("idle", { idle: {}, a: {} });
		const heard: string[] = [];
		let fail = false;
		const listener = (state: string) => {
			heard.push(state);
			if (fail) throw new Error("boom");
		};
		ctrl.subscribe(listener);
		fail = true;
		expect(() => ctrl.subscribe(listener)).toThrow("boom");
		fail = false;

		ctrl.set("a");
		expect(heard).toEqual(["idle", "idle", "a"]);
	});

	it("should keep notifying when a subscriber throws, then rethrow its error", () => {
		const ctrl = controller("idle", { idle: {}, done: {} });
		const later: string[] = [];
		ctrl.subscribe((state) => {
			if (state === "done") throw new Error("boom");
		});
		ctrl.subscribe((state) => later.push(state));

		expect(() => ctrl.set("done")).toThrow("boom");
		expect(later).toEqual(["idle", "done"]);
	});

	it("should throw the first subscriber error and report the rest in microtasks", () => {
		const ctrl = controller("idle", { idle: {}, done: {} });
		ctrl.subscribe((state) => {
			if (state === "done") throw new Error("first");
		});
		ctrl.subscribe((state) => {
			if (state === "done") throw new Error("second");
		});
		const reported: unknown[] = [];
		const spy = vi
			.spyOn(globalThis, "queueMicrotask")
			.mockImplementation((callback) => {
				try {
					callback();
				} catch (error) {
					reported.push(error);
				}
			});
		try {
			expect(() => ctrl.set("done")).toThrow("first");
		} finally {
			spy.mockRestore();
		}
		expect(reported.map(String)).toEqual(["Error: second"]);
	});

	it("should skip a subscriber that unsubscribed before its turn", () => {
		const ctrl = controller("idle", { idle: {}, a: {} });
		const later: string[] = [];
		let unsubscribe = () => {};
		ctrl.subscribe((state) => {
			if (state === "a") unsubscribe();
		});
		unsubscribe = ctrl.subscribe((state) => later.push(state));

		ctrl.set("a");
		expect(later).toEqual(["idle"]);
	});

	it("should notify a function subscribed twice once per value", () => {
		const ctrl = controller("idle", { idle: {}, a: {} });
		const listener = vi.fn();
		ctrl.subscribe(listener);
		ctrl.subscribe(listener);

		ctrl.set("a");
		expect(listener.mock.calls).toEqual([["idle"], ["idle"], ["a"]]);
	});

	it("should let either unsubscribe remove a function subscribed twice", () => {
		for (const which of ["first", "second"]) {
			const ctrl = controller("idle", { idle: {}, a: {} });
			const listener = vi.fn();
			const first = ctrl.subscribe(listener);
			const second = ctrl.subscribe(listener);
			(which === "first" ? first : second)();

			ctrl.set("a");
			expect(listener.mock.calls, which).toEqual([["idle"], ["idle"]]);
		}
	});

	it("should ignore an old unsubscribe after the listener subscribes again", () => {
		const ctrl = controller("idle", { idle: {}, a: {} });
		const listener = vi.fn();
		const unsubscribe = ctrl.subscribe(listener);
		unsubscribe();
		ctrl.subscribe(listener);
		unsubscribe();

		ctrl.set("a");
		expect(listener.mock.calls).toEqual([["idle"], ["idle"], ["a"]]);
	});

	it("should keep the later subscription when the first call ends its own and subscribes again", () => {
		for (const throws of [false, true]) {
			const ctrl = controller("idle", { idle: {}, a: {} });
			const heard: string[] = [];
			let calls = 0;
			const listener = (state: string) => {
				heard.push(state);
				if (++calls > 1) return;
				// The nested subscribe shares this subscription, so its unsubscribe ends it
				ctrl.subscribe(listener)();
				ctrl.subscribe(listener);
				if (throws) throw new Error("boom");
			};
			const subscribe = () => ctrl.subscribe(listener);
			if (throws) expect(subscribe).toThrow("boom");
			else subscribe()();

			ctrl.set("a");
			expect(heard, `throws: ${throws}`).toEqual(["idle", "idle", "idle", "a"]);
		}
	});

	it("should skip deliveries queued before a listener left, even when it subscribes again", () => {
		const ctrl = controller("idle", { idle: {}, a: {}, b: {} });
		const heard: string[] = [];
		const listener = (state: string) => heard.push(state);
		let unsubscribe = () => {};
		ctrl.subscribe((state) => {
			if (state !== "a") return;
			unsubscribe();
			ctrl.set("b");
			unsubscribe = ctrl.subscribe(listener);
		});
		unsubscribe = ctrl.subscribe(listener);

		ctrl.set("a");
		expect(heard).toEqual(["idle", "b"]);
		expect(ctrl.get()).toBe("b");
	});

	it("should throw when subscribers set state in a loop, and leave every subscriber on the current state", () => {
		const ctrl = controller("idle", { idle: {}, ping: {}, pong: {} });
		let first = "";
		let last = "";
		ctrl.subscribe((state) => {
			first = state;
		});
		ctrl.subscribe((state) => {
			if (state === "ping") ctrl.set("pong");
			if (state === "pong") ctrl.set("ping");
		});
		ctrl.subscribe((state) => {
			last = state;
		});

		expect(() => ctrl.set("ping")).toThrow(/update depth/);
		expect(first).toBe(ctrl.get());
		expect(last).toBe(ctrl.get());

		// The store keeps working once the loop is cut
		ctrl.set("idle");
		expect(last).toBe("idle");
	});

	it("should throw to the caller even when the looping subscriber catches the error", () => {
		const ctrl = controller("idle", { idle: {}, ping: {}, pong: {} });
		ctrl.subscribe((state) => {
			try {
				if (state === "ping") ctrl.set("pong");
				if (state === "pong") ctrl.set("ping");
			} catch {}
		});

		expect(() => ctrl.set("ping")).toThrow(/update depth/);
	});

	it("should allow a chain of subscriber sets 1,000 levels deep, and refuse the next level", () => {
		const deepest = chain(1000);
		deepest.set("s1");
		expect(deepest.get()).toBe("s1001");

		const tooDeep = chain(1001);
		expect(() => tooDeep.set("s1")).toThrow(/update depth/);
		expect(tooDeep.get()).toBe("s1001");
	});

	it("should count depth, not sets: one subscriber call may set any number of times", () => {
		const ctrl = controller("idle", { idle: {}, start: {}, x: {}, y: {} });
		const later: string[] = [];
		ctrl.subscribe((state) => {
			if (state !== "start") return;
			for (let i = 0; i < 1500; i++) ctrl.set(i % 2 ? "x" : "y");
		});
		ctrl.subscribe((state) => later.push(state));

		ctrl.set("start");
		expect(later).toHaveLength(1502);
		expect(later.at(-1)).toBe(ctrl.get());
	});
});

describe("Type inference", () => {
	it("should properly type controller state values", () => {
		const ctrl = controller("idle", {
			idle: { start: () => {} },
			running: { stop: () => {} },
		});

		expectTypeOf(ctrl.get()).toEqualTypeOf<"idle" | "running">();

		// Valid operations should compile
		ctrl.set("running");
		ctrl.start();
		ctrl.stop();

		// Invalid operations should not compile (type-level only)
		// @ts-expect-error - invalid state should not be assignable
		ctrl.set("invalid");

		// @ts-expect-error - method doesn't exist in any state
		expect(() => ctrl.nonExistent()).toThrow();
	});

	it("should type a method result as the union across states", () => {
		const ctrl = controller("idle", {
			idle: {
				start: () => 1,
				fetch: (id: number) => Promise.resolve(String(id)),
			},
			running: { start: () => "s", stop: () => true },
		});

		const started = ctrl.start();
		expectTypeOf(started).toEqualTypeOf<number | string>();
		expect(started).toBe(1);

		// A state without the method contributes undefined
		const stopped = ctrl.stop();
		expectTypeOf(stopped).toEqualTypeOf<boolean | undefined>();
		expect(stopped).toBeUndefined();

		expectTypeOf(ctrl.fetch(1)).toEqualTypeOf<Promise<string> | undefined>();

		ctrl.set("running");
		expect(ctrl.start()).toBe("s");
		expect(ctrl.fetch(1)).toBeUndefined();
	});

	it("should not add undefined when every state defines the method", () => {
		const light = controller("red", {
			red: { label: () => "Stop" },
			green: { label: () => "Go" },
		});

		expectTypeOf(light.label()).toEqualTypeOf<string>();
	});

	it("should require arguments that every state accepts", () => {
		const ctrl = controller("a", {
			a: { go: (x: number) => x },
			b: { go: (x: string) => x.length },
		});

		// @ts-expect-error - "a" needs a number, "b" needs a string
		ctrl.go(1);
	});

	it("should infer the methods object through inspectMethods", () => {
		const ctrl = controller("idle", {
			idle: { start: () => 1 },
			running: { stop: () => true },
		});

		expectTypeOf(inspectMethods(ctrl).idle.start).toEqualTypeOf<() => number>();
	});

	it("should reject methods named like store methods", () => {
		const methods = { idle: { get: () => "mine" }, busy: {} };
		// @ts-expect-error the store owns `get`, so no method can take that name
		const ctrl = controller("idle", methods);

		// At runtime the store's get still wins
		expect(ctrl.get()).toBe("idle");
	});
});

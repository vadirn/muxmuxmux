import { controller } from "@muxmuxmux/core";
import { describe, expect, it } from "vitest";
import { machine } from "./index";

/** Core's controller and the machine behind one shape, so each script runs on both */
type Subject = {
	subscribe: (listener: (state: string) => void) => () => void;
	move: (state: "a" | "b") => void;
};

function core(): Subject {
	const ctrl = controller("idle", { idle: {}, a: {}, b: {} });
	// Matches the machine's keeper below, so both stores hold the same subscriptions
	ctrl.subscribe(() => {});
	return { subscribe: ctrl.subscribe, move: (state) => ctrl.set(state) };
}

function stateMachine(): Subject {
	const m = machine("idle", {
		idle: { toA: (visit) => visit.to("a"), toB: (visit) => visit.to("b") },
		a: { toB: (visit) => visit.to("b") },
		b: { toA: (visit) => visit.to("a") },
	});
	// A stopped machine ignores moves, and core never stops. This keeper keeps the machine
	// running, so the scripts compare only the subscription rule; the lifecycle has its own tests
	m.subscribe(() => {});
	return {
		subscribe: m.subscribe,
		move: (state) => (state === "a" ? m.toA() : m.toB()),
	};
}

/** Each script returns what its listeners heard, with "threw" where a subscribe threw */
const scripts: [
	name: string,
	run: (s: Subject) => string[],
	heard: string[],
][] = [
	[
		"an old unsubscribe after the listener subscribes again",
		(s) => {
			const heard: string[] = [];
			const listener = (state: string) => heard.push(state);
			const unsubscribe = s.subscribe(listener);
			unsubscribe();
			s.subscribe(listener);
			unsubscribe();
			s.move("a");
			return heard;
		},
		["idle", "idle", "a"],
	],
	[
		"a function subscribed twice, then one unsubscribe",
		(s) => {
			const heard: string[] = [];
			const listener = (state: string) => heard.push(state);
			const first = s.subscribe(listener);
			s.subscribe(listener);
			s.move("a");
			first();
			s.move("b");
			return heard;
		},
		["idle", "idle", "a", "a", "b"],
	],
	...[true, false].map(
		(throws): [string, (s: Subject) => string[], string[]] => [
			`a first call that subscribes the same function, then ${throws ? "throws" : "returns and is unsubscribed"}`,
			(s) => {
				const heard: string[] = [];
				let calls = 0;
				const listener = (state: string) => {
					heard.push(state);
					if (++calls > 1) return;
					s.subscribe(listener);
					if (throws) throw new Error("boom");
				};
				try {
					s.subscribe(listener)();
				} catch {
					heard.push("threw");
				}
				s.move("a");
				return heard;
			},
			throws ? ["idle", "idle", "threw", "a"] : ["idle", "idle", "a"],
		],
	),
	...[false, true].map(
		(catches): [string, (s: Subject) => string[], string[]] => [
			`a first call whose move makes another listener throw, ${catches ? "caught" : "not caught"}`,
			(s) => {
				const heard: string[] = [];
				s.subscribe((state) => {
					if (state === "a") throw new Error("boom");
				});
				let first = true;
				const listener = (state: string) => {
					heard.push(state);
					if (!first) return;
					first = false;
					// The error passes through this call, so it ends the subscription unless caught here
					try {
						s.move("a");
					} catch (error) {
						if (!catches) throw error;
					}
				};
				try {
					s.subscribe(listener);
				} catch {
					heard.push("threw");
				}
				s.move("b");
				return heard;
			},
			catches ? ["idle", "a", "b"] : ["idle", "a", "threw"],
		],
	),
	[
		"a second subscribe of the same function that throws",
		(s) => {
			const heard: string[] = [];
			let fail = false;
			const listener = (state: string) => {
				heard.push(state);
				if (fail) throw new Error("boom");
			};
			s.subscribe(listener);
			fail = true;
			try {
				s.subscribe(listener);
			} catch {
				heard.push("threw");
			}
			fail = false;
			s.move("a");
			return heard;
		},
		["idle", "idle", "threw", "a"],
	],
	[
		"a listener that moves the store while another waits its turn",
		(s) => {
			const heard: string[] = [];
			s.subscribe((state) => {
				heard.push(`first ${state}`);
				if (state === "a") s.move("b");
			});
			s.subscribe((state) => heard.push(`second ${state}`));
			s.move("a");
			return heard;
		},
		["first idle", "second idle", "first a", "second a", "first b", "second b"],
	],
	[
		"a listener that unsubscribes itself, moves, then subscribes again",
		(s) => {
			const heard: string[] = [];
			let unsubscribe = () => {};
			let done = false;
			const listener = (state: string) => {
				heard.push(state);
				if (state !== "a" || done) return;
				done = true;
				unsubscribe();
				s.move("b");
				unsubscribe = s.subscribe(listener);
			};
			unsubscribe = s.subscribe(listener);
			s.move("a");
			return heard;
		},
		["idle", "a", "b"],
	],
	[
		"a listener that unsubscribes another before its turn",
		(s) => {
			const heard: string[] = [];
			let unsubscribe = () => {};
			s.subscribe((state) => {
				heard.push(`first ${state}`);
				if (state === "a") unsubscribe();
			});
			unsubscribe = s.subscribe((state) => heard.push(`second ${state}`));
			s.move("a");
			return heard;
		},
		["first idle", "second idle", "first a"],
	],
];

describe("core and the machine follow one subscription rule", () => {
	it.each(scripts)("%s", (_name, run, heard) => {
		expect(run(core()), "core").toEqual(heard);
		expect(run(stateMachine()), "machine").toEqual(heard);
	});
});

// Each controller's methods, kept for `inspectMethods`
// biome-ignore lint/suspicious/noExplicitAny: needed for generic controllers
const controllerMethods = new WeakMap<any, Methods>();

/** How deep subscribers may nest `set` calls before a loop is assumed, as in Svelte 5's effect guard */
const MAX_UPDATE_DEPTH = 1000;

/** Throws the first error to the caller and reports the rest in microtasks, so none is lost */
function rethrow(errors: unknown[]) {
	for (const error of errors.slice(1)) {
		queueMicrotask(() => {
			throw error;
		});
	}
	if (errors.length > 0) throw errors[0];
}

/**
 * Creates an observable
 * @internal
 */
function store<T>(initialValue: T): Store<T> {
	type Entry = { listener: (value: T) => void };
	// One entry per subscription, so a listener that leaves and rejoins drops what was queued before
	const listeners = new Map<(value: T) => void, Entry>();
	let currentValue = initialValue;
	// Deliveries wait here, so every listener hears every value in the order it was set
	const queue: { entry: Entry; value: T; depth: number }[] = [];
	let draining = false;
	// Depth of the delivery now running: a `set` made inside it goes one level deeper
	let depth = 0;
	let overflow: Error | undefined;

	function drain() {
		draining = true;
		overflow = undefined;
		const errors: unknown[] = [];
		// An array iterator also visits what a listener's `set` appends during the loop
		for (const { entry, value, depth: level } of queue) {
			if (listeners.get(entry.listener) !== entry) continue;
			depth = level;
			try {
				entry.listener(value);
			} catch (error) {
				errors.push(error);
			}
		}
		queue.length = 0;
		draining = false;
		depth = 0;
		// A listener may catch the loop error, so the caller gets it regardless
		rethrow(
			overflow ? [overflow, ...errors.filter((e) => e !== overflow)] : errors,
		);
	}

	return {
		get: () => currentValue,

		set: (newValue: T) => {
			if (Object.is(currentValue, newValue)) return;

			const level = draining ? depth + 1 : 0;
			// Refused before anything changes, so every listener still ends on `get()`
			if (level > MAX_UPDATE_DEPTH) {
				overflow ??= new Error(
					`Maximum update depth exceeded: subscribers set state ${MAX_UPDATE_DEPTH} levels deep, likely in a loop`,
				);
				throw overflow;
			}
			currentValue = newValue;
			for (const entry of listeners.values()) {
				queue.push({ entry, value: newValue, depth: level });
			}
			// A `set` made by a listener returns here; the running drain delivers it
			if (!draining) drain();
		},

		subscribe: (listener: (value: T) => void) => {
			// The same function subscribed twice shares one entry, so a `set` calls it once
			const existing = listeners.get(listener);
			const entry = existing ?? { listener };
			// Added before the first call, so a `set` made in that call reaches this listener too
			listeners.set(listener, entry);
			// Removes only this entry, so an old unsubscribe leaves a later subscription alone
			const unsubscribe = () => {
				if (listeners.get(listener) === entry) listeners.delete(listener);
			};
			try {
				listener(currentValue);
			} catch (error) {
				// A failed subscribe returns no unsubscribe, so it ends the subscription it added
				if (!existing) unsubscribe();
				throw error;
			}
			return unsubscribe;
		},
	};
}

/**
 * Adds a dispatcher for each method name, which calls the current state's version
 * @internal
 */
function attachDispatchers<M extends Methods>(
	store: Store<keyof M>,
	methods: M,
): Controller<M> {
	// biome-ignore lint/suspicious/noExplicitAny: filled key by key, so only the return type can describe it
	const dispatchers: any = {};

	for (const [_stateKey, stateMethods] of Object.entries(methods)) {
		for (const methodKey of Object.keys(stateMethods)) {
			if (methodKey in dispatchers || methodKey in store) {
				continue;
			}

			dispatchers[methodKey] = (...args: unknown[]) => {
				const currentState = store.get();
				return methods[currentState]?.[methodKey]?.(...args);
			};
		}
	}

	const controller = Object.assign(store, dispatchers);
	controllerMethods.set(controller, methods);
	return controller;
}

/**
 * Gets the methods object from a controller (useful for testing)
 *
 * @param controller - The controller instance
 * @returns The methods object
 *
 * @example
 * const ctrlMethods = inspectMethods(ctrl);
 * expect(ctrlMethods.idle.start).toHaveBeenCalled();
 */
export function inspectMethods<C>(
	controller: C,
): C extends Controller<infer M> ? M : never {
	// biome-ignore lint/suspicious/noExplicitAny: conditional type assertion
	return controllerMethods.get(controller) as any;
}

/**
 * Creates a controller - an observable that runs different methods based on the current state.
 *
 * When you call a method, it runs the version defined for the current state. If that state
 * doesn't have that method, it's a no-op that returns `undefined`.
 *
 * A method's return type is the union of its return types across states, plus `undefined`
 * when some state lacks the method. Its arguments must suit every state that defines it.
 *
 * Methods named `get`, `set` or `subscribe` fail to compile, because the store owns those names.
 * Plain JavaScript callers get no error; such methods are ignored at runtime.
 *
 * @param defaultState - Starting state
 * @param methods - Object mapping states to their available methods
 * @returns Observable with a method for every name any state declares
 *
 * @example
 * const ctrl = controller("idle", {
 *   idle: { start: () => ctrl.set("running") },
 *   running: { stop: () => ctrl.set("idle") }
 * });
 *
 * ctrl.get();    // "idle"
 * ctrl.start();  // works - changes to "running"
 * ctrl.start();  // no-op - "running" doesn't have start
 * ctrl.stop();   // works - changes back to "idle"
 *
 * @example
 * const counter = controller("idle", {
 *   idle: { read: () => 0, reset: () => true },
 *   busy: { read: () => "busy" },
 * });
 *
 * counter.read();  // number | string
 * counter.reset(); // boolean | undefined - "busy" doesn't have reset
 */
export function controller<M extends Methods>(
	defaultState: keyof M,
	methods: M,
): FlattenIntersection<Controller<M>> {
	const s = store(defaultState);
	return attachDispatchers(s, methods);
}

/** Keys the store owns, so no method or dispatcher can take them */
type StoreKeys = keyof Store<unknown>;

/** Each state's methods: state name → method name → function */
export type Methods = Record<string, StateMethods>;

/**
 * One state's methods. A store key gets a message as its type,
 * so a method with that name fails to compile and shows the message.
 */
type StateMethods = Record<string, AnyFn> & {
	[K in StoreKeys]?: "reserved by the store; rename this method";
};

/**
 * An observable value. `set` skips a value equal to the current one (`Object.is`).
 * `subscribe` calls the listener right away, then on every change, and returns an unsubscribe function.
 * That function removes only its own subscription, even after the same listener subscribes again.
 * A `set` made inside a listener waits until every listener has heard the current value,
 * so each listener hears every value in order. Past 1,000 nested levels, `set` throws.
 */
export type Store<T> = {
	get: () => T;
	set: (value: T) => void;
	subscribe: (listener: (value: T) => void) => () => void;
};

/** Method names that get a dispatcher: every name any state declares, except store keys */
type DispatcherKeys<M extends Methods> = Exclude<
	{ [S in keyof M]: keyof M[S] }[keyof M],
	StoreKeys
>;

/**
 * Union of each state's version of method K, `() => undefined` where a state lacks it.
 * Calling the union intersects the arguments and unions the return types.
 */
type Dispatcher<M extends Methods, K> = Unalias<
	{
		[S in keyof M]: K extends keyof M[S] ? M[S][K] : () => undefined;
	}[keyof M]
>;

/** Store plus one dispatcher per method name */
export type Controller<M extends Methods> = Store<keyof M> & {
	[K in DispatcherKeys<M>]: Dispatcher<M, K>;
} & {
	/** Type-only marker that lets `inspectMethods` infer `M`; always undefined at runtime */
	readonly __methods?: M;
};

// biome-ignore lint/suspicious/noExplicitAny: flexible function signature
type AnyFn = (...args: any[]) => void;

/**
 * Merges an intersection into one object type, so editor hovers list every key.
 * It drops call signatures, so apply it to object types only.
 */
type FlattenIntersection<T> = {
	[K in keyof T]: T[K];
} & {};

/**
 * Makes editor hovers show the computed type instead of the alias name.
 * `infer` copies T into O, which makes TypeScript evaluate it.
 * Unlike FlattenIntersection, it keeps call signatures, so it works on function types.
 */
type Unalias<T> = T extends infer O ? O : never;

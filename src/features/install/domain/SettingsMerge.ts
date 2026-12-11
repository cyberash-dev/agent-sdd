export interface DesiredHook {
	matcher: string;
	command: string;
}

/** The destination hooks file exists and cannot be merged into. */
export class HooksConfigError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "HooksConfigError";
	}
}

interface HookCommand {
	type: string;
	command: string;
}

interface HookEntry {
	matcher?: string;
	hooks?: HookCommand[];
}

export function mergeHooks(
	existingText: string | null,
	desired: readonly DesiredHook[],
): string {
	const settings = parseSettings(existingText);
	const hooks = asObject(settings.hooks);
	settings.hooks = hooks;
	const preToolUse = asHookEntries(hooks.PreToolUse);
	hooks.PreToolUse = preToolUse;

	for (const want of desired) {
		if (!hasHook(preToolUse, want)) {
			preToolUse.push({
				matcher: want.matcher,
				hooks: [{ type: "command", command: want.command }],
			});
		}
	}

	return `${JSON.stringify(settings, null, 2)}\n`;
}

function hasHook(entries: readonly HookEntry[], want: DesiredHook): boolean {
	return entries.some(
		(entry) =>
			entry.matcher === want.matcher &&
			Array.isArray(entry.hooks) &&
			entry.hooks.some((h) => h.command === want.command),
	);
}

function parseSettings(text: string | null): Record<string, unknown> {
	if (text === null || text.trim().length === 0) {
		return {};
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch (error) {
		throw new HooksConfigError(
			`hooks file is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
		);
	}
	if (!isRecord(parsed)) {
		throw new HooksConfigError("hooks file must contain a JSON object");
	}
	return parsed;
}

function asObject(value: unknown): Record<string, unknown> {
	if (value === undefined) {
		return {};
	}
	if (!isRecord(value)) {
		throw new HooksConfigError("hooks file: `hooks` must be a JSON object");
	}
	return value;
}

function asHookEntries(value: unknown): HookEntry[] {
	if (value === undefined) {
		return [];
	}
	if (!isHookEntryArray(value)) {
		throw new HooksConfigError(
			"hooks file: `hooks.PreToolUse` must be a JSON array",
		);
	}
	return value;
}

function isHookEntryArray(value: unknown): value is HookEntry[] {
	return Array.isArray(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

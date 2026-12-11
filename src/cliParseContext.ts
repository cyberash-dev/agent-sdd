import type { OutputFormat } from "./shared/domain/CliOutput.js";
import { isFormat, type ParsedArgv } from "./cliTypes.js";

export function parseContextArgv(args: readonly string[]): ParsedArgv {
	let format: OutputFormat = "human";
	let isDangling = false;
	const paths: string[] = [];
	for (const arg of args) {
		if (arg.startsWith("--format=")) {
			const value = arg.slice("--format=".length);
			if (!isFormat(value) || value === "yaml") {
				return usageError(`invalid format: ${value}`);
			}
			format = value;
			continue;
		}
		if (arg === "--dangling") {
			isDangling = true;
			continue;
		}
		if (arg.startsWith("--")) {
			return usageError(`unknown flag: ${arg}`);
		}
		paths.push(arg);
	}
	if (isDangling && paths.length === 0) {
		return command(format, { kind: "dangling" });
	}
	if (!isDangling && paths.length === 1) {
		return command(format, { kind: "path", path: paths[0] });
	}
	return usageError("expected exactly one of <path> and --dangling");
}

function command(
	format: OutputFormat,
	context: NonNullable<NonNullable<ParsedArgv["command"]>["context"]>,
): ParsedArgv {
	return {
		mode: "command",
		subcommand: "context",
		format,
		command: { context },
	};
}

function usageError(message: string): ParsedArgv {
	return { mode: "error", subcommand: "context", message };
}

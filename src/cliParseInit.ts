import {
	DEFAULT_DISCOVERY_SCOPE,
	DEFAULT_SPEC_FILE,
	DEFAULT_TEST_PATHS,
	type InitRequest,
} from "./features/init/domain/InitRequest.js";
import type { OutputFormat } from "./shared/domain/CliOutput.js";
import { isFormat, type ParsedArgv } from "./cliTypes.js";

const VALUE_FLAGS = new Set([
	"partition",
	"spec-file",
	"discovery-scope",
	"baseline-version",
	"test-paths",
]);

export function parseInitArgv(args: readonly string[]): ParsedArgv {
	let format: OutputFormat = "human";
	let partition: string | undefined;
	let specFile = DEFAULT_SPEC_FILE;
	const discoveryScope: string[] = [];
	let baselineVersion: string | undefined;
	let testPaths = DEFAULT_TEST_PATHS;
	for (let i = 0; i < args.length; i++) {
		const arg = args[i];
		if (arg.startsWith("--format=")) {
			const value = arg.slice("--format=".length);
			if (!isFormat(value) || value === "yaml") {
				return { mode: "error", message: `invalid format: ${value}` };
			}
			format = value;
			continue;
		}
		if (!arg.startsWith("--")) {
			return { mode: "error", message: `unknown positional: ${arg}` };
		}
		const key = arg.slice(2);
		if (!VALUE_FLAGS.has(key)) {
			return { mode: "error", message: `unknown flag: --${key}` };
		}
		const next = args[i + 1];
		if (next === undefined || next.startsWith("--")) {
			return { mode: "error", message: `missing value for --${key}` };
		}
		i++;
		switch (key) {
			case "partition":
				partition = next;
				break;
			case "spec-file":
				specFile = next;
				break;
			case "discovery-scope":
				discoveryScope.push(next);
				break;
			case "baseline-version":
				baselineVersion = next;
				break;
			default:
				testPaths = next;
		}
	}
	if (partition === undefined) {
		return { mode: "error", message: "init requires --partition <name>" };
	}
	const init: InitRequest = {
		partition,
		specFile,
		discoveryScope:
			discoveryScope.length > 0 ? discoveryScope : [...DEFAULT_DISCOVERY_SCOPE],
		baselineVersion,
		testPaths,
	};
	return { mode: "command", subcommand: "init", format, command: { init } };
}

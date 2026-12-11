import { CliContextHandler } from "./features/context/adapters/inbound/CliContextHandler.js";
import { NodeContextPaths } from "./features/context/adapters/outbound/NodeContextPaths.js";
import { NodeRecordFileSystem } from "./features/record/adapters/outbound/NodeRecordFileSystem.js";
import type { CommandResult } from "./shared/domain/CliOutput.js";
import { COMMAND_HELP, type ParsedArgv } from "./cliTypes.js";

export function dispatchContext(
	parsed: ParsedArgv,
	cwd: string,
): Promise<CommandResult> {
	const query = parsed.command?.context;
	if (query === undefined) {
		return Promise.resolve({
			exitCode: 2,
			stdout: "",
			stderr: `${COMMAND_HELP.context}\n`,
		});
	}
	const specFiles = new NodeRecordFileSystem();
	const command = new CliContextHandler({
		config: specFiles,
		files: specFiles,
		paths: new NodeContextPaths(),
	});
	return command.execute(
		cwd,
		query,
		parsed.format === "json" ? "json" : "human",
	);
}

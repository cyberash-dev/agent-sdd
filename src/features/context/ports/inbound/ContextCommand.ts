import type {
	CommandResult,
	OutputFormat,
} from "../../../../shared/domain/CliOutput.js";

export type ContextQuery =
	| { kind: "path"; path: string }
	| { kind: "dangling" };

export interface ContextCommand {
	execute(
		cwd: string,
		query: ContextQuery,
		format: Exclude<OutputFormat, "yaml">,
	): Promise<CommandResult>;
}

import type {
	CommandResult,
	OutputFormat,
} from "../../../../shared/domain/CliOutput.js";
import type { InitRequest } from "../../domain/InitRequest.js";

export type { InitRequest } from "../../domain/InitRequest.js";

export interface InitCommand {
	execute(
		cwd: string,
		request: InitRequest,
		format: Exclude<OutputFormat, "yaml">,
	): Promise<CommandResult>;
}

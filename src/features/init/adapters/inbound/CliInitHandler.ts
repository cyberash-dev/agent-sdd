import {
	failed,
	ok,
	type CommandResult,
	type OutputFormat,
} from "../../../../shared/domain/CliOutput.js";
import { CliFailure } from "../../../../shared/domain/Errors.js";
import {
	initProject,
	type InitPorts,
	type InitResult,
} from "../../application/InitProject.js";
import type {
	InitCommand,
	InitRequest,
} from "../../ports/inbound/InitCommand.js";

export class CliInitHandler implements InitCommand {
	constructor(private readonly ports: InitPorts) {}

	async execute(
		cwd: string,
		request: InitRequest,
		format: Exclude<OutputFormat, "yaml">,
	): Promise<CommandResult> {
		try {
			const result = await initProject(cwd, request, this.ports);
			return format === "json" ? toJson(result) : toHuman(result);
		} catch (error) {
			if (error instanceof CliFailure) {
				return failed(error, format);
			}
			throw error;
		}
	}
}

function toJson(result: InitResult): CommandResult {
	return ok(
		JSON.stringify({
			format_version: 1,
			ok: true,
			config_path: result.configPath,
			spec_path: result.specPath,
			partition: result.partition,
			baseline_id: result.baselineId,
		}),
	);
}

function toHuman(result: InitResult): CommandResult {
	return ok(
		[
			`init: scaffolded partition ${result.partition}`,
			`  config_path: ${result.configPath}`,
			`  spec_path: ${result.specPath}`,
			`  partition: ${result.partition}`,
			`  baseline_id: ${result.baselineId}`,
			`init: run \`sdd lint\`, then \`sdd approve --id ${result.baselineId} ...\` and \`sdd finalize\` to approve the baseline.`,
		].join("\n"),
	);
}

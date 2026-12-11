import {
	ok,
	type CommandResult,
	type OutputFormat,
} from "../../../../shared/domain/CliOutput.js";
import {
	danglingBindings,
	type DanglingBinding,
	type DanglingBindingsPorts,
} from "../../application/DanglingBindings.js";
import {
	describePath,
	type DescribePathPorts,
	type PathContext,
} from "../../application/DescribePath.js";
import type {
	ContextCommand,
	ContextQuery,
} from "../../ports/inbound/ContextCommand.js";

type Format = Exclude<OutputFormat, "yaml">;

export class CliContextHandler implements ContextCommand {
	constructor(
		private readonly ports: DescribePathPorts & DanglingBindingsPorts,
	) {}

	async execute(
		cwd: string,
		query: ContextQuery,
		format: Format,
	): Promise<CommandResult> {
		if (query.kind === "dangling") {
			const dangling = await danglingBindings(cwd, this.ports);
			const stdout =
				format === "json" ? danglingJson(dangling) : danglingHuman(dangling);
			return { ...ok(stdout), exitCode: dangling.length === 0 ? 0 : 1 };
		}
		const context = await describePath(cwd, query.path, this.ports);
		return ok(format === "json" ? pathJson(context) : pathHuman(context));
	}
}

function pathJson(context: PathContext): string {
	return JSON.stringify({
		format_version: 1,
		path: context.path,
		binding_state: context.bindingState,
		records: context.records.map((record) => ({
			id: record.id,
			type: record.type,
			status: record.status,
			title: record.title,
			bound_by: record.boundBy,
		})),
	});
}

function pathHuman(context: PathContext): string {
	if (context.bindingState === "unbound") {
		return `no binding covers ${context.path}`;
	}
	if (context.bindingState === "no_bindings") {
		return "the spec declares no bindings";
	}
	const rows = context.records;
	const idWidth = Math.max(...rows.map((row) => row.id.length));
	const typeWidth = Math.max(...rows.map((row) => (row.type ?? "—").length));
	const statusWidth = Math.max(
		...rows.map((row) => (row.status ?? "—").length),
	);
	return rows
		.map((row) =>
			[
				row.id.padEnd(idWidth),
				(row.type ?? "—").padEnd(typeWidth),
				(row.status ?? "—").padEnd(statusWidth),
				...(row.title === null ? [] : [row.title]),
				`[${row.boundBy.join(", ")}]`,
			].join("  "),
		)
		.join("\n");
}

function danglingJson(dangling: readonly DanglingBinding[]): string {
	return JSON.stringify({
		format_version: 1,
		dangling_count: dangling.length,
		dangling: dangling.map((item) => ({
			binding_id: item.bindingId,
			path: item.path,
		})),
	});
}

function danglingHuman(dangling: readonly DanglingBinding[]): string {
	if (dangling.length === 0) {
		return "no dangling bound paths";
	}
	return dangling.map((item) => `${item.bindingId}  ${item.path}`).join("\n");
}

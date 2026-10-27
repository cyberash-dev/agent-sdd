import { stringify } from "yaml";
import { GIT_TREE_HASH_MECHANISM } from "../../../shared/domain/Config.js";
import { REQUIRED_PARTITION_SECTIONS } from "../../../shared/domain/LintSections.js";

export interface InitScaffoldInput {
	partition: string;
	specFile: string;
	discoveryScope: readonly string[];
	baselineVersion: string;
	testPaths: string;
	calendarDate: string;
	commitSha: string;
	freshnessToken: string;
}

export const CONFIG_RELATIVE_PATH = ".sdd/config.json";
export const UNBORN_COMMIT_SHA = "0".repeat(40);
export const UNBORN_FRESHNESS_TOKEN = "0".repeat(64);

const CONFIG_SCHEMA_URL =
	"https://github.com/cyberash-dev/sdd-cli/blob/main/schema/sdd.config.schema.json";
const PARTITION_SECTION = "3. Partition";
const BASELINE_SECTION = "4. Brownfield baseline";
const COVERAGE_NOTE = "initialised by sdd init";

export function baselineId(partition: string): string {
	return `${partition}:BL-001`;
}

export function initConfigText(input: InitScaffoldInput): string {
	const config = {
		$schema: CONFIG_SCHEMA_URL,
		spec_file: input.specFile,
		baseline_id: baselineId(input.partition),
		discovery_scope: [...input.discoveryScope],
		footprint: { binding_id_prefix: "IMP-", binding_field: "binding" },
		mechanism: GIT_TREE_HASH_MECHANISM,
		lint: { spec_files: [input.specFile] },
		partitions: {
			[input.partition]: {
				spec_paths: [input.specFile],
				test_paths: [input.testPaths],
			},
		},
	};
	return `${JSON.stringify(config, null, 2)}\n`;
}

export function initSpecText(input: InitScaffoldInput): string {
	const sections = REQUIRED_PARTITION_SECTIONS.map((heading) =>
		sectionText(heading, input),
	);
	return [`# ${input.partition} — specification`, "", ...sections].join("\n");
}

function sectionText(heading: string, input: InitScaffoldInput): string {
	if (heading === PARTITION_SECTION) {
		return `## ${heading}\n\n${recordBlock(partitionRecord(input))}\n`;
	}
	if (heading === BASELINE_SECTION) {
		return `## ${heading}\n\n${recordBlock(baselineRecord(input))}\n`;
	}
	if (heading === REQUIRED_PARTITION_SECTIONS[0]) {
		return `## ${heading}\n\nScaffolded by \`sdd init\` on ${input.calendarDate}.\n`;
	}
	return `## ${heading}\n`;
}

function recordBlock(record: Record<string, unknown>): string {
	return `\`\`\`yaml\n---\n${stringify(record, { lineWidth: 0 })}---\n\`\`\``;
}

function partitionRecord(input: InitScaffoldInput): Record<string, unknown> {
	return {
		id: input.partition,
		type: "Partition",
		partition_id: input.partition,
		gate_scope: [input.partition],
		dependencies_on_other_partitions: [],
		default_policy_set: [],
		id_namespace: input.partition,
		unmodeled_budget: {
			current: 0,
			baseline_at: input.calendarDate,
			baseline_value: 0,
			trend: "monotonic_non_increasing",
		},
	};
}

function baselineRecord(input: InitScaffoldInput): Record<string, unknown> {
	return {
		id: baselineId(input.partition),
		type: "BrownfieldBaseline",
		lifecycle: {
			status: "proposed",
			approval_record: "not_applicable_for_proposed",
		},
		partition_id: input.partition,
		baseline_version: input.baselineVersion,
		discovery_scope: [...input.discoveryScope],
		coverage_evidence: input.discoveryScope.map((path) => ({
			path,
			kind: GIT_TREE_HASH_MECHANISM,
			reference: input.commitSha,
			note: COVERAGE_NOTE,
		})),
		freshness_token: input.freshnessToken,
		baseline_commit_sha: input.commitSha,
		mechanism: GIT_TREE_HASH_MECHANISM,
		unmodeled: [],
		debt_budget: { current: 0, baseline_value: 0 },
	};
}

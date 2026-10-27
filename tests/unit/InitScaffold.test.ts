import assert from "node:assert/strict";
import test from "node:test";
import {
	initConfigText,
	initSpecText,
	UNBORN_COMMIT_SHA,
	UNBORN_FRESHNESS_TOKEN,
	type InitScaffoldInput,
} from "../../src/features/init/domain/InitScaffold.js";
import { isPartitionName } from "../../src/features/init/domain/InitRequest.js";
import { configFromJson } from "../../src/shared/domain/Config.js";
import { sectionViolations } from "../../src/shared/domain/LintMarkdownScans.js";
import { lintRecordsFromMarkdown } from "../../src/shared/domain/SpecRecord.js";

const COMMIT_SHA = "a".repeat(40);
const TOKEN = "b".repeat(64);

function scaffoldInput(
	overrides: Partial<InitScaffoldInput> = {},
): InitScaffoldInput {
	return {
		partition: "demo",
		specFile: "spec/spec.md",
		discoveryScope: ["src", "tests", "package.json"],
		baselineVersion: "init-2026-09-23",
		testPaths: "tests/**/*.test.ts",
		calendarDate: "2026-09-23",
		commitSha: COMMIT_SHA,
		freshnessToken: TOKEN,
		...overrides,
	};
}

function parsedConfig(text: string): Record<string, unknown> {
	const value: unknown = JSON.parse(text);
	assert.ok(typeof value === "object" && value !== null);
	return value as Record<string, unknown>;
}

test("init config text validates via CTR-003 with the partition's baseline id and scope", () => {
	// @covers sdd-cli:BEH-081
	const text = initConfigText(scaffoldInput());

	const config = configFromJson(JSON.parse(text), ".sdd/config.json");

	assert.equal(config.specFile, "spec/spec.md");
	assert.equal(config.baselineId, "demo:BL-001");
	assert.deepEqual(config.discoveryScope, ["src", "tests", "package.json"]);
	assert.equal(config.mechanism, "git_tree_hash_v1");
	assert.deepEqual(config.lint.specFiles, ["spec/spec.md"]);
	assert.deepEqual(config.partitions, [
		{
			name: "demo",
			specPaths: ["spec/spec.md"],
			testPaths: ["tests/**/*.test.ts"],
			sandboxPaths: [],
		},
	]);
});

test("init config text mirrors the explicit footprint block and ends with LF", () => {
	// @covers sdd-cli:BEH-081
	const text = initConfigText(scaffoldInput());

	const raw = parsedConfig(text);

	assert.deepEqual(raw.footprint, {
		binding_id_prefix: "IMP-",
		binding_field: "binding",
	});
	assert.ok(text.endsWith("\n"));
});

test("init config text keeps repeated discovery scope entries in order", () => {
	// @covers sdd-cli:BEH-081
	const text = initConfigText(
		scaffoldInput({ discoveryScope: ["lib", "cmd"] }),
	);

	const raw = parsedConfig(text);

	assert.deepEqual(raw.discovery_scope, ["lib", "cmd"]);
});

test("init spec text carries every required §-section in order", () => {
	// @covers sdd-cli:BEH-081
	const text = initSpecText(scaffoldInput());

	assert.deepEqual(sectionViolations(text), []);
});

test("init spec text holds a Partition record and a proposed BrownfieldBaseline", () => {
	// @covers sdd-cli:BEH-081
	const text = initSpecText(scaffoldInput());

	const records = lintRecordsFromMarkdown("spec/spec.md", text);

	assert.deepEqual(
		records.map((r) => [r.id, r.template, r.lifecycleStatus]),
		[
			["demo", "Partition", null],
			["demo:BL-001", "BrownfieldBaseline", "proposed"],
		],
	);
});

test("init spec baseline records the token, commit sha, scope and version label", () => {
	// @covers sdd-cli:BEH-081
	const text = initSpecText(scaffoldInput());

	const baseline = lintRecordsFromMarkdown("spec/spec.md", text)[1].parsed;

	assert.equal(baseline.freshness_token, TOKEN);
	assert.equal(baseline.baseline_commit_sha, COMMIT_SHA);
	assert.equal(baseline.mechanism, "git_tree_hash_v1");
	assert.equal(baseline.baseline_version, "init-2026-09-23");
	assert.deepEqual(baseline.discovery_scope, ["src", "tests", "package.json"]);
	assert.deepEqual(baseline.unmodeled, []);
	assert.deepEqual(baseline.debt_budget, { current: 0, baseline_value: 0 });
});

test("init spec baseline lists one coverage_evidence entry per scope path", () => {
	// @covers sdd-cli:BEH-081
	const text = initSpecText(scaffoldInput({ discoveryScope: ["lib", "cmd"] }));

	const baseline = lintRecordsFromMarkdown("spec/spec.md", text)[1].parsed;

	assert.deepEqual(baseline.coverage_evidence, [
		{
			path: "lib",
			kind: "git_tree_hash_v1",
			reference: COMMIT_SHA,
			note: "initialised by sdd init",
		},
		{
			path: "cmd",
			kind: "git_tree_hash_v1",
			reference: COMMIT_SHA,
			note: "initialised by sdd init",
		},
	]);
});

test("init spec partition record carries a zero debt budget dated by the calendar date", () => {
	// @covers sdd-cli:BEH-081
	const text = initSpecText(scaffoldInput({ calendarDate: "2026-01-31" }));

	const partition = lintRecordsFromMarkdown("spec/spec.md", text)[0].parsed;

	assert.equal(partition.partition_id, "demo");
	assert.deepEqual(partition.default_policy_set, []);
	assert.deepEqual(partition.unmodeled_budget, {
		current: 0,
		baseline_at: "2026-01-31",
		baseline_value: 0,
		trend: "monotonic_non_increasing",
	});
});

test("unborn placeholders are forty and sixty-four zero characters", () => {
	// @covers sdd-cli:BEH-081
	assert.equal(UNBORN_COMMIT_SHA, "0".repeat(40));
	assert.equal(UNBORN_FRESHNESS_TOKEN, "0".repeat(64));
});

test("partition name grammar accepts lowercase single and multi-segment names", () => {
	// @covers sdd-cli:BEH-083
	assert.equal(isPartitionName("demo"), true);
	assert.equal(isPartitionName("bridge:commands"), true);
	assert.equal(isPartitionName("my-app2"), true);
});

test("partition name grammar rejects uppercase, underscore, empty and leading digit", () => {
	// @covers sdd-cli:BEH-083
	assert.equal(isPartitionName("Demo"), false);
	assert.equal(isPartitionName("demo_x"), false);
	assert.equal(isPartitionName(""), false);
	assert.equal(isPartitionName("1demo"), false);
	assert.equal(isPartitionName("demo:"), false);
});

import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { runSdd } from "./_helpers.js";

function record(lines: readonly string[]): string {
	return ["```yaml", "---", ...lines, "---", "```", ""].join("\n");
}

const WITH_TWO_CHECKS = record([
	"id: fixture:BEH-001",
	"type: Behavior",
	"lifecycle:",
	"  status: proposed",
	"title: charge once",
	"test_obligation:",
	"  predicate: one charge per order",
	"  sensitivity_checks:",
	"    - the payment port is called twice",
	"    - the charge amount is doubled",
]);

const WITHOUT_CHECKS = record([
	"id: fixture:BEH-002",
	"type: Behavior",
	"lifecycle:",
	"  status: proposed",
	"title: refund once",
	"test_obligation:",
	"  predicate: one refund per order",
]);

const WITH_EMPTY_CHECKS = record([
	"id: fixture:BEH-003",
	"type: Behavior",
	"lifecycle:",
	"  status: proposed",
	"title: cancel once",
	"test_obligation:",
	"  predicate: one cancel per order",
	"  sensitivity_checks: []",
]);

async function projectWith(records: readonly string[]): Promise<string> {
	const root = await mkdtemp(join(tmpdir(), "sdd-oracle-"));
	await mkdir(join(root, ".sdd"));
	await mkdir(join(root, "spec"));
	await writeFile(
		join(root, ".sdd", "config.json"),
		JSON.stringify({
			spec_file: "spec/spec.md",
			baseline_id: "fixture:BL-001",
			discovery_scope: ["src"],
			mechanism: "git_tree_hash_v1",
		}),
	);
	await writeFile(
		join(root, "spec", "spec.md"),
		["# fixture", "", ...records].join("\n"),
	);
	return root;
}

function lastSection(markdown: string): string[] {
	return markdown
		.slice(markdown.indexOf("### Oracle sensitivity checks"))
		.trimEnd()
		.split("\n");
}

test("report lists one fill-in bullet per declared sensitivity check after the debt section", async () => {
	// @covers sdd-cli:DLT-015
	// @covers sdd-cli:BEH-089
	// @covers sdd-cli:CTR-024
	const root = await projectWith([WITH_TWO_CHECKS, WITHOUT_CHECKS]);

	const result = await runSdd(root, ["report", "--pr-summary"]);

	assert.equal(result.code, 0);
	assert.ok(
		result.stdout.indexOf("### Debt budget delta") <
			result.stdout.indexOf("### Oracle sensitivity checks"),
	);
	assert.deepEqual(lastSection(result.stdout), [
		"### Oracle sensitivity checks",
		"",
		"- [fixture:BEH-001] the payment port is called twice — failing test: <!-- TODO(agent): the test that failed --> — diff: <!-- TODO(agent): the diff that introduced the violation -->",
		"- [fixture:BEH-001] the charge amount is doubled — failing test: <!-- TODO(agent): the test that failed --> — diff: <!-- TODO(agent): the diff that introduced the violation -->",
	]);
});

test("report holds a placeholder when no record declares a sensitivity check", async () => {
	// @covers sdd-cli:BEH-089
	const root = await projectWith([WITHOUT_CHECKS, WITH_EMPTY_CHECKS]);

	const result = await runSdd(root, ["report", "--pr-summary"]);

	assert.equal(result.code, 0);
	assert.deepEqual(lastSection(result.stdout), [
		"### Oracle sensitivity checks",
		"",
		"- _No `sensitivity_checks` declared in scope._",
	]);
});

test("lint reports the same diagnostics with and without sensitivity_checks", async () => {
	// @covers sdd-cli:BEH-089
	const withChecks = await projectWith([WITH_TWO_CHECKS]);
	const withoutChecks = await projectWith([
		WITH_TWO_CHECKS.replace(
			[
				"  sensitivity_checks:",
				"    - the payment port is called twice",
				"    - the charge amount is doubled",
				"",
			].join("\n"),
			"",
		),
	]);

	const linted = await runSdd(withChecks, ["lint"]);
	const baseline = await runSdd(withoutChecks, ["lint"]);

	assert.equal(linted.code, baseline.code);
	assert.equal(linted.stdout, baseline.stdout);
});

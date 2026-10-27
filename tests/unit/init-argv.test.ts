import assert from "node:assert/strict";
import test from "node:test";
import { parseArgv } from "../../src/cliParse.js";
import { main } from "../../src/cli.js";

const TMP_CWD = "/nonexistent-cwd-for-init-argv-tests";

test("init with only --partition applies every documented default", () => {
	// @covers sdd-cli:CTR-033
	const parsed = parseArgv(["init", "--partition", "demo"]);

	assert.equal(parsed.mode, "command");
	assert.equal(parsed.subcommand, "init");
	assert.equal(parsed.format, "human");
	assert.deepEqual(parsed.command?.init, {
		partition: "demo",
		specFile: "spec/spec.md",
		discoveryScope: ["src", "tests", "package.json"],
		baselineVersion: undefined,
		testPaths: "tests/**/*.test.ts",
	});
});

test("init accepts each optional flag once", () => {
	// @covers sdd-cli:CTR-033
	const parsed = parseArgv([
		"init",
		"--partition",
		"bridge:commands",
		"--spec-file",
		"docs/spec.md",
		"--discovery-scope",
		"lib",
		"--baseline-version",
		"v1",
		"--test-paths",
		"test/**/*.spec.ts",
		"--format=json",
	]);

	assert.equal(parsed.format, "json");
	assert.deepEqual(parsed.command?.init, {
		partition: "bridge:commands",
		specFile: "docs/spec.md",
		discoveryScope: ["lib"],
		baselineVersion: "v1",
		testPaths: "test/**/*.spec.ts",
	});
});

test("init keeps repeated --discovery-scope values in argv order", () => {
	// @covers sdd-cli:CTR-033
	const parsed = parseArgv([
		"init",
		"--partition",
		"demo",
		"--discovery-scope",
		"b",
		"--discovery-scope",
		"a",
	]);

	assert.deepEqual(parsed.command?.init?.discoveryScope, ["b", "a"]);
});

test("init without --partition is an argv error", () => {
	// @covers sdd-cli:CTR-033
	const parsed = parseArgv(["init"]);

	assert.equal(parsed.mode, "error");
	assert.match(parsed.message ?? "", /--partition/);
});

test("init rejects an unknown flag", () => {
	// @covers sdd-cli:CTR-033
	const parsed = parseArgv(["init", "--partition", "demo", "--nope"]);

	assert.equal(parsed.mode, "error");
	assert.match(parsed.message ?? "", /unknown flag: --nope/);
});

test("init rejects a flag without its value", () => {
	// @covers sdd-cli:CTR-033
	const parsed = parseArgv(["init", "--partition", "demo", "--spec-file"]);

	assert.equal(parsed.mode, "error");
	assert.match(parsed.message ?? "", /missing value for --spec-file/);
});

test("init rejects --format=yaml", () => {
	// @covers sdd-cli:CTR-033
	const parsed = parseArgv(["init", "--partition", "demo", "--format=yaml"]);

	assert.equal(parsed.mode, "error");
	assert.match(parsed.message ?? "", /invalid format: yaml/);
});

test("init argv errors exit 2 with the init usage line on stderr", async () => {
	// @covers sdd-cli:BEH-083
	const result = await main(["init", "--partition", "demo", "--nope"], TMP_CWD);

	assert.equal(result.exitCode, 2);
	assert.match(result.stderr, /sdd init +--partition <name>/);
});

test("init --help prints subcommand help and exits zero", async () => {
	// @covers sdd-cli:BEH-008
	const result = await main(["init", "--help"], TMP_CWD);

	assert.equal(result.exitCode, 0);
	assert.match(result.stdout, /Usage: sdd init --partition <name>/);
});

test("top-level help lists the init subcommand", async () => {
	// @covers sdd-cli:BEH-008
	const result = await main(["--help"], TMP_CWD);

	assert.equal(result.exitCode, 0);
	assert.match(result.stdout, /sdd init +--partition <name>/);
});

import assert from "node:assert/strict";
import test from "node:test";
import { parseArgv } from "../../src/cliParse.js";

test("context <path> parses to a path query in human format", () => {
	// @covers sdd-cli:CTR-035
	const parsed = parseArgv(["context", "src/a.ts"]);

	assert.equal(parsed.mode, "command");
	assert.equal(parsed.subcommand, "context");
	assert.equal(parsed.format, "human");
	assert.deepEqual(parsed.command?.context, { kind: "path", path: "src/a.ts" });
});

test("context <path> accepts --format=json on either side of the path", () => {
	// @covers sdd-cli:CTR-035
	const before = parseArgv(["context", "--format=json", "src/a.ts"]);
	const after = parseArgv(["context", "src/a.ts", "--format=json"]);

	assert.equal(before.format, "json");
	assert.deepEqual(before.command?.context, { kind: "path", path: "src/a.ts" });
	assert.deepEqual(after, before);
});

test("context --dangling parses to a dangling query", () => {
	// @covers sdd-cli:CTR-035
	const parsed = parseArgv(["context", "--dangling", "--format=json"]);

	assert.equal(parsed.mode, "command");
	assert.equal(parsed.format, "json");
	assert.deepEqual(parsed.command?.context, { kind: "dangling" });
});

test("context with no argument is an argv error", () => {
	// @covers sdd-cli:CTR-035
	const parsed = parseArgv(["context"]);

	assert.equal(parsed.mode, "error");
});

test("context with two paths is an argv error", () => {
	// @covers sdd-cli:CTR-035
	const parsed = parseArgv(["context", "src/a.ts", "src/b.ts"]);

	assert.equal(parsed.mode, "error");
});

test("context with a path and --dangling is an argv error", () => {
	// @covers sdd-cli:CTR-035
	const parsed = parseArgv(["context", "--dangling", "src/a.ts"]);

	assert.equal(parsed.mode, "error");
});

test("context with an unknown flag is an argv error", () => {
	// @covers sdd-cli:CTR-035
	const parsed = parseArgv(["context", "src/a.ts", "--nope"]);

	assert.equal(parsed.mode, "error");
	assert.equal(parsed.message, "unknown flag: --nope");
});

test("context with --format=yaml is an argv error", () => {
	// @covers sdd-cli:CTR-035
	const parsed = parseArgv(["context", "--dangling", "--format=yaml"]);

	assert.equal(parsed.mode, "error");
	assert.equal(parsed.message, "invalid format: yaml");
});

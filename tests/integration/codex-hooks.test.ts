import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import test from "node:test";

const SDD_PROJECT = process.cwd();
const GUARD = join(SDD_PROJECT, "rules", "hooks", "sdd-spec-read-guard.sh");
const REMINDER = join(SDD_PROJECT, "rules", "hooks", "sdd-lint-reminder.sh");

interface HookRun {
	code: number;
	stdout: string;
}

function runHook(script: string, input: object): Promise<HookRun> {
	return new Promise((resolve) => {
		const child = execFile("bash", [script], (error, stdout) => {
			const code =
				error && typeof error.code === "number" ? error.code : error ? 1 : 0;
			resolve({ code, stdout });
		});
		child.stdin!.end(JSON.stringify(input));
	});
}

function shellCall(
	command: string | readonly string[],
	toolName = "Bash",
	cwd = SDD_PROJECT,
): object {
	return {
		hook_event_name: "PreToolUse",
		tool_name: toolName,
		cwd,
		tool_input: { command },
	};
}

function patchCall(patchLines: readonly string[], cwd = SDD_PROJECT): object {
	return {
		hook_event_name: "PreToolUse",
		tool_name: "apply_patch",
		cwd,
		tool_input: {
			command: ["*** Begin Patch", ...patchLines, "*** End Patch"].join("\n"),
		},
	};
}

interface HookOutput {
	hookSpecificOutput: {
		hookEventName: string;
		permissionDecision?: string;
		permissionDecisionReason?: string;
		additionalContext?: string;
	};
}

function decisionOf(run: HookRun): string | undefined {
	return (JSON.parse(run.stdout) as HookOutput).hookSpecificOutput
		.permissionDecision;
}

test("guard denies a Codex shell read of a spec file and names sdd record", async () => {
	// @covers sdd-cli:BEH-092
	// @covers sdd-cli:DLT-016
	const run = await runHook(GUARD, shellCall("cat spec/spec.md"));

	const output = (JSON.parse(run.stdout) as HookOutput).hookSpecificOutput;
	assert.equal(run.code, 0);
	assert.equal(output.permissionDecision, "deny");
	assert.match(output.permissionDecisionReason ?? "", /sdd record get/);
});

test("guard denies a reader wrapped in bash -lc with single quotes", async () => {
	// @covers sdd-cli:BEH-092
	const run = await runHook(
		GUARD,
		shellCall("bash -lc 'sed -n 1,40p spec/spec.md'"),
	);

	assert.equal(decisionOf(run), "deny");
});

test("guard denies a reader wrapped in /bin/zsh -lc with double quotes", async () => {
	// @covers sdd-cli:BEH-092
	const run = await runHook(
		GUARD,
		shellCall('/bin/zsh -lc "rg id: spec/spec.md"'),
	);

	assert.equal(decisionOf(run), "deny");
});

test("guard denies a reader given as an argv array", async () => {
	// @covers sdd-cli:BEH-092
	const run = await runHook(
		GUARD,
		shellCall(["bash", "-lc", "nl -ba spec/spec.md"]),
	);

	assert.equal(decisionOf(run), "deny");
});

test("guard denies a shell read under the exec_command tool name", async () => {
	// @covers sdd-cli:BEH-092
	const run = await runHook(
		GUARD,
		shellCall("cat spec/spec.md", "exec_command"),
	);

	assert.equal(decisionOf(run), "deny");
});

test("guard denies a shell read under the shell tool name", async () => {
	// @covers sdd-cli:BEH-092
	const run = await runHook(GUARD, shellCall("cat spec/spec.md", "shell"));

	assert.equal(decisionOf(run), "deny");
});

test("guard stays silent for an sdd record command", async () => {
	// @covers sdd-cli:BEH-092
	const run = await runHook(GUARD, shellCall("sdd record get sdd-cli:BEH-001"));

	assert.deepEqual(run, { code: 0, stdout: "" });
});

test("guard stays silent for a wrapped git command on a spec file", async () => {
	// @covers sdd-cli:BEH-092
	const run = await runHook(
		GUARD,
		shellCall("bash -lc 'git diff spec/spec.md'"),
	);

	assert.deepEqual(run, { code: 0, stdout: "" });
});

test("guard stays silent for a read of a source file", async () => {
	// @covers sdd-cli:BEH-092
	const run = await runHook(GUARD, shellCall("cat src/cli.ts"));

	assert.deepEqual(run, { code: 0, stdout: "" });
});

test("guard stays silent for an apply_patch that names a spec file", async () => {
	// @covers sdd-cli:BEH-092
	const run = await runHook(
		GUARD,
		patchCall(["*** Update File: spec/spec.md", "@@", "+cat spec/spec.md"]),
	);

	assert.deepEqual(run, { code: 0, stdout: "" });
});

test("guard stays silent for a shell read outside an SDD project", async () => {
	// @covers sdd-cli:BEH-092
	const run = await runHook(
		GUARD,
		shellCall("cat spec/spec.md", "Bash", tmpdir()),
	);

	assert.deepEqual(run, { code: 0, stdout: "" });
});

test("reminder names the spec file a Codex patch updates and carries no decision", async () => {
	// @covers sdd-cli:BEH-091
	// @covers sdd-cli:DLT-016
	const run = await runHook(
		REMINDER,
		patchCall(["*** Update File: spec/spec.md", "@@", "+line"]),
	);

	const output = (JSON.parse(run.stdout) as HookOutput).hookSpecificOutput;
	assert.equal(run.code, 0);
	assert.equal(output.hookEventName, "PreToolUse");
	assert.equal(output.permissionDecision, undefined);
	assert.equal(
		output.additionalContext,
		`Reminder: ${SDD_PROJECT}/spec/spec.md is a spec file in an SDD project (.sdd/config.json found). After this apply_patch completes, run \`sdd lint\` and do not proceed to Implement/Commit until exit 0. See @sdd/sdd-cli-usage.md for full phase-to-command mapping.`,
	);
});

test("reminder fires for a spec file a Codex patch adds", async () => {
	// @covers sdd-cli:BEH-091
	const run = await runHook(
		REMINDER,
		patchCall(["*** Add File: spec/extra.md", "+# extra"]),
	);

	assert.match(run.stdout, /spec\/extra\.md is a spec file/);
});

test("reminder fires for a spec file a Codex patch moves a file to", async () => {
	// @covers sdd-cli:BEH-091
	const run = await runHook(
		REMINDER,
		patchCall([
			"*** Update File: docs/old.md",
			"*** Move to: spec/moved.md",
			"@@",
			"+line",
		]),
	);

	assert.match(run.stdout, /spec\/moved\.md is a spec file/);
});

test("reminder fires for the spec file among several files of one patch", async () => {
	// @covers sdd-cli:BEH-091
	const run = await runHook(
		REMINDER,
		patchCall([
			"*** Add File: src/a.ts",
			"+export {};",
			"*** Update File: spec/spec.md",
			"@@",
			"+line",
		]),
	);

	assert.match(run.stdout, /spec\/spec\.md is a spec file/);
});

test("reminder fires for an absolute spec path in a patch header", async () => {
	// @covers sdd-cli:BEH-091
	const run = await runHook(
		REMINDER,
		patchCall(
			[`*** Update File: ${SDD_PROJECT}/spec/spec.md`, "@@", "+line"],
			tmpdir(),
		),
	);

	assert.match(run.stdout, /spec\/spec\.md is a spec file/);
});

test("reminder stays silent for a patch that touches no spec file", async () => {
	// @covers sdd-cli:BEH-091
	const run = await runHook(
		REMINDER,
		patchCall(["*** Update File: src/cli.ts", "@@", "+// spec/spec.md"]),
	);

	assert.deepEqual(run, { code: 0, stdout: "" });
});

test("reminder stays silent for a spec patch outside an SDD project", async () => {
	// @covers sdd-cli:BEH-091
	const run = await runHook(
		REMINDER,
		patchCall(["*** Update File: spec/spec.md", "@@", "+line"], tmpdir()),
	);

	assert.deepEqual(run, { code: 0, stdout: "" });
});

test("reminder keeps the Claude Edit output with the allow decision", async () => {
	// @covers sdd-cli:BEH-091
	const run = await runHook(REMINDER, {
		tool_name: "Edit",
		tool_input: { file_path: `${SDD_PROJECT}/spec/spec.md` },
	});

	assert.deepEqual(JSON.parse(run.stdout) as HookOutput, {
		hookSpecificOutput: {
			hookEventName: "PreToolUse",
			permissionDecision: "allow",
			additionalContext: `Reminder: ${SDD_PROJECT}/spec/spec.md is a spec file in an SDD project (.sdd/config.json found). After this Edit completes, run \`sdd lint\` and do not proceed to Implement/Commit until exit 0. See @sdd/sdd-cli-usage.md for full phase-to-command mapping.`,
		},
	});
});

test("reminder fires for a patch header that ends with a carriage return", async () => {
	// @covers sdd-cli:BEH-091
	const run = await runHook(REMINDER, {
		hook_event_name: "PreToolUse",
		tool_name: "apply_patch",
		cwd: SDD_PROJECT,
		tool_input: {
			command:
				"*** Begin Patch\r\n*** Update File: spec/spec.md\r\n@@\r\n+line\r\n*** End Patch",
		},
	});

	assert.match(run.stdout, /spec\/spec\.md is a spec file/);
});

test("reminder fires for a patch header with trailing spaces", async () => {
	// @covers sdd-cli:BEH-091
	const run = await runHook(
		REMINDER,
		patchCall(["*** Update File: spec/spec.md   ", "@@", "+line"]),
	);

	assert.match(run.stdout, /spec\/spec\.md is a spec file/);
});

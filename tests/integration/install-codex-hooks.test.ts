import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { runSdd } from "./_helpers.js";

const exec = promisify(execFile);

interface HooksFile {
	description?: string;
	hooks: Record<
		string,
		Array<{ matcher?: string; hooks: Array<{ type: string; command: string }> }>
	>;
}

async function tmpHome(): Promise<string> {
	return mkdtemp(join(tmpdir(), "sdd-install-codex-"));
}

async function hooksFile(root: string): Promise<HooksFile> {
	return JSON.parse(
		await readFile(join(root, ".codex/hooks.json"), "utf8"),
	) as HooksFile;
}

async function isExecutable(path: string): Promise<boolean> {
	return ((await stat(path)).mode & 0o111) !== 0;
}

test("install codex writes both hook scripts executable and registers them in a fresh hooks.json", async () => {
	// @covers sdd-cli:BEH-090
	// @covers sdd-cli:DLT-016
	const home = await tmpHome();

	const result = await runSdd(process.cwd(), ["install", "codex"], {
		env: { SDD_INSTALL_HOME: home },
	});

	assert.equal(result.code, 0);
	assert.equal(
		await isExecutable(join(home, ".codex/sdd/hooks/sdd-lint-reminder.sh")),
		true,
	);
	assert.equal(
		await isExecutable(join(home, ".codex/sdd/hooks/sdd-spec-read-guard.sh")),
		true,
	);
	assert.deepEqual(await hooksFile(home), {
		hooks: {
			PreToolUse: [
				{
					matcher: "Edit|Write",
					hooks: [
						{
							type: "command",
							command: `${home}/.codex/sdd/hooks/sdd-lint-reminder.sh`,
						},
					],
				},
				{
					matcher: "Read|Bash|Grep|Glob",
					hooks: [
						{
							type: "command",
							command: `${home}/.codex/sdd/hooks/sdd-spec-read-guard.sh`,
						},
					],
				},
			],
		},
	});
});

test("install codex keeps the unrelated hooks and keys of an existing hooks.json", async () => {
	// @covers sdd-cli:BEH-090
	const home = await tmpHome();
	await mkdir(join(home, ".codex"));
	await writeFile(
		join(home, ".codex/hooks.json"),
		JSON.stringify({
			description: "mine",
			hooks: {
				SessionStart: [
					{ matcher: "startup", hooks: [{ type: "command", command: "a.sh" }] },
				],
				PreToolUse: [{ hooks: [{ type: "command", command: "b.sh" }] }],
			},
		}),
	);

	await runSdd(process.cwd(), ["install", "codex"], {
		env: { SDD_INSTALL_HOME: home },
	});

	const installed = await hooksFile(home);
	assert.equal(installed.description, "mine");
	assert.deepEqual(installed.hooks.SessionStart, [
		{ matcher: "startup", hooks: [{ type: "command", command: "a.sh" }] },
	]);
	assert.deepEqual(
		installed.hooks.PreToolUse.map((entry) => entry.hooks[0].command),
		[
			"b.sh",
			`${home}/.codex/sdd/hooks/sdd-lint-reminder.sh`,
			`${home}/.codex/sdd/hooks/sdd-spec-read-guard.sh`,
		],
	);
});

test("install codex leaves hooks.json byte-identical on a second run", async () => {
	// @covers sdd-cli:BEH-090
	const home = await tmpHome();
	await runSdd(process.cwd(), ["install", "codex"], {
		env: { SDD_INSTALL_HOME: home },
	});
	const first = await readFile(join(home, ".codex/hooks.json"), "utf8");

	await runSdd(process.cwd(), ["install", "codex"], {
		env: { SDD_INSTALL_HOME: home },
	});

	assert.equal(await readFile(join(home, ".codex/hooks.json"), "utf8"), first);
});

test("install codex reports copy and merge_hook actions and no skipped hook", async () => {
	// @covers sdd-cli:BEH-090
	const home = await tmpHome();

	const result = await runSdd(
		process.cwd(),
		["install", "codex", "--format=json"],
		{ env: { SDD_INSTALL_HOME: home } },
	);

	const body = JSON.parse(result.stdout) as {
		actions: Array<{ kind: string; op: string; path: string }>;
	};
	assert.deepEqual(
		body.actions
			.filter((action) => action.kind === "hook")
			.map((action) => `${action.op} ${action.path}`),
		[
			"copy .codex/sdd/hooks/sdd-lint-reminder.sh",
			"merge_hook .codex/hooks.json",
			"copy .codex/sdd/hooks/sdd-spec-read-guard.sh",
			"merge_hook .codex/hooks.json",
		],
	);
});

test("install codex tells the user to trust the hooks through /hooks", async () => {
	// @covers sdd-cli:BEH-090
	const home = await tmpHome();

	const result = await runSdd(process.cwd(), ["install", "codex"], {
		env: { SDD_INSTALL_HOME: home },
	});

	assert.match(
		result.stdout.trimEnd().split("\n").at(-1) ?? "",
		/Codex runs a new or changed hook only after you trust it: open \/hooks in Codex/,
	);
});

test("install claude does not mention Codex hook trust", async () => {
	// @covers sdd-cli:BEH-090
	const home = await tmpHome();

	const result = await runSdd(process.cwd(), ["install", "claude"], {
		env: { SDD_INSTALL_HOME: home },
	});

	assert.doesNotMatch(result.stdout, /trust it/);
});

test("install codex --scope project points the hook commands at the repository top level", async () => {
	// @covers sdd-cli:BEH-090
	const repo = await tmpHome();
	await exec("git", ["init", "-b", "main"], { cwd: repo });

	const result = await runSdd(repo, ["install", "codex", "--scope", "project"]);

	assert.equal(result.code, 0);
	assert.deepEqual(
		(await hooksFile(repo)).hooks.PreToolUse.map(
			(entry) => entry.hooks[0].command,
		),
		[
			'"$(git rev-parse --show-toplevel)/.codex/sdd/hooks/sdd-lint-reminder.sh"',
			'"$(git rev-parse --show-toplevel)/.codex/sdd/hooks/sdd-spec-read-guard.sh"',
		],
	);
});

test("install codex --dry-run writes no hooks.json", async () => {
	// @covers sdd-cli:BEH-090
	const home = await tmpHome();

	const result = await runSdd(
		process.cwd(),
		["install", "codex", "--dry-run"],
		{
			env: { SDD_INSTALL_HOME: home },
		},
	);

	assert.equal(result.code, 0);
	await assert.rejects(stat(join(home, ".codex")), { code: "ENOENT" });
});

test("install codex fails before writing when hooks.json is not a JSON object", async () => {
	// @covers sdd-cli:BEH-090
	const home = await tmpHome();
	await mkdir(join(home, ".codex"));
	await writeFile(join(home, ".codex/hooks.json"), "[1, 2]");

	const result = await runSdd(process.cwd(), ["install", "codex"], {
		env: { SDD_INSTALL_HOME: home },
	});

	assert.equal(result.code, 1);
	assert.match(result.stderr, /hooks-config-invalid/);
	assert.equal(
		await readFile(join(home, ".codex/hooks.json"), "utf8"),
		"[1, 2]",
	);
	await assert.rejects(stat(join(home, ".codex/sdd")), { code: "ENOENT" });
});

test("install codex fails before writing when hooks.json holds a non-object hooks key", async () => {
	// @covers sdd-cli:BEH-090
	const home = await tmpHome();
	await mkdir(join(home, ".codex"));
	await writeFile(join(home, ".codex/hooks.json"), '{"hooks":"mine"}');

	const result = await runSdd(process.cwd(), ["install", "codex"], {
		env: { SDD_INSTALL_HOME: home },
	});

	assert.equal(result.code, 1);
	assert.match(result.stderr, /hooks-config-invalid/);
	assert.equal(
		await readFile(join(home, ".codex/hooks.json"), "utf8"),
		'{"hooks":"mine"}',
	);
});

test("install codex fails before writing when PreToolUse in hooks.json is not a list", async () => {
	// @covers sdd-cli:BEH-090
	const home = await tmpHome();
	await mkdir(join(home, ".codex"));
	await writeFile(
		join(home, ".codex/hooks.json"),
		'{"hooks":{"PreToolUse":{"custom":"entry"}}}',
	);

	const result = await runSdd(process.cwd(), ["install", "codex"], {
		env: { SDD_INSTALL_HOME: home },
	});

	assert.equal(result.code, 1);
	assert.match(result.stderr, /hooks-config-invalid/);
	assert.equal(
		await readFile(join(home, ".codex/hooks.json"), "utf8"),
		'{"hooks":{"PreToolUse":{"custom":"entry"}}}',
	);
});

test("install all leaves the claude config untouched when the codex hooks.json is invalid", async () => {
	// @covers sdd-cli:BEH-090
	const home = await tmpHome();
	await mkdir(join(home, ".codex"));
	await writeFile(join(home, ".codex/hooks.json"), "[1, 2]");

	const result = await runSdd(process.cwd(), ["install", "all"], {
		env: { SDD_INSTALL_HOME: home },
	});

	assert.equal(result.code, 1);
	await assert.rejects(stat(join(home, ".claude")), { code: "ENOENT" });
});

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	realpath,
	stat,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import test from "node:test";
import { configFromJson } from "../../src/shared/domain/Config.js";
import { lintRecordsFromMarkdown } from "../../src/shared/domain/SpecRecord.js";
import { commit, git, runSdd } from "./_helpers.js";

interface InitEnvelope {
	format_version: number;
	ok: boolean;
	config_path: string;
	spec_path: string;
	partition: string;
	baseline_id: string;
}

interface FailureEnvelope {
	format_version: number;
	ok: boolean;
	reason: string;
	path: string | null;
	detail: string;
}

async function emptyRepo(): Promise<string> {
	const root = await mkdtemp(join(tmpdir(), "sdd-init-"));
	await git(root, ["init", "-b", "main"]);
	return root;
}

async function repoWithCommit(): Promise<string> {
	const root = await emptyRepo();
	await mkdir(join(root, "src"));
	await writeFile(join(root, "src", "a.ts"), "export const a = 1;\n");
	await writeFile(join(root, "package.json"), "{}\n");
	await git(root, ["add", "."]);
	await commit(root, "initial");
	return root;
}

async function headSha(root: string): Promise<string> {
	const head = await readFile(join(root, ".git", "HEAD"), "utf8");
	const ref = head.trim().replace(/^ref: /, "");
	return (await readFile(join(root, ".git", ref), "utf8")).trim();
}

async function exists(path: string): Promise<boolean> {
	try {
		await stat(path);
		return true;
	} catch {
		return false;
	}
}

async function treeDigest(root: string): Promise<Map<string, string>> {
	const out = new Map<string, string>();
	const stack = [root];
	while (stack.length > 0) {
		const dir = stack.pop();
		if (dir === undefined) {
			break;
		}
		for (const entry of await readdir(dir, { withFileTypes: true })) {
			const abs = join(dir, entry.name);
			if (entry.isDirectory()) {
				stack.push(abs);
				continue;
			}
			const digest = createHash("sha256")
				.update(await readFile(abs))
				.digest("hex");
			out.set(relative(root, abs), digest);
		}
	}
	return out;
}

function addedPaths(
	before: Map<string, string>,
	after: Map<string, string>,
): string[] {
	return [...after.keys()].filter((path) => !before.has(path)).sort();
}

function changedPaths(
	before: Map<string, string>,
	after: Map<string, string>,
): string[] {
	return [...before.keys()]
		.filter((path) => after.get(path) !== before.get(path))
		.sort();
}

test("sdd init scaffolds a config that parses via CTR-003 and reports the CTR-034 envelope", async () => {
	// @covers sdd-cli:BEH-081
	// @covers sdd-cli:CTR-034
	const root = await repoWithCommit();

	const result = await runSdd(root, [
		"init",
		"--partition",
		"demo",
		"--format=json",
	]);

	assert.equal(result.code, 0, result.stderr);
	const body = JSON.parse(result.stdout) as InitEnvelope;
	assert.deepEqual(body, {
		format_version: 1,
		ok: true,
		config_path: ".sdd/config.json",
		spec_path: "spec/spec.md",
		partition: "demo",
		baseline_id: "demo:BL-001",
	});
	const config = configFromJson(
		JSON.parse(await readFile(join(root, ".sdd", "config.json"), "utf8")),
		".sdd/config.json",
	);
	assert.equal(config.baselineId, "demo:BL-001");
	assert.deepEqual(config.discoveryScope, ["src", "tests", "package.json"]);
	assert.deepEqual(
		config.partitions.map((p) => p.name),
		["demo"],
	);
});

test("sdd init records the same freshness token sdd token computes and HEAD as baseline sha", async () => {
	// @covers sdd-cli:BEH-081
	const root = await repoWithCommit();

	await runSdd(root, ["init", "--partition", "demo"]);

	const tokenResult = await runSdd(root, ["token", "--format=json"]);
	const tokenBody = JSON.parse(tokenResult.stdout) as { token: string };
	const spec = await readFile(join(root, "spec", "spec.md"), "utf8");
	const baseline = lintRecordsFromMarkdown("spec/spec.md", spec).find(
		(r) => r.id === "demo:BL-001",
	);
	assert.ok(baseline);
	assert.equal(baseline.template, "BrownfieldBaseline");
	assert.equal(baseline.lifecycleStatus, "proposed");
	assert.equal(baseline.parsed.freshness_token, tokenBody.token);
	assert.equal(baseline.parsed.baseline_commit_sha, await headSha(root));
});

test("sdd init output passes sdd lint in the initialised repo", async () => {
	// @covers sdd-cli:BEH-081
	const root = await repoWithCommit();

	await runSdd(root, ["init", "--partition", "demo"]);

	const lint = await runSdd(root, ["lint", "--format=json"]);
	assert.equal(lint.code, 0, lint.stdout);
	const partition = lintRecordsFromMarkdown(
		"spec/spec.md",
		await readFile(join(root, "spec", "spec.md"), "utf8"),
	).find((r) => r.id === "demo");
	assert.equal(partition?.template, "Partition");
});

test("sdd init with two --discovery-scope values writes both, in order, to config and baseline", async () => {
	// @covers sdd-cli:BEH-081
	const root = await repoWithCommit();

	const result = await runSdd(root, [
		"init",
		"--partition",
		"demo",
		"--discovery-scope",
		"package.json",
		"--discovery-scope",
		"src",
	]);

	assert.equal(result.code, 0, result.stderr);
	const config = configFromJson(
		JSON.parse(await readFile(join(root, ".sdd", "config.json"), "utf8")),
		".sdd/config.json",
	);
	assert.deepEqual(config.discoveryScope, ["package.json", "src"]);
	const baseline = lintRecordsFromMarkdown(
		"spec/spec.md",
		await readFile(join(root, "spec", "spec.md"), "utf8"),
	).find((r) => r.id === "demo:BL-001");
	assert.deepEqual(baseline?.parsed.discovery_scope, ["package.json", "src"]);
});

test("sdd init in a repo with no commits writes the zero placeholders and exits 0", async () => {
	// @covers sdd-cli:BEH-081
	const root = await emptyRepo();

	const result = await runSdd(root, ["init", "--partition", "demo"]);

	assert.equal(result.code, 0, result.stderr);
	const baseline = lintRecordsFromMarkdown(
		"spec/spec.md",
		await readFile(join(root, "spec", "spec.md"), "utf8"),
	).find((r) => r.id === "demo:BL-001");
	assert.equal(baseline?.parsed.baseline_commit_sha, "0".repeat(40));
	assert.equal(baseline?.parsed.freshness_token, "0".repeat(64));
});

test("sdd init --spec-file creates the parent directory and points the config at it", async () => {
	// @covers sdd-cli:BEH-081
	const root = await repoWithCommit();

	const result = await runSdd(root, [
		"init",
		"--partition",
		"demo",
		"--spec-file",
		"docs/sdd/spec.md",
		"--format=json",
	]);

	assert.equal(result.code, 0, result.stderr);
	const body = JSON.parse(result.stdout) as InitEnvelope;
	assert.equal(body.spec_path, "docs/sdd/spec.md");
	assert.ok(await exists(join(root, "docs", "sdd", "spec.md")));
	const config = configFromJson(
		JSON.parse(await readFile(join(root, ".sdd", "config.json"), "utf8")),
		".sdd/config.json",
	);
	assert.equal(config.specFile, "docs/sdd/spec.md");
	assert.deepEqual(config.lint.specFiles, ["docs/sdd/spec.md"]);
});

test("sdd init human format prints the four facts one per line", async () => {
	// @covers sdd-cli:BEH-081
	const root = await repoWithCommit();

	const result = await runSdd(root, ["init", "--partition", "demo"]);

	assert.equal(result.code, 0, result.stderr);
	assert.match(result.stdout, /^ {2}config_path: \.sdd\/config\.json$/m);
	assert.match(result.stdout, /^ {2}spec_path: spec\/spec\.md$/m);
	assert.match(result.stdout, /^ {2}partition: demo$/m);
	assert.match(result.stdout, /^ {2}baseline_id: demo:BL-001$/m);
});

test("sdd init adds exactly the two declared files and touches nothing else", async () => {
	// @covers sdd-cli:DLT-012
	// @covers sdd-cli:POL-005
	// @covers sdd-cli:BEH-081
	const root = await repoWithCommit();
	const before = await treeDigest(root);

	await runSdd(root, ["init", "--partition", "demo"]);

	const after = await treeDigest(root);
	assert.deepEqual(addedPaths(before, after), [
		".sdd/config.json",
		"spec/spec.md",
	]);
	assert.deepEqual(changedPaths(before, after), []);
});

test("sdd init refuses a second run with already-initialised and leaves both files intact", async () => {
	// @covers sdd-cli:BEH-082
	// @covers sdd-cli:POL-005
	// @covers sdd-cli:CTR-034
	const root = await repoWithCommit();
	await runSdd(root, ["init", "--partition", "demo"]);
	const before = await treeDigest(root);

	const result = await runSdd(root, [
		"init",
		"--partition",
		"other",
		"--format=json",
	]);

	assert.equal(result.code, 1);
	const body = JSON.parse(result.stdout) as FailureEnvelope;
	assert.equal(body.ok, false);
	assert.equal(body.reason, "already-initialised");
	assert.equal(body.path, join(await realpath(root), ".sdd", "config.json"));
	assert.deepEqual(await treeDigest(root), before);
});

test("sdd init refuses when the spec file exists without a config", async () => {
	// @covers sdd-cli:BEH-082
	const root = await repoWithCommit();
	await mkdir(join(root, "spec"));
	await writeFile(join(root, "spec", "spec.md"), "# hand-written\n");

	const result = await runSdd(root, ["init", "--partition", "demo"]);

	assert.equal(result.code, 1);
	assert.match(result.stderr, /already-initialised/);
	assert.equal(await exists(join(root, ".sdd", "config.json")), false);
	assert.equal(
		await readFile(join(root, "spec", "spec.md"), "utf8"),
		"# hand-written\n",
	);
});

test("sdd init rejects an uppercase partition name with invalid-partition-name and exit 2", async () => {
	// @covers sdd-cli:BEH-083
	// @covers sdd-cli:CTR-034
	const root = await repoWithCommit();

	const result = await runSdd(root, [
		"init",
		"--partition",
		"Demo",
		"--format=json",
	]);

	assert.equal(result.code, 2);
	const body = JSON.parse(result.stdout) as FailureEnvelope;
	assert.equal(body.reason, "invalid-partition-name");
	assert.equal(await exists(join(root, ".sdd")), false);
	assert.equal(await exists(join(root, "spec")), false);
});

test("sdd init rejects an underscore partition name on stderr and writes nothing", async () => {
	// @covers sdd-cli:BEH-083
	const root = await repoWithCommit();

	const result = await runSdd(root, ["init", "--partition", "demo_x"]);

	assert.equal(result.code, 2);
	assert.match(result.stderr, /invalid-partition-name/);
	assert.equal(await exists(join(root, ".sdd")), false);
});

test("sdd init accepts a multi-segment partition name", async () => {
	// @covers sdd-cli:BEH-083
	const root = await repoWithCommit();

	const result = await runSdd(root, [
		"init",
		"--partition",
		"bridge:commands",
		"--format=json",
	]);

	assert.equal(result.code, 0, result.stderr);
	const body = JSON.parse(result.stdout) as InitEnvelope;
	assert.equal(body.baseline_id, "bridge:commands:BL-001");
});

test("sdd init outside a git working tree exits 3 with not-a-git-repo and writes nothing", async () => {
	// @covers sdd-cli:BEH-084
	// @covers sdd-cli:CTR-034
	const root = await mkdtemp(join(tmpdir(), "sdd-init-nogit-"));

	const result = await runSdd(root, [
		"init",
		"--partition",
		"demo",
		"--format=json",
	]);

	assert.equal(result.code, 3);
	const body = JSON.parse(result.stdout) as FailureEnvelope;
	assert.equal(body.reason, "not-a-git-repo");
	assert.equal(await exists(join(root, ".sdd")), false);
	assert.equal(await exists(join(root, "spec")), false);
});

import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { runSdd } from "./_helpers.js";

function record(lines: readonly string[]): string {
	return ["```yaml", "---", ...lines, "---", "```", ""].join("\n");
}

const BEHAVIOR_ONE = record([
	"id: fixture:BEH-001",
	"type: Behavior",
	"lifecycle:",
	"  status: approved",
	"title: first behavior",
]);

const INVARIANT = record([
	"id: fixture:INV-001",
	"type: Invariant",
	"lifecycle:",
	"  status: proposed",
	"never: nothing happens",
]);

const BEHAVIOR_TWO = record([
	"id: fixture:BEH-002",
	"type: Behavior",
	"lifecycle:",
	"  status: draft",
	"title: second behavior",
]);

const BINDING_OF_FILE = record([
	"id: fixture:IMP-001",
	"type: ImplementationBinding",
	"target_ids:",
	"  - fixture:BEH-002",
	"  - fixture:BEH-001",
	"binding:",
	"  entry: src/a.ts",
]);

const BINDING_OF_DIRECTORY = record([
	"id: fixture:IMP-002",
	"type: ImplementationBinding",
	"target_ids:",
	"  - fixture:BEH-404",
	"  - fixture:BEH-002",
	"  - fixture:INV-001",
	"binding:",
	"  slice:",
	"    root: src",
	"  neighbour: lib/rec",
]);

const BINDING_WITHOUT_PATHS = record([
	"id: fixture:IMP-003",
	"type: ImplementationBinding",
	"target_ids:",
	"  - fixture:BEH-001",
	"binding: {}",
]);

const SPEC_WITH_BINDINGS = [
	"# fixture",
	"",
	BEHAVIOR_ONE,
	INVARIANT,
	BEHAVIOR_TWO,
	BINDING_OF_FILE,
	BINDING_OF_DIRECTORY,
].join("\n");

async function projectWith(spec: string): Promise<string> {
	const root = await mkdtemp(join(tmpdir(), "sdd-context-"));
	await mkdir(join(root, ".sdd"));
	await mkdir(join(root, "spec"));
	await mkdir(join(root, "src"));
	await mkdir(join(root, "lib", "rec"), { recursive: true });
	await writeFile(
		join(root, ".sdd", "config.json"),
		JSON.stringify({
			spec_file: "spec/spec.md",
			baseline_id: "fixture:BL-001",
			discovery_scope: ["src"],
			mechanism: "git_tree_hash_v1",
		}),
	);
	await writeFile(join(root, "spec", "spec.md"), spec);
	await writeFile(join(root, "src", "a.ts"), "export const a = 1;\n");
	return root;
}

interface PathBody {
	format_version: number;
	path: string;
	binding_state: string;
	records: Array<{
		id: string;
		type: string | null;
		status: string | null;
		title: string | null;
		bound_by: string[];
	}>;
}

interface DanglingBody {
	format_version: number;
	dangling_count: number;
	dangling: Array<{ binding_id: string; path: string }>;
}

test("context lists the records bound to a file through its own and its directory's bindings", async () => {
	// @covers sdd-cli:DLT-014
	// @covers sdd-cli:BEH-085
	// @covers sdd-cli:CTR-036
	const root = await projectWith(SPEC_WITH_BINDINGS);

	const result = await runSdd(root, ["context", "src/a.ts", "--format=json"]);

	assert.equal(result.code, 0);
	assert.deepEqual(JSON.parse(result.stdout) as PathBody, {
		format_version: 1,
		path: "src/a.ts",
		binding_state: "bound",
		records: [
			{
				id: "fixture:BEH-001",
				type: "Behavior",
				status: "approved",
				title: "first behavior",
				bound_by: ["fixture:IMP-001"],
			},
			{
				id: "fixture:INV-001",
				type: "Invariant",
				status: "proposed",
				title: null,
				bound_by: ["fixture:IMP-002"],
			},
			{
				id: "fixture:BEH-002",
				type: "Behavior",
				status: "draft",
				title: "second behavior",
				bound_by: ["fixture:IMP-001", "fixture:IMP-002"],
			},
			{
				id: "fixture:BEH-404",
				type: null,
				status: null,
				title: null,
				bound_by: ["fixture:IMP-002"],
			},
		],
	});
});

test("context lists only the directory binding for a file that does not exist under a bound directory", async () => {
	// @covers sdd-cli:BEH-085
	const root = await projectWith(SPEC_WITH_BINDINGS);

	const result = await runSdd(root, [
		"context",
		"src/new/b.ts",
		"--format=json",
	]);

	const body = JSON.parse(result.stdout) as PathBody;
	assert.equal(result.code, 0);
	assert.equal(body.binding_state, "bound");
	assert.deepEqual(
		body.records.map((row) => row.id),
		["fixture:INV-001", "fixture:BEH-002", "fixture:BEH-404"],
	);
});

test("context reads a ./-prefixed path as the same project path", async () => {
	// @covers sdd-cli:BEH-085
	const root = await projectWith(SPEC_WITH_BINDINGS);

	const result = await runSdd(root, ["context", "./src/a.ts", "--format=json"]);

	const body = JSON.parse(result.stdout) as PathBody;
	assert.equal(body.path, "src/a.ts");
	assert.equal(body.records.length, 4);
});

test("context reads an absolute path under cwd as a project path", async () => {
	// @covers sdd-cli:BEH-085
	const root = await projectWith(SPEC_WITH_BINDINGS);

	const result = await runSdd(root, [
		"context",
		join(root, "src", "a.ts"),
		"--format=json",
	]);

	const body = JSON.parse(result.stdout) as PathBody;
	assert.equal(body.path, "src/a.ts");
	assert.equal(body.records.length, 4);
});

test("context prints one line per bound record with its bindings in human format", async () => {
	// @covers sdd-cli:BEH-085
	const root = await projectWith(SPEC_WITH_BINDINGS);

	const result = await runSdd(root, ["context", "src/a.ts"]);

	assert.equal(result.code, 0);
	assert.deepEqual(result.stdout.split("\n"), [
		"fixture:BEH-001  Behavior   approved  first behavior  [fixture:IMP-001]",
		"fixture:INV-001  Invariant  proposed  [fixture:IMP-002]",
		"fixture:BEH-002  Behavior   draft     second behavior  [fixture:IMP-001, fixture:IMP-002]",
		"fixture:BEH-404  —          —         [fixture:IMP-002]",
		"",
	]);
});

test("context does not match a sibling that only shares a name prefix with a bound path", async () => {
	// @covers sdd-cli:BEH-085
	// @covers sdd-cli:BEH-086
	const root = await projectWith(SPEC_WITH_BINDINGS);

	const result = await runSdd(root, [
		"context",
		"lib/records.ts",
		"--format=json",
	]);

	assert.equal(result.code, 0);
	assert.deepEqual(JSON.parse(result.stdout) as PathBody, {
		format_version: 1,
		path: "lib/records.ts",
		binding_state: "unbound",
		records: [],
	});
});

test("context names an unbound path in human format", async () => {
	// @covers sdd-cli:BEH-086
	const root = await projectWith(SPEC_WITH_BINDINGS);

	const result = await runSdd(root, ["context", "docs/x.md"]);

	assert.equal(result.code, 0);
	assert.equal(result.stdout, "no binding covers docs/x.md\n");
});

test("context reports no_bindings for a spec without binding records", async () => {
	// @covers sdd-cli:BEH-086
	// @covers sdd-cli:CTR-036
	const root = await projectWith(["# fixture", "", BEHAVIOR_ONE].join("\n"));

	const result = await runSdd(root, ["context", "src/a.ts", "--format=json"]);

	assert.equal(result.code, 0);
	assert.deepEqual(JSON.parse(result.stdout) as PathBody, {
		format_version: 1,
		path: "src/a.ts",
		binding_state: "no_bindings",
		records: [],
	});
});

test("context reports no_bindings when binding records carry no path", async () => {
	// @covers sdd-cli:BEH-086
	const root = await projectWith(
		["# fixture", "", BEHAVIOR_ONE, BINDING_WITHOUT_PATHS].join("\n"),
	);

	const result = await runSdd(root, ["context", "src/a.ts"]);

	assert.equal(result.code, 0);
	assert.equal(result.stdout, "the spec declares no bindings\n");
});

test("context --dangling exits 0 with an empty list when every bound path exists", async () => {
	// @covers sdd-cli:BEH-087
	// @covers sdd-cli:CTR-036
	const root = await projectWith(SPEC_WITH_BINDINGS);

	const result = await runSdd(root, ["context", "--dangling", "--format=json"]);

	assert.equal(result.code, 0);
	assert.deepEqual(JSON.parse(result.stdout) as DanglingBody, {
		format_version: 1,
		dangling_count: 0,
		dangling: [],
	});
});

test("context --dangling exits 1 and lists bound paths missing from the working tree", async () => {
	// @covers sdd-cli:BEH-087
	// @covers sdd-cli:CTR-036
	const root = await projectWith(
		[
			SPEC_WITH_BINDINGS,
			record([
				"id: fixture:IMP-004",
				"type: ImplementationBinding",
				"target_ids:",
				"  - fixture:BEH-001",
				"binding:",
				"  kept: src/a.ts",
				"  file: src/gone.ts",
				"  directory: gone/dir",
			]),
		].join("\n"),
	);

	const result = await runSdd(root, ["context", "--dangling", "--format=json"]);

	assert.equal(result.code, 1);
	assert.deepEqual(JSON.parse(result.stdout) as DanglingBody, {
		format_version: 1,
		dangling_count: 2,
		dangling: [
			{ binding_id: "fixture:IMP-004", path: "src/gone.ts" },
			{ binding_id: "fixture:IMP-004", path: "gone/dir" },
		],
	});
});

test("context --dangling prints one line per missing bound path in human format", async () => {
	// @covers sdd-cli:BEH-087
	const root = await projectWith(
		[
			"# fixture",
			"",
			record([
				"id: fixture:IMP-001",
				"type: ImplementationBinding",
				"target_ids:",
				"  - fixture:BEH-001",
				"binding:",
				"  file: src/gone.ts",
			]),
		].join("\n"),
	);

	const result = await runSdd(root, ["context", "--dangling"]);

	assert.equal(result.code, 1);
	assert.equal(result.stdout, "fixture:IMP-001  src/gone.ts\n");
});

test("context without a path or --dangling exits 2 with the usage line", async () => {
	// @covers sdd-cli:BEH-088
	const root = await projectWith(SPEC_WITH_BINDINGS);

	const result = await runSdd(root, ["context"]);

	assert.equal(result.code, 2);
	assert.match(result.stderr, /Usage: sdd context/);
});

test("context with two paths exits 2", async () => {
	// @covers sdd-cli:BEH-088
	const root = await projectWith(SPEC_WITH_BINDINGS);

	const result = await runSdd(root, ["context", "src/a.ts", "src/b.ts"]);

	assert.equal(result.code, 2);
	assert.match(result.stderr, /Usage: sdd context/);
});

test("context with a path and --dangling exits 2", async () => {
	// @covers sdd-cli:BEH-088
	const root = await projectWith(SPEC_WITH_BINDINGS);

	const result = await runSdd(root, ["context", "src/a.ts", "--dangling"]);

	assert.equal(result.code, 2);
	assert.match(result.stderr, /Usage: sdd context/);
});

test("context with an unknown flag exits 2", async () => {
	// @covers sdd-cli:BEH-088
	const root = await projectWith(SPEC_WITH_BINDINGS);

	const result = await runSdd(root, ["context", "src/a.ts", "--nope"]);

	assert.equal(result.code, 2);
	assert.match(result.stderr, /Usage: sdd context/);
});

test("context with --format=yaml exits 2", async () => {
	// @covers sdd-cli:BEH-088
	const root = await projectWith(SPEC_WITH_BINDINGS);

	const result = await runSdd(root, ["context", "src/a.ts", "--format=yaml"]);

	assert.equal(result.code, 2);
	assert.match(result.stderr, /Usage: sdd context/);
});

test("context rejects a relative path that escapes cwd with path-outside-project", async () => {
	// @covers sdd-cli:BEH-088
	const root = await projectWith(SPEC_WITH_BINDINGS);

	const result = await runSdd(root, [
		"context",
		"src/../../x",
		"--format=json",
	]);

	const body = JSON.parse(result.stdout) as { ok: boolean; reason: string };
	assert.equal(result.code, 2);
	assert.equal(body.ok, false);
	assert.equal(body.reason, "path-outside-project");
});

test("context rejects an absolute path outside cwd with path-outside-project", async () => {
	// @covers sdd-cli:BEH-088
	const root = await projectWith(SPEC_WITH_BINDINGS);

	const result = await runSdd(root, ["context", `${root}-other/a.ts`]);

	assert.equal(result.code, 2);
	assert.match(result.stderr, /path-outside-project/);
});

test("context accepts a project directory whose name starts with two dots", async () => {
	// @covers sdd-cli:BEH-085
	const root = await projectWith(SPEC_WITH_BINDINGS);

	const result = await runSdd(root, [
		"context",
		"..cache/a.ts",
		"--format=json",
	]);

	const body = JSON.parse(result.stdout) as PathBody;
	assert.equal(result.code, 0);
	assert.equal(body.path, "..cache/a.ts");
	assert.equal(body.binding_state, "unbound");
});

test("context --dangling lists a bound path that exists only outside the project", async () => {
	// @covers sdd-cli:BEH-087
	const parent = await mkdtemp(join(tmpdir(), "sdd-context-parent-"));
	const root = join(parent, "project");
	await mkdir(join(root, ".sdd"), { recursive: true });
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
	await writeFile(join(parent, "shared.ts"), "export const shared = 1;\n");
	await writeFile(
		join(root, "spec", "spec.md"),
		[
			"# fixture",
			"",
			record([
				"id: fixture:IMP-001",
				"type: ImplementationBinding",
				"target_ids:",
				"  - fixture:BEH-001",
				"binding:",
				"  outside: ../shared.ts",
			]),
		].join("\n"),
	);

	const result = await runSdd(root, ["context", "--dangling", "--format=json"]);

	assert.equal(result.code, 1);
	assert.deepEqual(JSON.parse(result.stdout) as DanglingBody, {
		format_version: 1,
		dangling_count: 1,
		dangling: [{ binding_id: "fixture:IMP-001", path: "../shared.ts" }],
	});
});

import { CliFailure, configFailure } from "../../../shared/domain/Errors.js";
import { PARTITION_NAME_RE } from "../../../shared/domain/PartitionGrammar.js";
import { token } from "../../../shared/domain/Token.js";
import { isPartitionName, type InitRequest } from "../domain/InitRequest.js";
import {
	baselineId,
	CONFIG_RELATIVE_PATH,
	initConfigText,
	initSpecText,
	UNBORN_COMMIT_SHA,
	UNBORN_FRESHNESS_TOKEN,
	type InitScaffoldInput,
} from "../domain/InitScaffold.js";
import type { InitClock } from "../ports/outbound/InitClock.js";
import type { InitFileSystem } from "../ports/outbound/InitFileSystem.js";
import type { InitGitPort } from "../ports/outbound/InitGitPort.js";

export interface InitPorts {
	fs: InitFileSystem;
	git: InitGitPort;
	clock: InitClock;
}

export interface InitResult {
	configPath: string;
	specPath: string;
	partition: string;
	baselineId: string;
}

interface HeadFacts {
	commitSha: string;
	freshnessToken: string;
}

export async function initProject(
	cwd: string,
	request: InitRequest,
	ports: InitPorts,
): Promise<InitResult> {
	if (!isPartitionName(request.partition)) {
		throw configFailure(
			"invalid-partition-name",
			`partition name "${request.partition}" must match ${PARTITION_NAME_RE.toString()}`,
		);
	}
	const repoRoot = await ports.git.repoRoot(cwd);
	await assertNotInitialised(repoRoot, request.specFile, ports.fs);

	const head = await headFacts(repoRoot, request.discoveryScope, ports.git);
	const calendarDate = ports.clock.calendarDate();
	const input: InitScaffoldInput = {
		partition: request.partition,
		specFile: request.specFile,
		discoveryScope: request.discoveryScope,
		baselineVersion: request.baselineVersion ?? `init-${calendarDate}`,
		testPaths: request.testPaths,
		calendarDate,
		commitSha: head.commitSha,
		freshnessToken: head.freshnessToken,
	};

	await ports.fs.createFile(repoRoot, request.specFile, initSpecText(input));
	await ports.fs.createFile(
		repoRoot,
		CONFIG_RELATIVE_PATH,
		initConfigText(input),
	);
	return {
		configPath: CONFIG_RELATIVE_PATH,
		specPath: request.specFile,
		partition: request.partition,
		baselineId: baselineId(request.partition),
	};
}

async function assertNotInitialised(
	repoRoot: string,
	specFile: string,
	fs: InitFileSystem,
): Promise<void> {
	for (const relativePath of [CONFIG_RELATIVE_PATH, specFile]) {
		const existing = await fs.existingPath(repoRoot, relativePath);
		if (existing !== null) {
			throw new CliFailure(
				1,
				"already-initialised",
				`${relativePath} already exists; sdd init never overwrites it`,
				undefined,
				existing,
			);
		}
	}
}

async function headFacts(
	repoRoot: string,
	scope: readonly string[],
	git: InitGitPort,
): Promise<HeadFacts> {
	let commitSha: string;
	try {
		commitSha = await git.headSha(repoRoot);
	} catch (error) {
		if (isUnbornHead(error)) {
			return {
				commitSha: UNBORN_COMMIT_SHA,
				freshnessToken: UNBORN_FRESHNESS_TOKEN,
			};
		}
		throw error;
	}
	return {
		commitSha,
		freshnessToken: token(await git.treeBytes(repoRoot, scope)),
	};
}

function isUnbornHead(error: unknown): boolean {
	return error instanceof CliFailure && error.reason === "head-unborn";
}

import {
	buildPlan,
	CODEX_HOOKS_REL,
	homePath,
	installLayout,
	type ExistingTargetFiles,
	type PlannedWrite,
} from "../domain/InstallPlan.js";
import type { InstallAction, InstallOutcome } from "../domain/InstallResult.js";
import {
	agentsFor,
	type AgentTarget,
	type InstallScope,
	type InstallTarget,
} from "../domain/InstallTarget.js";
import { ManifestError, parseManifest } from "../domain/RuleManifest.js";
import { HooksConfigError } from "../domain/SettingsMerge.js";
import type { InstallSource } from "../ports/outbound/InstallSource.js";
import type { InstallTargetFs } from "../ports/outbound/InstallTargetFs.js";

export type { InstallAction, InstallOutcome };

export interface InstallPorts {
	source: InstallSource;
	fs: InstallTargetFs;
}

export async function installRules(
	target: InstallTarget,
	dryRun: boolean,
	ports: InstallPorts,
	scope: InstallScope = "user",
): Promise<InstallOutcome> {
	const manifestText = await ports.source.manifestText();
	if (manifestText === null) {
		return {
			ok: false,
			exitCode: 1,
			reason: "manifest-missing",
			message: "packaged rules/manifest.json was not found",
		};
	}

	let manifest;
	try {
		manifest = parseManifest(manifestText);
	} catch (error) {
		if (error instanceof ManifestError) {
			return {
				ok: false,
				exitCode: 1,
				reason: "manifest-invalid",
				message: error.message,
			};
		}
		throw error;
	}

	const agents = agentsFor(target);
	const sources = new Map<string, string>();
	for (const artifact of manifest.artifacts) {
		if (
			!artifact.targets.some((t) => agents.includes(t)) ||
			sources.has(artifact.source)
		) {
			continue;
		}
		const content = await ports.source.readArtifact(artifact.source);
		if (content === null) {
			return {
				ok: false,
				exitCode: 1,
				reason: "artifact-missing",
				message: `packaged rule file was not found: ${artifact.source}`,
			};
		}
		sources.set(artifact.source, content);
	}

	const home =
		scope === "project" ? ports.fs.projectRoot() : ports.fs.homeRoot();
	const writes: PlannedWrite[] = [];
	const actions: InstallAction[] = [];
	try {
		for (const agent of agents) {
			const existing = await existingTargetFiles(agent, home, scope, ports.fs);
			const plan = buildPlan(manifest, agent, sources, existing, home, scope);
			writes.push(...plan.writes);
			actions.push(...plan.actions);
		}
	} catch (error) {
		if (error instanceof HooksConfigError) {
			return {
				ok: false,
				exitCode: 1,
				reason: "hooks-config-invalid",
				message: error.message,
			};
		}
		throw error;
	}

	if (!dryRun) {
		for (const write of writes) {
			await ports.fs.writeText(write.absPath, write.content, write.executable);
		}
	}

	return { ok: true, dryRun, scope, targets: [...agents], actions };
}

async function existingTargetFiles(
	agent: AgentTarget,
	home: string,
	scope: InstallScope,
	fs: InstallTargetFs,
): Promise<ExistingTargetFiles> {
	const layout = installLayout(scope);
	const read = (relPath: string): Promise<string | null> =>
		fs.readText(homePath(home, relPath));
	if (agent === "claude") {
		return {
			claudeMd: await read(layout.claudeMemoryRel),
			settingsJson: await read(".claude/settings.json"),
			agentsMd: null,
			codexHooksJson: null,
		};
	}
	return {
		claudeMd: null,
		settingsJson: null,
		agentsMd: await read(layout.codexMemoryRel),
		codexHooksJson: await read(CODEX_HOOKS_REL),
	};
}

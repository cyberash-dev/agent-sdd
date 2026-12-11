import { configFailure } from "../../../shared/domain/Errors.js";
import { pathContext, type PathContext } from "../domain/BoundRecords.js";
import { specBindings } from "../domain/SpecBindings.js";
import type { ContextConfigPort } from "../ports/outbound/ContextConfigPort.js";
import type { ContextFileReader } from "../ports/outbound/ContextFileReader.js";
import type { ContextPaths } from "../ports/outbound/ContextPaths.js";

export type { PathContext };

export interface DescribePathPorts {
	config: ContextConfigPort;
	files: ContextFileReader;
	paths: ContextPaths;
}

export async function describePath(
	cwd: string,
	rawPath: string,
	ports: DescribePathPorts,
): Promise<PathContext> {
	const path = await ports.paths.projectPath(cwd, rawPath);
	if (path === null) {
		throw configFailure(
			"path-outside-project",
			`path is outside the project: ${rawPath}`,
		);
	}
	const config = await ports.config.config(cwd);
	const specFiles = await ports.files.resolveSpecFiles(
		cwd,
		config.lint.specFiles,
	);
	const { bindings, records } = specBindings(specFiles, config.footprint);
	return pathContext(path, bindings, records);
}

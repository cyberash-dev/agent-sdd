import { specBindings } from "../domain/SpecBindings.js";
import type { ContextConfigPort } from "../ports/outbound/ContextConfigPort.js";
import type { ContextFileReader } from "../ports/outbound/ContextFileReader.js";
import type { ContextPaths } from "../ports/outbound/ContextPaths.js";

export interface DanglingBindingsPorts {
	config: ContextConfigPort;
	files: ContextFileReader;
	paths: ContextPaths;
}

export interface DanglingBinding {
	bindingId: string;
	path: string;
}

/** BEH-087: bound paths that name neither a file nor a directory. */
export async function danglingBindings(
	cwd: string,
	ports: DanglingBindingsPorts,
): Promise<DanglingBinding[]> {
	const config = await ports.config.config(cwd);
	const specFiles = await ports.files.resolveSpecFiles(
		cwd,
		config.lint.specFiles,
	);
	const { bindings } = specBindings(specFiles, config.footprint);
	const dangling: DanglingBinding[] = [];
	for (const entry of bindings.entries) {
		for (const path of entry.paths) {
			if (!(await ports.paths.exists(cwd, path))) {
				dangling.push({ bindingId: entry.impId, path });
			}
		}
	}
	return dangling;
}

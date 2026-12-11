import { realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { ContextPaths } from "../../ports/outbound/ContextPaths.js";

export class NodeContextPaths implements ContextPaths {
	async projectPath(cwd: string, rawPath: string): Promise<string | null> {
		const root = await realpath(cwd);
		const target = await realpathOfDeepestExisting(resolve(cwd, rawPath));
		const fromRoot = relative(root, target);
		if (fromRoot === "") {
			return ".";
		}
		if (isOutside(fromRoot)) {
			return null;
		}
		return fromRoot.split(sep).join("/");
	}

	async exists(cwd: string, projectPath: string): Promise<boolean> {
		if (isOutside(relative(cwd, resolve(cwd, projectPath)))) {
			return false;
		}
		try {
			await stat(resolve(cwd, projectPath));
			return true;
		} catch {
			return false;
		}
	}
}

function isOutside(fromRoot: string): boolean {
	return (
		fromRoot === ".." || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot)
	);
}

/* The queried file may not exist yet, and cwd may be reached through a
 * symlink: resolve the longest existing prefix and re-attach the rest. */
async function realpathOfDeepestExisting(absolute: string): Promise<string> {
	try {
		return await realpath(absolute);
	} catch {
		const parent = dirname(absolute);
		if (parent === absolute) {
			return absolute;
		}
		return join(
			await realpathOfDeepestExisting(parent),
			relative(parent, absolute),
		);
	}
}

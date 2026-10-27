import { mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { InitFileSystem } from "../../ports/outbound/InitFileSystem.js";

export class NodeInitFileSystem implements InitFileSystem {
	async existingPath(
		repoRoot: string,
		relativePath: string,
	): Promise<string | null> {
		const absolutePath = resolve(repoRoot, relativePath);
		try {
			await stat(absolutePath);
			return absolutePath;
		} catch {
			return null;
		}
	}

	async createFile(
		repoRoot: string,
		relativePath: string,
		content: string,
	): Promise<void> {
		const absolutePath = resolve(repoRoot, relativePath);
		await mkdir(dirname(absolutePath), { recursive: true });
		await writeFile(absolutePath, content, { encoding: "utf8", flag: "wx" });
	}
}

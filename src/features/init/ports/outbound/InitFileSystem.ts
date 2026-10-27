export interface InitFileSystem {
	/** Absolute path of `relativePath` under repoRoot when it exists, else null. */
	existingPath(repoRoot: string, relativePath: string): Promise<string | null>;
	/** Create `relativePath` under repoRoot (parent dirs included); the write
	 *  fails when the file already exists, so init never overwrites. */
	createFile(
		repoRoot: string,
		relativePath: string,
		content: string,
	): Promise<void>;
}

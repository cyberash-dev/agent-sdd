export interface ContextPaths {
	/** `rawPath` as a posix path relative to `cwd`; null when it lies outside. */
	projectPath(cwd: string, rawPath: string): Promise<string | null>;
	/** Whether `projectPath` names a file or a directory under `cwd`. */
	exists(cwd: string, projectPath: string): Promise<boolean>;
}

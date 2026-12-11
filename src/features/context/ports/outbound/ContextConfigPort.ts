import type { SddConfig } from "../../../../shared/domain/Config.js";

export interface ContextConfigPort {
	config(repoRoot: string): Promise<SddConfig>;
}

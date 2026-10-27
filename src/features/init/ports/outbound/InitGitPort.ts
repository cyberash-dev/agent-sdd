import type { Vcs } from "../../../../shared/domain/Vcs.js";

export type InitGitPort = Pick<Vcs, "repoRoot" | "headSha" | "treeBytes">;

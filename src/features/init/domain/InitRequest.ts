import { PARTITION_NAME_RE } from "../../../shared/domain/PartitionGrammar.js";

export interface InitRequest {
	partition: string;
	specFile: string;
	discoveryScope: readonly string[];
	baselineVersion: string | undefined;
	testPaths: string;
}

export const DEFAULT_SPEC_FILE = "spec/spec.md";
export const DEFAULT_DISCOVERY_SCOPE: readonly string[] = [
	"src",
	"tests",
	"package.json",
];
export const DEFAULT_TEST_PATHS = "tests/**/*.test.ts";

export function isPartitionName(value: string): boolean {
	return PARTITION_NAME_RE.test(value);
}

export { titleOf } from "../../../shared/domain/RecordTitle.js";

export interface RecordSummary {
	id: string;
	type: string | null;
	status: string | null;
	title: string | null;
	file: string;
	line: number;
}

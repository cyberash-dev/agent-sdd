import { footprint, type Footprint } from "../../../shared/domain/Footprint.js";
import { titleOf } from "../../../shared/domain/RecordTitle.js";
import { lintRecordsFromMarkdown } from "../../../shared/domain/SpecRecord.js";
import type { RecordSummary } from "./BoundRecords.js";

export interface SpecFile {
	path: string;
	content: string;
}

export interface BindingFields {
	bindingIdPrefix: string;
	bindingField: string;
}

export interface SpecBindings {
	bindings: Footprint;
	records: RecordSummary[];
}

export function specBindings(
	specFiles: readonly SpecFile[],
	fields: BindingFields,
): SpecBindings {
	const parsed = specFiles.flatMap((file) =>
		lintRecordsFromMarkdown(file.path, file.content),
	);
	return {
		bindings: footprint(parsed, fields.bindingIdPrefix, fields.bindingField),
		records: parsed.map((record) => ({
			id: record.id,
			type: record.template,
			status: record.lifecycleStatus,
			title: titleOf(record.parsed),
		})),
	};
}

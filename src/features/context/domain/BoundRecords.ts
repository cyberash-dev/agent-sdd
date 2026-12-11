import {
	footprintEntriesForPath,
	type Footprint,
} from "../../../shared/domain/Footprint.js";

export type BindingState = "bound" | "unbound" | "no_bindings";

export interface RecordSummary {
	id: string;
	type: string | null;
	status: string | null;
	title: string | null;
}

export interface BoundRecord extends RecordSummary {
	boundBy: string[];
}

export interface PathContext {
	path: string;
	bindingState: BindingState;
	records: BoundRecord[];
}

/** BEH-085 / BEH-086: the records whose bindings cover `path`. Rows follow
 *  the order of the records in the spec; a target id without a record comes
 *  last, in binding order. */
export function pathContext(
	path: string,
	bindings: Footprint,
	records: readonly RecordSummary[],
): PathContext {
	const bindingsByTarget = new Map<string, string[]>();
	for (const entry of footprintEntriesForPath(bindings, path)) {
		for (const targetId of entry.targetIds) {
			const boundBy = bindingsByTarget.get(targetId) ?? [];
			boundBy.push(entry.impId);
			bindingsByTarget.set(targetId, boundBy);
		}
	}
	if (bindingsByTarget.size === 0) {
		const hasBoundPath = bindings.entries.some(
			(entry) => entry.paths.length > 0,
		);
		return {
			path,
			bindingState: hasBoundPath ? "unbound" : "no_bindings",
			records: [],
		};
	}
	const known = records.filter((record) => bindingsByTarget.has(record.id));
	const knownIds = new Set(known.map((record) => record.id));
	const unknown = [...bindingsByTarget.keys()]
		.filter((id) => !knownIds.has(id))
		.map((id) => ({ id, type: null, status: null, title: null }));
	return {
		path,
		bindingState: "bound",
		records: [...known, ...unknown].map((record) => ({
			...record,
			boundBy: bindingsByTarget.get(record.id) ?? [],
		})),
	};
}

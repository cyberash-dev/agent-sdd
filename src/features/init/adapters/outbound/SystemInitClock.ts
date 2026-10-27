import type { InitClock } from "../../ports/outbound/InitClock.js";

export class SystemInitClock implements InitClock {
	calendarDate(): string {
		const now = new Date();
		const month = String(now.getMonth() + 1).padStart(2, "0");
		const day = String(now.getDate()).padStart(2, "0");
		return `${now.getFullYear()}-${month}-${day}`;
	}
}

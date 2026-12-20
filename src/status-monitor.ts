import streamDeck from "@elgato/streamdeck";
import { readStatus, type DvrStatus } from "./amd/dvr.js";

type Listener = (status: DvrStatus) => void;

const POLL_MS = 1000;

/**
 * Polls the recording service's status while at least one key is watching, and tells
 * watchers when it changes. Polling (rather than only reacting to our own presses) keeps
 * keys right when recording is started from Adrenaline's hotkeys or UI.
 */
class StatusMonitor {
	private readonly listeners = new Map<string, Listener>();
	private timer: NodeJS.Timeout | undefined;
	private last: DvrStatus | undefined;
	private lastJson = "";

	/** Starts calling `listener` with the current status and on every change. */
	watch(id: string, listener: Listener): void {
		this.listeners.set(id, listener);
		this.timer ??= setInterval(() => this.refresh(), POLL_MS);
		if (this.last) listener(this.last);
		else this.refresh();
	}

	unwatch(id: string): void {
		this.listeners.delete(id);
		if (this.listeners.size === 0 && this.timer) {
			clearInterval(this.timer);
			this.timer = undefined;
			this.last = undefined;
			this.lastJson = "";
		}
	}

	/** Reads the status now. Call after sending a command so keys update without waiting for the next poll. */
	refresh(): DvrStatus | undefined {
		let status: DvrStatus;
		try {
			status = readStatus();
		} catch (err) {
			streamDeck.logger.error("Reading Adrenaline status failed", err);
			return this.last;
		}
		const json = JSON.stringify(status);
		if (json !== this.lastJson) {
			this.last = status;
			this.lastJson = json;
			for (const listener of this.listeners.values()) listener(status);
		}
		return status;
	}
}

export const statusMonitor = new StatusMonitor();

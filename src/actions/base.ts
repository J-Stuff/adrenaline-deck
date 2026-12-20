import streamDeck, { SingletonAction, type KeyDownEvent, type WillAppearEvent, type WillDisappearEvent } from "@elgato/streamdeck";
import { sendCommand, type DvrCommandName, type DvrStatus } from "../amd/dvr.js";
import { statusMonitor } from "../status-monitor.js";

/** A key action (the SDK only exports it generically). */
export type Key = KeyDownEvent["action"];

/** An action whose key image follows the recording service's status. */
export abstract class StatusAction extends SingletonAction {
	protected abstract render(action: Key, status: DvrStatus): Promise<void>;

	override onWillAppear(ev: WillAppearEvent): void {
		if (!ev.action.isKey()) return;
		const action = ev.action;
		statusMonitor.watch(action.id, (status) => {
			this.render(action, status).catch((err) => streamDeck.logger.error("Updating key failed", err));
		});
	}

	override onWillDisappear(ev: WillDisappearEvent): void {
		statusMonitor.unwatch(ev.action.id);
	}
}

/**
 * Sends a command and gives feedback on the key: an alert if the service isn't running
 * or didn't take it, otherwise a check mark when `confirm` is set (for one-shot commands).
 */
export async function runCommand(action: Key, command: DvrCommandName, confirm: boolean): Promise<void> {
	const ok = await sendCommand(command);
	if (!ok) {
		streamDeck.logger.warn(`Adrenaline did not accept ${command}; is the recording service running?`);
		await action.showAlert();
	} else if (confirm) {
		await action.showOk();
	}
	// The service updates its status block just after handling the message; catch it before the next poll.
	setTimeout(() => statusMonitor.refresh(), 250);
}

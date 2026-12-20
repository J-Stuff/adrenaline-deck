import { action, type KeyDownEvent } from "@elgato/streamdeck";
import { readStatus, type DvrStatus } from "../amd/dvr.js";
import { StatusAction, runCommand, type Key } from "./base.js";

/** Saves the instant replay buffer to a clip. Dimmed while instant replay is off. */
@action({ UUID: "com.jstuff.adrenaline-deck.save-replay" })
export class SaveReplayAction extends StatusAction {
	override async onKeyDown(ev: KeyDownEvent): Promise<void> {
		// AMD silently ignores a save while instant replay is off; say so instead.
		if (!readStatus().instantReplayEnabled) return ev.action.showAlert();
		await runCommand(ev.action, "saveInstantReplay", true);
	}

	protected override async render(action: Key, status: DvrStatus): Promise<void> {
		await action.setState(status.instantReplayEnabled ? 0 : 1);
	}
}

import { action, type KeyDownEvent } from "@elgato/streamdeck";
import type { DvrStatus } from "../amd/dvr.js";
import { StatusAction, runCommand, type Key } from "./base.js";

/** Switches instant replay on or off. The key shows the current setting. */
@action({ UUID: "com.jstuff.adrenaline-deck.toggle-replay" })
export class ToggleReplayAction extends StatusAction {
	override async onKeyDown(ev: KeyDownEvent): Promise<void> {
		await runCommand(ev.action, "toggleInstantReplay", false);
	}

	protected override async render(action: Key, status: DvrStatus): Promise<void> {
		await action.setState(status.instantReplayEnabled ? 1 : 0);
	}
}

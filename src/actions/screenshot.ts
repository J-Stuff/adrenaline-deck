import { action, SingletonAction, type KeyDownEvent } from "@elgato/streamdeck";
import { runCommand } from "./base.js";

/** Takes a screenshot with Adrenaline. */
@action({ UUID: "com.jstuff.adrenaline-deck.screenshot" })
export class ScreenshotAction extends SingletonAction {
	override async onKeyDown(ev: KeyDownEvent): Promise<void> {
		await runCommand(ev.action, "screenshot", true);
	}
}

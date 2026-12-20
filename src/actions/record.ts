import { action, type KeyDownEvent } from "@elgato/streamdeck";
import { readStatus, type DvrStatus } from "../amd/dvr.js";
import { StatusAction, runCommand, type Key } from "./base.js";

/** Starts or stops a recording. Red with a running timer while recording. */
@action({ UUID: "com.jstuff.adrenaline-deck.record" })
export class RecordAction extends StatusAction {
	override async onKeyDown(ev: KeyDownEvent): Promise<void> {
		const status = readStatus();
		if (!status.serviceRunning) return ev.action.showAlert();
		await runCommand(ev.action, status.recording ? "stopRecording" : "startRecording", false);
	}

	protected override async render(action: Key, status: DvrStatus): Promise<void> {
		await action.setState(status.recording ? 1 : 0);
		await action.setTitle(status.recording ? formatDuration(status.recordingSeconds) : undefined);
	}
}

function formatDuration(totalSeconds: number): string {
	const h = Math.floor(totalSeconds / 3600);
	const m = Math.floor((totalSeconds % 3600) / 60);
	const s = totalSeconds % 60;
	const mmss = `${String(m).padStart(h ? 2 : 1, "0")}:${String(s).padStart(2, "0")}`;
	return h ? `${h}:${mmss}` : mmss;
}

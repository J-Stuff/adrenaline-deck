import streamDeck, { action, type KeyDownEvent, type WillDisappearEvent } from "@elgato/streamdeck";
import { readStatus, type DvrStatus } from "../amd/dvr.js";
import { StatusAction, runCommand, type Key } from "./base.js";
import { recordingFrame } from "./record-frames.js";

/** How long the REC dot stays on, then off, while recording. */
const FLASH_MS = 500;

/**
 * Starts or stops a recording. While recording the key turns red, the REC dot flashes and the
 * elapsed time shows under the ring, so a recording left running is hard to miss.
 */
@action({ UUID: "com.jstuff.adrenaline-deck.record" })
export class RecordAction extends StatusAction {
	/** Keys showing a recording, with the latest elapsed seconds. */
	private readonly live = new Map<string, { action: Key; seconds: number }>();
	private flasher: NodeJS.Timeout | undefined;

	override async onKeyDown(ev: KeyDownEvent): Promise<void> {
		const status = readStatus();
		if (!status.serviceRunning) return ev.action.showAlert();
		await runCommand(ev.action, status.recording ? "stopRecording" : "startRecording", false);
	}

	override onWillDisappear(ev: WillDisappearEvent): void {
		super.onWillDisappear(ev);
		this.live.delete(ev.action.id);
		this.updateFlasher();
	}

	protected override async render(action: Key, status: DvrStatus): Promise<void> {
		if (status.recording) {
			const started = !this.live.has(action.id);
			this.live.set(action.id, { action, seconds: status.recordingSeconds });
			this.updateFlasher();
			await draw(action, status.recordingSeconds);
			if (started) await action.setState(1);
		} else {
			if (this.live.delete(action.id)) {
				this.updateFlasher();
				await action.setImage(undefined, { state: 1 });
			}
			await action.setState(0);
		}
	}

	/** Runs the flash timer only while some key is showing a recording. */
	private updateFlasher(): void {
		if (this.live.size && !this.flasher) {
			this.flasher = setInterval(() => {
				for (const { action, seconds } of this.live.values()) {
					draw(action, seconds).catch((err) => streamDeck.logger.error("Drawing recording frame failed", err));
				}
			}, FLASH_MS);
		} else if (!this.live.size && this.flasher) {
			clearInterval(this.flasher);
			this.flasher = undefined;
		}
	}
}

/** Draws the recording frame for now; the phase comes from the clock so every key flashes in step. */
function draw(action: Key, seconds: number): Promise<void> {
	const lampOn = Math.floor(Date.now() / FLASH_MS) % 2 === 0;
	return action.setImage(recordingFrame(lampOn, formatDuration(seconds)), { state: 1 });
}

function formatDuration(totalSeconds: number): string {
	const h = Math.floor(totalSeconds / 3600);
	const m = Math.floor((totalSeconds % 3600) / 60);
	const s = totalSeconds % 60;
	const mmss = `${String(m).padStart(h ? 2 : 1, "0")}:${String(s).padStart(2, "0")}`;
	return h ? `${h}:${mmss}` : mmss;
}

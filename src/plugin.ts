import streamDeck from "@elgato/streamdeck";
import { RecordAction } from "./actions/record.js";
import { SaveReplayAction } from "./actions/save-replay.js";
import { ScreenshotAction } from "./actions/screenshot.js";
import { ToggleReplayAction } from "./actions/toggle-replay.js";

streamDeck.actions.registerAction(new RecordAction());
streamDeck.actions.registerAction(new ToggleReplayAction());
streamDeck.actions.registerAction(new SaveReplayAction());
streamDeck.actions.registerAction(new ScreenshotAction());

streamDeck.connect();

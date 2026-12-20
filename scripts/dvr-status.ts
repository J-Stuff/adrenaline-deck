// Debug helper: prints what the plugin sees. `npm run status` (add --watch to poll), or `npm run status -- send <command>`.
import { DvrCommand, readStatus, sendCommand, type DvrCommandName } from "../src/amd/dvr.ts";

const [mode, arg] = process.argv.slice(2);
if (mode === "send") {
	if (!(arg in DvrCommand)) {
		console.error(`unknown command; one of: ${Object.keys(DvrCommand).join(", ")}`);
		process.exit(1);
	}
	console.log(`sent ${arg}:`, await sendCommand(arg as DvrCommandName));
} else if (mode === "--watch") {
	setInterval(() => console.log(new Date().toLocaleTimeString(), JSON.stringify(readStatus())), 1000);
} else {
	console.log(readStatus());
}

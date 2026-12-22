// One version number for the whole project: package.json's "version" (X.Y.Z).
// The plugin manifest needs four numbers, so it gets X.Y.Z.0.
//
//   node scripts/version.mjs sync          copy package.json's version into the manifest
//   node scripts/version.mjs check [tag]   fail unless the manifest matches package.json,
//                                          and (if given) the tag is vX.Y.Z
//
// `npm version patch|minor|major` runs `sync` for you (see "version" in package.json).
import { readFileSync, writeFileSync } from "node:fs";

const MANIFEST = "com.jstuff.adrenaline-deck.sdPlugin/manifest.json";

const fail = (message) => {
	console.error(`version: ${message}`);
	process.exit(1);
};

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
if (!/^\d+\.\d+\.\d+$/.test(version)) {
	fail(`package.json version "${version}" must be plain X.Y.Z (the manifest can't hold pre-release tags)`);
}
const expected = `${version}.0`;

const text = readFileSync(MANIFEST, "utf8");
const manifest = JSON.parse(text);
const [mode, tag] = process.argv.slice(2);

if (mode === "sync") {
	if (manifest.Version === expected) {
		console.log(`manifest already at ${expected}`);
	} else {
		manifest.Version = expected;
		const eol = text.endsWith("\n") ? "\n" : "";
		writeFileSync(MANIFEST, JSON.stringify(manifest, null, "\t") + eol);
		console.log(`manifest set to ${expected}`);
	}
} else if (mode === "check") {
	if (manifest.Version !== expected) {
		fail(`manifest Version is ${manifest.Version} but package.json says ${version}; run: node scripts/version.mjs sync`);
	}
	if (tag !== undefined && tag !== `v${version}`) {
		fail(`tag ${tag} doesn't match package.json version ${version} (expected v${version})`);
	}
	console.log(`version ${version} ok${tag ? ` (tag ${tag})` : ""}`);
} else {
	fail("usage: node scripts/version.mjs sync | check [tag]");
}

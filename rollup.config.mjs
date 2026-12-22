import commonjs from "@rollup/plugin-commonjs";
import nodeResolve from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";
import { cpSync, existsSync, readFileSync, rmSync } from "node:fs";

const sdPlugin = "com.jstuff.adrenaline-deck.sdPlugin";
const isWatching = !!process.env.ROLLUP_WATCH;

/**
 * koffi loads a native .node binary at runtime, so it can't be bundled. Ship it (and its
 * Windows x64 binary package) next to plugin.js instead, where Node's resolver finds it.
 * Skipped when the same versions are already there: while Stream Deck runs the plugin,
 * Windows locks koffi.node, so deleting it would fail.
 */
function copyKoffi() {
	const pkgs = ["koffi", "@koromix/koffi-win32-x64"];
	const version = (dir) => {
		const file = `${dir}/package.json`;
		return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).version : undefined;
	};
	return {
		name: "copy-koffi",
		writeBundle() {
			const dest = `${sdPlugin}/bin/node_modules`;
			if (pkgs.every((pkg) => version(`${dest}/${pkg}`) === version(`node_modules/${pkg}`))) return;
			try {
				rmSync(dest, { recursive: true, force: true });
			} catch (err) {
				if (err.code !== "EPERM" && err.code !== "EBUSY") throw err;
				this.error(`${dest} is locked because Stream Deck is running the plugin. Quit Stream Deck, then build again.`);
			}
			for (const pkg of pkgs) {
				cpSync(`node_modules/${pkg}`, `${dest}/${pkg}`, { recursive: true });
			}
		},
	};
}

export default {
	input: "src/plugin.ts",
	external: ["koffi"],
	onwarn(warning, warn) {
		// The SDK's own dependencies (zod etc.) trip harmless bundling warnings.
		const where = warning.id ?? warning.ids?.join() ?? "";
		if (where.includes("node_modules")) return;
		warn(warning);
	},
	output: {
		file: `${sdPlugin}/bin/plugin.js`,
		format: "esm",
		sourcemap: isWatching,
		sourcemapPathTransform: (relativeSourcePath, sourcemapPath) =>
			new URL(relativeSourcePath, `file:///${sourcemapPath}`).href,
	},
	plugins: [
		{
			name: "watch-externals",
			buildStart() {
				this.addWatchFile(`${sdPlugin}/manifest.json`);
			},
		},
		// Only the plugin's sources; scripts/ are run directly by Node and use .ts import paths.
		typescript({ tsconfig: "./tsconfig.json", include: ["src/**/*.ts"], noEmit: false, outDir: undefined, allowImportingTsExtensions: false }),
		nodeResolve({ browser: false, exportConditions: ["node"], preferBuiltins: true }),
		commonjs(),
		copyKoffi(),
	],
};

/**
 * Talks to AMD Adrenaline's recording service (AMDRSServ.exe) the same way AMD's own
 * command-line tool (RSServCmd.exe) and the Adrenaline UI do. No keyboard shortcuts.
 *
 * Commands: SendMessage(WM_APP + n, 0, 0) to the service's hidden window.
 * Status:   a small named shared-memory block the service publishes for the Adrenaline UI.
 *
 * All IDs and offsets were reverse-engineered from Adrenaline 26.20 (driver 32.0.32031.x) and
 * verified on a live system. AMD can change them in any release; see README "If an update breaks it".
 */
import koffi from "koffi";

/** Message IDs taken from RSServCmd.exe's command table. */
export const DvrCommand = {
	toggleInstantReplay: 0x80c8, // toggle_ir
	saveInstantReplay: 0x80c9, // save_ir
	toggleStreaming: 0x80cb, // toggle_stream
	toggleMicrophone: 0x80cc, // toggle_mic
	toggleCamera: 0x80ce, // toggle_camera
	screenshot: 0x80cf, // still_cap
	startRecording: 0x80d1, // capture_to_file_start
	stopRecording: 0x80d2, // capture_to_file_stop
	saveInGameReplay: 0x8108, // save_ingame_replay
	saveInstantGif: 0x8109, // save_instant_gif
} as const;
export type DvrCommandName = keyof typeof DvrCommand;

const WINDOW_CLASS = "DVREventWindowClass";
const WINDOW_TITLE = "AMD:DVR-CapturingWindow";
/** Hard-coded in AMDRSServ.exe, RadeonSoftware.exe and AMDRSSrcExt.exe. */
const STATUS_SECTION = "70c6e001-f46b-42a1-a379-4ef61aad863a";
const STATUS_BYTES = 0x40;

const FILE_MAP_READ = 0x0004;
const SMTO_ABORTIFHUNG = 0x0002;
const SEND_TIMEOUT_MS = 3000;
const HKEY_CURRENT_USER = -2147483647; // (HKEY)(LONG)0x80000001, sign-extended
const RRF_RT_REG_DWORD = 0x10;

const user32 = koffi.load("user32.dll");
const kernel32 = koffi.load("kernel32.dll");
const advapi32 = koffi.load("advapi32.dll");

const FindWindowW = user32.func("void* __stdcall FindWindowW(str16 cls, str16 title)");
const SendMessageTimeoutW = user32.func(
	"intptr_t __stdcall SendMessageTimeoutW(void* hwnd, uint32_t msg, uintptr_t wParam, intptr_t lParam, uint32_t flags, uint32_t timeout, _Out_ uintptr_t* result)",
);
const OpenFileMappingW = kernel32.func("void* __stdcall OpenFileMappingW(uint32_t access, bool inherit, str16 name)");
const MapViewOfFile = kernel32.func(
	"void* __stdcall MapViewOfFile(void* mapping, uint32_t access, uint32_t offsetHigh, uint32_t offsetLow, uintptr_t bytes)",
);
const UnmapViewOfFile = kernel32.func("bool __stdcall UnmapViewOfFile(void* base)");
const CloseHandle = kernel32.func("bool __stdcall CloseHandle(void* handle)");
const RegGetValueW = advapi32.func(
	"int32_t __stdcall RegGetValueW(intptr_t hkey, str16 subKey, str16 value, uint32_t flags, void* type, _Out_ uint32_t* data, _Inout_ uint32_t* size)",
);

export type DvrStatus = {
	/** AMDRSServ.exe is running and its command window exists. */
	serviceRunning: boolean;
	/** A manual recording (not instant replay) is in progress. */
	recording: boolean;
	/** Seconds since the current recording started; 0 when not recording. */
	recordingSeconds: number;
	/** The capture pipeline is running (instant replay buffering and/or recording). */
	capturing: boolean;
	/** Instant replay is switched on in Adrenaline's settings. */
	instantReplayEnabled: boolean;
};

const OFFLINE: DvrStatus = {
	serviceRunning: false,
	recording: false,
	recordingSeconds: 0,
	capturing: false,
	instantReplayEnabled: false,
};

function findWindow(): unknown | null {
	const hwnd = FindWindowW(WINDOW_CLASS, WINDOW_TITLE);
	return hwnd && koffi.address(hwnd) !== 0n ? hwnd : null;
}

/**
 * Sends a command to the recording service. Resolves false if the service isn't running
 * or didn't answer within the timeout.
 */
export function sendCommand(command: DvrCommandName): Promise<boolean> {
	const hwnd = findWindow();
	if (!hwnd) return Promise.resolve(false);
	return new Promise((resolve) => {
		// async: SendMessage waits for the service to handle the message, so keep it off the event loop.
		SendMessageTimeoutW.async(hwnd, DvrCommand[command], 0, 0, SMTO_ABORTIFHUNG, SEND_TIMEOUT_MS, [0], (err: unknown, ok: number) =>
			resolve(!err && ok !== 0),
		);
	});
}

/** Reads the service's shared status block. Returns null if it isn't there. */
function readStatusBlock(): Buffer | null {
	const mapping = OpenFileMappingW(FILE_MAP_READ, false, STATUS_SECTION);
	if (!mapping || koffi.address(mapping) === 0n) return null;
	try {
		const view = MapViewOfFile(mapping, FILE_MAP_READ, 0, 0, STATUS_BYTES);
		if (!view || koffi.address(view) === 0n) return null;
		try {
			return Buffer.from(new Uint8Array(koffi.view(view, STATUS_BYTES)));
		} finally {
			UnmapViewOfFile(view);
		}
	} finally {
		CloseHandle(mapping);
	}
}

function readInstantReplaySetting(): boolean {
	const data = [0];
	const status = RegGetValueW(HKEY_CURRENT_USER, "Software\\AMD\\DVR", "InstantReplayEnabled", RRF_RT_REG_DWORD, null, data, [4]);
	return status === 0 && data[0] === 1;
}

/** Current recording state. Cheap enough to poll about once a second. */
export function readStatus(): DvrStatus {
	if (!findWindow()) return { ...OFFLINE };
	const block = readStatusBlock();
	const recording = block ? block.readUInt8(0x00) === 1 : false;
	return {
		serviceRunning: true,
		recording,
		recordingSeconds: recording && block ? block.readUInt32LE(0x0c) : 0,
		capturing: block ? block.readUInt8(0x02) === 1 : false,
		instantReplayEnabled: readInstantReplaySetting(),
	};
}

// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Required Notice: Copyright (c) 2026 Leiti (https://github.com/xLeiti/PracticeAim)
//
// Licensed under the PolyForm Noncommercial License 1.0.0.
// See LICENSE or https://polyformproject.org/licenses/noncommercial/1.0.0

import { Instance, Entities, Console, CSInputs, CSHitGroup, CSWeaponType, Entity, CSPlayerPawn, CSPlayerController, CSWeaponBase } from 'cs_script/point_script';

// ============================================================================
// TYPES
// ============================================================================
type Vec3 = { x: number, y: number, z: number };
type HudLayout = Entity & {
    /** Omit `on` to go back to the layout's own value. */
    SetHasClass(panelId: string, cls: string, on?: boolean): void,
    /** Omit `on` to defer to the all-player value. */
    SetHasClassForPlayer(slot: number, panelId: string, cls: string, on?: boolean): void,
    SetDialogVariableString(panelId: string, varName: string, value: string): void,
    SetDialogVariableStringForPlayer(slot: number, panelId: string, varName: string, value: string): void,
    SetInputCaptureEnabled(slot: number, enabled: boolean): void,
};
type FloatingText = { name: string, startTime: number, startX: number, startY: number, startZ: number };
/** One line of the damage feed. `icon`: a name of Weapons.ICONS (one that isn't there shows no icon). */
type DamageMessage = { name: string, damage: number, icon: string, hitGroup: string, time: number };

// ============================================================================
// SETTINGS
// ============================================================================
/** Where a setting is on the SETTINGS page. One without it isn't listed there (`pa_settings` and the export have it). */
type SettingUi = {
    /** Rows with the same section are grouped under that heading, in the order of SETTINGS. */
    section: string,
    label: string,
    /** Shown after a number. */
    unit?: string,
    /** A number setting with named values (the value is the index): a button for each name instead of - / +. */
    choices?: readonly string[],
    /** A MOVE button in front of the switch, which sets these x / y settings. */
    move?: readonly [x: string, y: string],
    /** A second setting shown as color swatches in front of the switch: its value is the index in DAMAGE_COLORS. */
    swatches?: string,
};
/** `desc`: the grey line under the name on the SETTINGS page and the text of `pa_settings`. */
type BoolSetting = { value: boolean, type: "bool", desc: string, ui?: SettingUi };
/** Whole numbers, or up to two decimals. `step`: what one click on - or + changes. */
type NumberSetting = { value: number, type: "int" | "decimal", min: number, max: number, step: number, desc: string, ui?: SettingUi };
type SettingDef = BoolSetting | NumberSetting;
/** The range of an overlay's x / y settings: 11 bits and a sign (css .PaShift--0..10 and NegX / NegY). */
const OVERLAY_MIN_OFFSET = -2047;
const OVERLAY_MAX_OFFSET = 2047;
/** The colors of the floating damage numbers (floating_damage_color is the index); css .PaSettingColor--0..5 has the same. */
const DAMAGE_COLORS: readonly { name: string, rgb: string }[] = [
    { name: "red",    rgb: "255 0 69" },
    { name: "white",  rgb: "255 255 255" },
    { name: "yellow", rgb: "255 230 0" },
    { name: "orange", rgb: "255 138 0" },
    { name: "lime",   rgb: "125 255 58" },
    { name: "cyan",   rgb: "0 229 255" },
];
const boolSetting = (value: boolean, desc: string, ui?: SettingUi): BoolSetting => ({ value, type: "bool", desc, ui });
const numberSetting = (value: number, min: number, max: number, desc: string, ui?: SettingUi): NumberSetting => ({ value, type: "int", min, max, step: 1, desc, ui });
const secondsSetting = (value: number, max: number, step: number, desc: string, ui: Omit<SettingUi, "unit">): NumberSetting => ({ value, type: "decimal", min: 0, max, step, desc, ui: { ...ui, unit: "s" } });

/** impact_mode, by its value. */
const IMPACT_MODES = ["FIRST", "ALL", "LAST"] as const;

/**
 * Every setting with its default, its description and its place on the SETTINGS page, in the order of the rows there.
 * settings.log (SettingsTransfer) only holds the settings that differ from the default.
 */
const SETTINGS = {
    print_damage:           boolSetting(true, "Print damage taken by players to the message feed.",
        { section: "Damage", label: "Print damage" }),
    message_lifetime:       numberSetting(8, 1, 60, "Seconds a message stays in the message feed.",
        { section: "Damage", label: "Message lifetime", unit: "s" }),
    floating_damage_text:   boolSetting(true, "Show floating damage numbers over players that were hurt.",
        { section: "Damage", label: "Floating damage", swatches: "floating_damage_color" }),
    floating_damage_color:  numberSetting(0, 0, DAMAGE_COLORS.length - 1, `Color of the floating damage numbers: ${DAMAGE_COLORS.map((c, i) => `${i} ${c.name}`).join(", ")}.`),
    strafe_graph:           boolSetting(true, "Your speed of the last 5 s. With bhops and shots being rated.",
        { section: "Strafe graph", label: "Strafe graph", move: ["strafe_graph_x", "strafe_graph_y"] }),
    strafe_graph_x:         numberSetting(0, OVERLAY_MIN_OFFSET, OVERLAY_MAX_OFFSET, "Strafe graph: HUD pixels right of its default place (negative: left)."),
    strafe_graph_y:         numberSetting(0, OVERLAY_MIN_OFFSET, OVERLAY_MAX_OFFSET, "Strafe graph: HUD pixels below its default place (negative: up)."),
    strafe_graph_low_fps:   boolSetting(false, "Strafe graph: a simpler version for more fps, drawn half as often and without blur, fill and faded edges.",
        { section: "Strafe graph", label: "Low FPS mode" }),
    strafe_graph_footsteps: boolSetting(true, "Strafe graph: a blue line at 135 u/s, the speed from which your steps can be heard.",
        { section: "Strafe graph", label: "Footstep line" }),
    strafe_graph_pause:     boolSetting(false, "Strafe graph: stops after 0.5 s standing still, so your last movement stays in view; moving, jumping or shooting starts it again.",
        { section: "Strafe graph", label: "Pause when still" }),
    keypresses:             boolSetting(true, "Keypress/Speed/Pos overlay.",
        { section: "Keypress overlay", label: "Keypress overlay", move: ["keypresses_x", "keypresses_y"] }),
    keypresses_x:           numberSetting(0, OVERLAY_MIN_OFFSET, OVERLAY_MAX_OFFSET, "Keypress overlay: HUD pixels right of its default place (negative: left)."),
    keypresses_y:           numberSetting(0, OVERLAY_MIN_OFFSET, OVERLAY_MAX_OFFSET, "Keypress overlay: HUD pixels below its default place (negative: up)."),
    show_spread:            boolSetting(false, "Draws the current weapon's true inaccuracy + spread radius where your bullets go, with a static crosshair in the center.",
        { section: "Crosshair", label: "Show spread" }),
    show_game_decals:       boolSetting(true, "Show the game's bullet holes and blood (r_csgo_render_decals). Only changes your own screen.",
        { section: "Impacts", label: "Show game decals" }),
    show_impacts:           boolSetting(false, "A glowing dot where the bullets of players and bots hit, visible through walls: green for an accurate shot, red for an inaccurate one.",
        { section: "Impacts", label: "Show custom impacts" }),
    impact_mode:            numberSetting(0, 0, IMPACT_MODES.length - 1, "Shows a dot at a bullet's first impact, at all of its impacts or only at its last impact.",
        { section: "Impacts", label: "Impact mode", choices: IMPACT_MODES }),
    impact_double_brightness: boolSetting(false, "Show custom impacts: two effects on top of each other for every dot, so it is twice as bright.",
        { section: "Impacts", label: "Double brightness" }),
    impact_stay:            secondsSetting(1, 5, 0.5, "Show custom impacts: how long the last dot stays when no bullet follows.",
        { section: "Impacts", label: "Dot stays" }),
    impact_trail:           secondsSetting(0.1, 0.5, 0.1, "Show custom impacts: how long older dots take to fade out once the next bullet hits. More: your spray stays visible as a trail.",
        { section: "Impacts", label: "Spray trail" }),
    impact_fade:            secondsSetting(0.5, 2, 0.1, "Show custom impacts: how long the last dot takes to fade out after it has stayed.",
        { section: "Impacts", label: "Fade-out" }),
    reload_open_settings:   boolSetting(true, "Press RELOAD to open the settings menu. If turned off, the pa_menu command still works: bind it to a key.",
        { section: "Settings menu", label: "[RELOAD] Open Settings" }),
    esc_close_settings:     boolSetting(true, "Press ESC to close the settings menu. If turned off, the -pa_menu command still works: bind it to a key.",
        { section: "Settings menu", label: "[ESC] Close Settings" }),
};
type SettingKey = keyof typeof SETTINGS;
type BoolSettingKey = { [K in SettingKey]: (typeof SETTINGS)[K] extends BoolSetting ? K : never }[SettingKey];
type NumberSettingKey = Exclude<SettingKey, BoolSettingKey>;
/** The settings of an overlay's offset from its default place (MOVE). */
type OffsetKeys = readonly [x: NumberSettingKey, y: NumberSettingKey];
type SettingValues = Record<SettingKey, boolean | number>;

const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];
const isSettingKey = (name: string): name is SettingKey => Object.prototype.hasOwnProperty.call(SETTINGS, name);
const isNumberSettingKey = (name: string): name is NumberSettingKey => isSettingKey(name) && SETTINGS[name].type !== "bool";
const currentValues = () => Object.fromEntries(SETTING_KEYS.map(k => [k, SETTINGS[k].value])) as SettingValues;
/** The values written in SETTINGS, taken before anything changes them. */
const SETTING_DEFAULTS = currentValues();

// ============================================================================
// HOME and CHANGELOG pages of the settings menu
// ============================================================================
type ChangelogEntry = {
    version: string,
    date: string,
    new?: readonly string[],
    changed?: readonly string[],
    fixed?: readonly string[],
};
/**
 * The changelog, newest version first; the first entry's version is PA_VERSION. The CHANGELOG page has room for
 * SettingsWindow.MAX_CHANGELOG_VERSIONS versions with MAX_CHANGELOG_LINES lines each (a NEW / CHANGED / FIXED heading is one).
 */
const CHANGELOG: readonly ChangelogEntry[] = [
    {
        version: "1.0.0",
        date: "24. DECEMBER 2026",
        new: [
            "Strafe graph: your speed, accuracy, shots, hits and jumps of the last 5s, with top speed and perfs",
            "Every player on the server has their own strafe graph",
            "Low FPS mode: a simpler strafe graph that is drawn half as often",
            "Keypress overlay with your speed and position",
            "Show spread: your weapon's inaccuracy and spread where your bullets go, with a static crosshair",
            "Show custom impacts: a dot where your bullets hit, green if the shot was accurate and red if not",
            "Show game decals: turn it off to hide the game's bullet holes and blood",
            "Damage is printed to a message feed, the FEED tab keeps the last 200 messages",
            "Floating damage numbers in six colors",
            "Settings menu with [RELOAD], the settings can be exported to settings.log",
            "[ESC] closes the settings menu",
        ],
    },
];
const PA_VERSION = CHANGELOG[0].version;
/** HOME page: the headline in the middle of the page, and the text under it (it wraps). */
const HOME_INTRO = "Welcome to PracticeAim - see if your movement and your shots fit together.";
const HOME_ABOUT = "PracticeAim is a lightweight standalone config + cs_script extracted from PracticeUtils. The strafe graph draws your speed of the last 5 seconds with every shot, hit and jump on it: you see whether you stopped in time before you shot, how much speed your bhops kept and how many perfs you hit in a row. Damage is printed to the message feed and floats over the players you hit. Turn on 'Show spread' to draw your weapon's true inaccuracy where your bullets go.";
/** HOME page: one tip per day, in this order, changing at midnight (UTC if the game does not tell the script its time zone). */
const HOME_TIPS: readonly string[] = [
    "See how good in sync your counter-strafing and shooting is with the STRAFE graph. Become a 34% maxxing pro.",
    "Watch the STRAFE graph to see how many perfs you can hit in a row.",
    "You can change the position of the strafe graph and the keypress overlay in the settings.",
    "Turn on 'Pause when still' to keep your last movement in view.",
    "The FEED tab keeps the last 200 damage messages, even after they are gone from the screen.",
    "Type 'practiceaim' into the console to see all available commands, which you can directly bind to keys.",
    "You don't want to open the settings with [RELOAD]? Turn it off in the settings and bind 'pa_menu' to a key.",
];
/** HOME page > Links (up to 4, two per row): the name, a line or two about it and the address. Clicking prints `url` to the console. */
const HOME_LINKS: readonly { name: string, text: string, url: string }[] = [
    { name: "PracticeUtils", text: "Do you want to train utility instead? Download PracticeUtils - a free practice sandbox for Counter-Strike 2.", url: "https://github.com/xLeiti/PracticeUtils" },
    { name: "DISCORD", text: "For discussions and questions about PracticeAim join the CSAFAP discord server. Read the rules and behave.", url: "https://discord.com/invite/FdRTp3XaCG" },
    { name: "YOUTUBE", text: "Here you can see new WIP features before they get officially released to PracticeAim.", url: "https://www.youtube.com/@xLeiti" },
    { name: "CSAFAP HUB", text: "The all-in-one CS2 library for meta nades, strategies, instant cheat sheets, gameplay guides and much more.", url: "https://csafap.com" },
];
/** HOME page > Shoutouts (up to 6): stops on one line, the name above, the text below. */
const HOME_SHOUTOUTS: readonly { name: string, text: string }[] = [
    { name: ".FNScence", text: "Check out the 'CSAFAP HUB' website and his youtube channel for hundreds of grenade lineups and advanced strategies! His work brought me into cs2 configs." },
    { name: "SneakyBikiMeh", text: "Helped a lot with feedback, ideas and styling. Watch out for 'Pragwee' - another cfg + cs_script project pushing the limits of what's possible." },
    { name: "Mii Fanboy", text: "Check out his cs_script tutorial series on youtube. Episode 10 'Run your scripts in any map easily' inspired me to create PracticeAim & PracticeUtils." },
    { name: "ValveResourceFormat", text: "Thanks to all the people working on the 'Source 2 Viewer'. Developing this script wouldn't be possible without their amazing work." },
    { name: "HOUNGOUNGAGNE", text: "Our strafe graph is heavily inspired by HOUNGOUNGAGNE's COPE. Check out his youtube channel and his amazing COPE workshop map." },
    { name: "LLMs & TTS", text: "Deepseek and Claude were used to speed up the Development. Kokoro was used to generate the AI voices." },
];

// ============================================================================
// CONSTANTS
// ============================================================================
const NBSP = "\u00A0";
const HOST_SLOT = 0;
/** Instead of a slot: a class or text goes to all players. */
const EVERYBODY = null;
/** The game's tick rate. */
const TICKS_PER_SECOND = 64;
// ============================================================================
// HELPERS
// ============================================================================
class MathUtil {
    static clamp(v: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, v)); }

    static roundToHundredths(v: number) { return Math.round(v * 100) / 100; }

    static wrapIndex(i: number, n: number) { return ((i % n) + n) % n; }

    /** from, from + 1 ... to. */
    static range(from: number, to: number): number[] { return Array.from({ length: to - from + 1 }, (_, i) => from + i); }

    /** How many bits of `code` are on. */
    static ones(code: number): number { let n = 0; for (let c = code; c; c &= c - 1) n++; return n; }

    /** The codes of `bits` bits with `ones` of them on, ascending: none's flags are part of another's. */
    static codesWithOnes(bits: number, ones: number): number[] { return [...Array(1 << bits).keys()].filter(c => MathUtil.ones(c) === ones); }

    /** `n`'s Gray code: a step of one flips one bit (as on/off flags: one class change). */
    static grayCode(n: number): number { return n ^ (n >> 1); }
}

class TextUtil {
    static splitArgs(argStr: string): string[] { return argStr.trim().split(/\s+/).filter(Boolean); }

    /** `m:ss` */
    static formatClock(totalSeconds: number) {
        const total = Math.floor(totalSeconds);
        return `${Math.floor(total / 60)}:${(total % 60).toString().padStart(2, "0")}`;
    }

    /** true / false for the usual on / off words, undefined for anything else. */
    static parseBool(raw: string): boolean | undefined {
        const val = raw.trim().toLowerCase();
        if (/^(true|1|on|yes)$/.test(val)) return true;
        if (/^(false|0|off|no)$/.test(val)) return false;
        return undefined;
    }

    /** No argument switches `current`; on / true / 1 / yes: true, anything else false. */
    static parseToggleState(argStr: string, current: boolean): boolean {
        return argStr.trim() === "" ? !current : TextUtil.parseBool(argStr) === true;
    }

    /** "n / total", `n` padded with non-breaking spaces to the digits of `total`. */
    static ofTotal(n: number, total: number): string {
        return `${String(n).padStart(String(total).length, NBSP)} / ${total}`;
    }

    /** In UTF-8, as the console counts. */
    static byteLength(text: string): number {
        let bytes = 0;
        for (const ch of text) {
            const code = ch.codePointAt(0)!;
            bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
        }
        return bytes;
    }

    /** 32-bit FNV-1a, base 36: catches a damaged settings.log. */
    static checksum(text: string): string {
        let h = 0x811c9dc5;
        for (let i = 0; i < text.length; i++) {
            h ^= text.charCodeAt(i);
            h = Math.imul(h, 0x01000193);
        }
        return (h >>> 0).toString(36);
    }
}

class ConsoleUtil {
    /** The game ignores longer commands ("WARNING: Command too long... ignoring!" from 511 on). */
    static readonly MAX_COMMAND_LENGTH = 510;

    /** A command for the host's own game (showconsole, clear ...): sent as an alias that runs itself. */
    static hostCommand(command: string) {
        const alias = `pa_${command.split(" ")[0]}`;
        Console.ServerCommand(`alias ${alias} ${command}; ${alias}`);
    }
}

/** The settings menu's sounds, for the host. */
class Sounds {
    private static readonly VOLUME = 0.2;
    private static readonly PATHS = {
        click:   "sounds/ui/buttonrollover.vsnd",
        success: "sounds/ui/armsrace_level_up.vsnd",
        error:   "sounds/ui/lobby_notification_left.vsnd",
    } as const;

    static play(name: keyof typeof Sounds.PATHS) {
        ConsoleUtil.hostCommand(`snd_toolvolume ${Sounds.VOLUME}`);
        Console.ClientCommand(HOST_SLOT, `play ${Sounds.PATHS[name]}`);
    }
}

/** A human player as the tick began. */
type Human = {
    readonly slot: number,
    /** His body, null without one. */
    readonly pawn: CSPlayerPawn | null,
    /** Whom his overlays are of: himself, while he is dead or spectates the living player or bot he watches. */
    readonly subject: CSPlayerPawn | null,
};

class Players {
    /** Everybody in this tick (`update`), the bots too. */
    static all: readonly CSPlayerController[] = [];
    /** Everybody but the bots. */
    static humans: readonly Human[] = [];

    static isValidEnt<T extends { IsValid(): boolean }>(e: T | null | undefined): e is NonNullable<T> { return !!(e && e.IsValid()); }

    /** Every tick, before anything goes through the players. */
    static update() {
        Players.all = Instance.GetAllPlayerControllers().filter(c => Players.isValidEnt(c));
        Players.humans = Players.all.filter(c => !c.IsBot()).map(player => {
            const pawn = Players.bodyOf(player);
            return { slot: player.GetPlayerSlot(), pawn, subject: pawn?.IsAlive() ? pawn : Players.watchedBy(player) };
        });
    }

    private static bodyOf(player: CSPlayerController): CSPlayerPawn | null {
        const pawn = player.GetPlayerPawn();
        return Players.isValidEnt(pawn) ? pawn : null;
    }

    private static watchedBy(player: CSPlayerController): CSPlayerPawn | null {
        const target = player.GetObserverPawn()?.GetObserverTarget();
        if (!target) return null;
        return Players.all.map(c => c.GetPlayerPawn()).find(p => p === target && p?.IsAlive()) ?? null;
    }

    /** Right now, for an event. */
    static getHostPawn(): CSPlayerPawn | null {
        const host = Instance.GetPlayerController(HOST_SLOT);
        return Players.isValidEnt(host) ? Players.bodyOf(host) : null;
    }

    /** A player's or bot's pawn. */
    static isPawn(entity: Entity | undefined): boolean {
        return entity !== undefined && Instance.GetAllPlayerControllers().some(c => c.GetPlayerPawn() === entity);
    }
}

/** Weapon names and the weapon and damage icons. */
class Weapons {
    /** The icons in the css's order (PaIcon): each has a code of 4 of the 8 flags PaIcon--b0..7, so none's flags are part of another's. */
    private static readonly ICONS = ["ak47", "aug", "awp", "bizon", "c4", "cz75a", "deagle", "decoy", "elite", "famas", "fiveseven", "flashbang",
        "g3sg1", "galilar", "glock", "healthshot", "hegrenade", "hkp2000", "incgrenade", "m249", "m4a1", "m4a1_silencer", "mac10", "mag7",
        "melee", "molotov", "mp5sd", "mp7", "mp9", "negev", "nova", "p250", "p90", "revolver", "sawedoff", "scar20", "sg556",
        "smokegrenade", "ssg08", "taser", "tec9", "ump45", "usp_silencer", "xm1014", "inferno", "explosion", "fall"];
    private static readonly ICON_CODES = Weapons.iconCodes();

    private static iconCodes(): Map<string, number> {
        const codes = MathUtil.codesWithOnes(8, 4);
        return new Map(Weapons.ICONS.map((name, i) => [name, codes[i]]));
    }

    /** The weapon's data name (tells subclasses apart), else its class name. */
    static dataName(weapon: CSWeaponBase | null | undefined): string | null {
        if (!Players.isValidEnt(weapon)) return null;
        return weapon.GetData()?.GetName() || weapon.GetClassName();
    }

    /** weapon_ak47 -> ak47, every knife -> melee. */
    static iconOf(dataName: string): string {
        if (dataName.startsWith("weapon_knife") || dataName === "weapon_bayonet") return "melee";
        return dataName.replace(/^weapon_/, "");
    }

    /** The icon of what hurt a player: the weapon, else by the inflictor (fire, explosions ...), else a fall. */
    static damageIcon(weapon: CSWeaponBase | undefined, inflictor: Entity | undefined): string {
        const name = Weapons.dataName(weapon) ?? "";
        if (name.startsWith("weapon_")) return Weapons.iconOf(name);
        if (Players.isValidEnt(inflictor)) {
            const cls = inflictor.GetClassName();
            if (cls === "molotov_projectile" || cls === "incgrenade_projectile" || cls === "inferno") return "inferno";
            if (cls === "hegrenade_projectile") return "explosion";
            if (cls.includes("taser") || cls.includes("shock") || cls.includes("lightning")) return "taser";
            if (cls.includes("c4") || cls.includes("bomb")) return "explosion";
        }
        return "fall";
    }

    /** `icon` null: none. `slot`: as in LayoutEntity.setClass. */
    static drawIcon(layout: LayoutEntity, panelId: string, icon: string | null, slot?: number | null) {
        layout.setFlags(panelId, "PaIcon--b", icon === null ? 0 : Weapons.ICON_CODES.get(icon) ?? 0, slot);
    }
}

/**
 * Files the script writes into the console (echoln; the player keeps them with "Save to Log") and reads back with
 * exec_async: settings.log.
 */
class ConsoleFile {
    /** No first line this many ticks after exec_async: the file is not there. */
    static readonly READ_START_TIMEOUT_TICKS = 32;
    /** Between "clear" and the first line written. */
    static readonly CLEAR_DELAY_TICKS = 3;
    /** A shorter file is filled up with empty lines to this many: after a clear the console sometimes shows no text otherwise. */
    private static readonly MIN_LINES = 100;
    private static readonly EMPTY_LINE = `echoln " ";`;
    /** Written last: spaces as long as a command may be; with it, a right-click anywhere in the console opens its menu. */
    private static readonly SPACES_LINE = `echoln "${" ".repeat(ConsoleUtil.MAX_COMMAND_LENGTH - `echoln ""`.length)}"`;
    /** The engine's log channels are silenced while writing, so "Save to Log" holds only the file's lines. */
    private static readonly QUIET_COMMANDS = [
        `log_flags General -donotecho`,
        `log_flags Console InputService Developer DeveloperVerbose VScript BuildSparseShadowTree stringtables +donotecho`,
        `log_flags SignonState SteamNetSockets NetSteamConn Networking Client Server Host HostStateManager +donotecho`,
        `log_flags ResourceSystem MaterialSystem RenderSystem WorldRenderer SceneSystem SceneFileCache AnimResource +donotecho`,
        `log_flags SteamAudio SndOperators SoundSystem SoundSystemLowLevel EngineServiceManager CS2BombDamage +donotecho`,
        `log_flags "SV CommandQueue" "CL CommandQueue" "Command Queue Events" "Command Queue SAMPLES" "Localization System" +donotecho`,
        `log_flags Prediction Shooting Missions RenderPipelineCsgo +donotecho`,
    ];
    private static readonly RESTORE_COMMANDS = [
        `log_flags "Command Queue SAMPLES" "Command Queue Events" "SV CommandQueue" "CL CommandQueue" -donotecho`,
        `log_flags Prediction Shooting Missions +donotecho`,
        `log_flags SteamAudio SndOperators SoundSystem SoundSystemLowLevel EngineServiceManager CS2BombDamage -donotecho`,
        `log_flags ResourceSystem MaterialSystem RenderSystem WorldRenderer SceneSystem SceneFileCache AnimResource -donotecho`,
        `log_flags SignonState SteamNetSockets NetSteamConn Networking Client Server Host HostStateManager -donotecho`,
        `log_flags InputService Developer DeveloperVerbose VScript BuildSparseShadowTree stringtables Console General -donotecho`,
    ];

    /** The first line of a generated file (the game skips `//` lines). */
    static header(file: string, hint: string): string { return `// ${file} was generated by PracticeAim ${PA_VERSION}. ${hint}`; }

    /** Silences the engine's log channels and clears the console. */
    static startWriting() {
        for (const cmd of ConsoleFile.QUIET_COMMANDS) Console.ServerCommand(cmd);
        ConsoleUtil.hostCommand("clear");
    }

    static stopWriting() { for (const cmd of ConsoleFile.RESTORE_COMMANDS) Console.ServerCommand(cmd); }

    /** A comment line is quoted: unquoted, the console takes "//" for a comment and prints nothing. */
    static writeLine(line: string) { Console.ServerCommand(line.startsWith("//") ? `echoln "${line}"` : `echoln ${line}`); }

    /** After the last of `lineCount` lines: empty ones up to MIN_LINES, as many to a command as fit, then SPACES_LINE. */
    static fillUp(lineCount: number) {
        const perCommand = Math.floor(ConsoleUtil.MAX_COMMAND_LENGTH / ConsoleFile.EMPTY_LINE.length);
        for (let missing = ConsoleFile.MIN_LINES - lineCount; missing > 0; missing -= perCommand) {
            Console.ServerCommand(ConsoleFile.EMPTY_LINE.repeat(Math.min(missing, perCommand)));
        }
        Console.ServerCommand(ConsoleFile.SPACES_LINE);
    }

    /** `path` below cfg/. */
    static read(path: string) { Console.ServerCommand(`exec_async "${path}"`); }
}

// ============================================================================
// HUD
// ============================================================================
/**
 * One of the script's custom_hud_layout entities, by name: looked up again every LOOKUP_SECONDS. Only changes are sent. A
 * layout takes only so many class names and keeps every panel/class pair it was ever sent: numbers go as on/off flags, and a
 * class that goes is reverted to the XML's state. `onNew`: a new entity shows that state, so everything has to be sent again.
 */
class LayoutEntity {
    private static readonly FOLDER = "cfg/practiceaim/";
    private static readonly LOOKUP_SECONDS = 1.0;
    private entity: HudLayout | null = null;
    private lookedUpAt = -Infinity;
    /** Created and not removed: on its way (the entity can't be found at once) or there. */
    private wanted = false;
    /** What was last sent, by panel and class, group, flags or variable. */
    private readonly sent = new Map<string, string | number | boolean>();

    /**
     * `file`: its XML's name in FOLDER. `owner`: the slot of the player who gets its classes and texts, unless a call names somebody
     * else. The game sends a player's own state only to him: what changes for him costs the others nothing.
     */
    constructor(private readonly name: string, private readonly file: string, private readonly onNew: () => void,
        private readonly owner: number) {}

    get isThere(): boolean { return this.find() !== null; }

    private find(): HudLayout | null {
        if (!this.wanted) return null;
        const now = Instance.GetGameTime();
        if (Players.isValidEnt(this.entity) && now - this.lookedUpAt < LayoutEntity.LOOKUP_SECONDS) return this.entity;
        const entity = (Entities.FindByName(this.name)[0] as HudLayout | undefined) ?? null;
        this.lookedUpAt = now;
        if (this.entity && !entity) this.wanted = false;
        if (entity !== this.entity) this.adopt(entity);
        return entity;
    }

    private adopt(entity: HudLayout | null) {
        this.entity = entity;
        this.sent.clear();
        this.onNew();
    }

    /** Created, unless it is there or on its way. */
    create() {
        if (this.isThere || this.wanted) return;
        this.wanted = true;
        if (Entities.FindByName(this.name).length > 0) return;
        Console.ServerCommand(`ent_create custom_hud_layout { targetname "${this.name}" layout "${LayoutEntity.FOLDER}${this.file}.vxml_c" }`);
    }

    /** False while it is on its way: it can't be found, so not killed either. */
    remove(): boolean {
        if (!this.isThere) return !this.wanted;
        this.wanted = false;
        Entities.FireInput({ name: this.name, input: "Kill" });
        this.adopt(null);
        return true;
    }

    /** `call`, unless `value` was sent last (`xmlValue`: what a new layout shows). */
    private send(key: string, value: string | number | boolean, xmlValue: string | number | boolean, call: (entity: HudLayout) => void) {
        if ((this.sent.get(key) ?? xmlValue) === value) return;
        const entity = this.find();
        if (!entity) return;
        call(entity);
        this.sent.set(key, value);
    }

    /** Sets a class for one player (EVERYBODY: for all), or takes it off. */
    private static write(entity: HudLayout, slot: number | null, panelId: string, cls: string, on: boolean) {
        if (slot === null) entity.SetHasClass(panelId, cls, on);
        else entity.SetHasClassForPlayer(slot, panelId, cls, on);
    }

    /** Back to what the XML has. */
    private static revert(entity: HudLayout, slot: number | null, panelId: string, cls: string) {
        if (slot === null) entity.SetHasClass(panelId, cls);
        else entity.SetHasClassForPlayer(slot, panelId, cls);
    }

    /** A class the XML doesn't have there. `slot`: the one player who gets it, or EVERYBODY. */
    setClass(panelId: string, cls: string, on: boolean, slot: number | null = this.owner) {
        this.send(`${panelId}.${cls}@${slot}`, on, false, entity => {
            if (on) LayoutEntity.write(entity, slot, panelId, cls, true);
            else LayoutEntity.revert(entity, slot, panelId, cls);
        });
    }

    /** A panel that is Hidden in the XML, for the owner. */
    show(panelId: string, shown: boolean) {
        this.send(`${panelId} shown`, shown, false, entity => {
            if (shown) LayoutEntity.write(entity, this.owner, panelId, "Hidden", false);
            else LayoutEntity.revert(entity, this.owner, panelId, "Hidden");
        });
    }

    /** `cls` as the panel's class of `group` ("" none) instead of the one before; `xmlCls`: the XML's. */
    setVariant(panelId: string, group: string, cls: string, xmlCls = "") {
        const key = `${panelId}|${group}`;
        this.send(key, cls, xmlCls, entity => {
            const old = this.sent.get(key) as string | undefined ?? xmlCls;
            if (old === xmlCls && old) LayoutEntity.write(entity, this.owner, panelId, old, false);
            else if (old) LayoutEntity.revert(entity, this.owner, panelId, old);
            if (cls === xmlCls && cls) LayoutEntity.revert(entity, this.owner, panelId, cls);
            else if (cls) LayoutEntity.write(entity, this.owner, panelId, cls, true);
        });
    }

    /** A number as the flags `${prefix}0..`: only the ones that differ from what was sent. `slot`: as in setClass. */
    setFlags(panelId: string, prefix: string, code: number, slot: number | null = this.owner) {
        const key = `${panelId}|${prefix}@${slot}`;
        this.send(key, code, 0, entity => {
            const old = this.sent.get(key) as number | undefined ?? 0;
            for (let bit = 0, diff = old ^ code; diff; bit++, diff >>= 1) {
                if (!(diff & 1)) continue;
                if ((code >> bit) & 1) LayoutEntity.write(entity, slot, panelId, `${prefix}${bit}`, true);
                else LayoutEntity.revert(entity, slot, panelId, `${prefix}${bit}`);
            }
        });
    }

    /** `slot`: as in setClass. */
    setText(panelId: string, varName: string, text: string, slot: number | null = this.owner) {
        this.send(`${panelId}:${varName}@${slot}`, text, "", entity => {
            if (slot === null) entity.SetDialogVariableString(panelId, varName, text);
            else entity.SetDialogVariableStringForPlayer(slot, panelId, varName, text);
        });
    }

    /** The host's mouse cursor: with it the layout's buttons can be clicked. */
    setInputCapture(on: boolean) {
        this.send("input", on, false, entity => entity.SetInputCaptureEnabled(HOST_SLOT, on));
    }
}

/** The main layout's frame: the host's settings menu, mouse cursor and hint line, and every player's title at the start. */
class Hud {
    /** The title fades in this long after the start: the layout has to be there first. */
    private static readonly TITLE_DELAY_SECONDS = 0.1;
    private static readonly TITLE_SECONDS = 4;
    /** Player slot -> when its title shows. */
    private static readonly titleTimes = new Map<number, number>();
    private static readonly RELOAD_HINT = "[RELOAD] Open PracticeAim Settings";
    private static readonly MOVE_HINT = "[USE] Confirm Position   ·   [RELOAD] Abort   ·   Click the Box to Pick It Up, Move the Mouse, Click Again to Drop";

    /** The script starts or the player joins. */
    static showTitle(player: CSPlayerController) {
        Hud.titleTimes.set(player.GetPlayerSlot(), Instance.GetGameTime() + Hud.TITLE_DELAY_SECONDS);
    }

    private static drawTitles() {
        const now = Instance.GetGameTime();
        for (const [slot, time] of Hud.titleTimes) {
            const isOver = now >= time + Hud.TITLE_SECONDS;
            mainLayout.setClass("pa_welcome", "Show", now >= time && !isOver, slot);
            if (isOver) Hud.titleTimes.delete(slot);
        }
    }

    static update(hostPawn: CSPlayerPawn | null) {
        Hud.drawTitles();
        mainLayout.show("pa_settings", settings.isOpen);
        mainLayout.setInputCapture(settings.isOpen || overlayMover.isPlacing);
        mainLayout.setClass(OverlayMover.CATCHER_PANEL, "On", overlayMover.isCarrying);
        const reloadOpens = SETTINGS.reload_open_settings.value && !settings.isOpen && hostPawn?.IsAlive() === true;
        const hint = overlayMover.isPlacing ? Hud.MOVE_HINT : reloadOpens ? Hud.RELOAD_HINT : null;
        mainLayout.setClass("pa_hint", "Visible", hint !== null);
        if (hint !== null) mainLayout.setText("pa_hint", "hint_text", hint);      // else it keeps its text while it fades out
    }
}

/** The damage messages on the left of the screen and their history for the FEED page. */
class DamageFeed {
    /** Messages on screen at most (css pa_message_0..19). */
    private static readonly MAX_MESSAGES = 20;
    /** Messages the FEED page keeps. */
    private static readonly MAX_HISTORY = 200;
    /** Fire damage within this many seconds of a player's last one adds up in the same message. */
    private static readonly ADD_UP_SECONDS = 0.5;
    /** The last MAX_HISTORY messages, oldest first. */
    history: DamageMessage[] = [];
    /** The messages on screen, oldest first. */
    private messages: DamageMessage[] = [];
    private dirty = false;

    invalidate() { this.dirty = true; }

    add(name: string, damage: number, icon: string, hitGroup: string) {
        const now = Instance.GetGameTime();
        const burning = icon === "inferno"
            ? this.messages.find(m => m.icon === icon && m.name === name && now - m.time < DamageFeed.ADD_UP_SECONDS) : undefined;
        if (burning) {
            burning.damage += damage;
            burning.time = now;
        } else {
            const message = { name, damage, icon, hitGroup, time: now };
            this.messages.push(message);
            if (this.messages.length > DamageFeed.MAX_MESSAGES) this.messages.shift();
            this.history.push(message);
            if (this.history.length > DamageFeed.MAX_HISTORY) this.history.shift();
        }
        this.dirty = true;
        settingsWindow.onFeedChanged();
    }

    /** FEED's CLEAR: the messages on screen stay until their lifetime ends. */
    clearHistory() { this.history = []; }

    /** A message as text (FEED's DUMP TO CONSOLE). */
    static plainText(m: DamageMessage): string {
        return `[${TextUtil.formatClock(m.time)}] ${m.name} received ${m.damage} damage: ${m.icon}${m.hitGroup && ` ${m.hitGroup}`}`;
    }

    /** A message's parts, in the feed (`slot`: EVERYBODY) or on the host's FEED page. */
    static drawLine(rowId: string, weaponId: string, m: DamageMessage, slot: number | null) {
        mainLayout.setText(rowId, "damage_name", m.name, slot);
        mainLayout.setText(rowId, "damage_amount", String(m.damage), slot);
        mainLayout.setText(rowId, "damage_hit_group", m.hitGroup, slot);
        Weapons.drawIcon(mainLayout, weaponId, m.icon, slot);
    }

    /** Every tick: messages past their lifetime go, and a change is drawn, the newest message at the bottom. */
    update() {
        const now = Instance.GetGameTime();
        const kept = this.messages.filter(m => now - m.time < SETTINGS.message_lifetime.value);
        if (kept.length !== this.messages.length) this.dirty = true;
        this.messages = kept;
        if (!this.dirty) return;
        this.dirty = false;
        for (let i = 0; i < DamageFeed.MAX_MESSAGES; i++) {
            const m = kept[kept.length - 1 - i];
            mainLayout.setClass(`pa_message_${i}`, "Visible", !!m, EVERYBODY);
            if (m) DamageFeed.drawLine(`pa_message_${i}`, `pa_message_weapon_${i}`, m, EVERYBODY);
        }
    }
}

/** Floating damage numbers in the world: they rise for LIFESPAN_SECONDS, then go. */
class FloatingTexts {
    private static readonly LIFESPAN_SECONDS = 1.1;
    private static readonly RISE = 55;
    private static readonly HEIGHT_STANDING = 64;
    private static readonly HEIGHT_DUCKING = 48;
    private counter = 0;
    private texts: FloatingText[] = [];

    clear() {
        for (const text of this.texts) Entities.FireInput({ name: text.name, input: "Kill" });
        this.texts = [];
    }

    spawnDamage(position: Vec3, damage: number, isDucking: boolean) {
        const name = `pa_float_dmg_${++this.counter}`;
        const height = isDucking ? FloatingTexts.HEIGHT_DUCKING : FloatingTexts.HEIGHT_STANDING;
        const x = position.x + (Math.random() * 20 - 10);
        const y = position.y + (Math.random() * 20 - 10);
        const z = position.z + height + Math.random() * 8;
        Console.ServerCommand(`ent_create point_worldtext { targetname "${name}" message "${NBSP}${NBSP}${damage}${NBSP}" ` +
            `origin "${x} ${y} ${z}" color "${DAMAGE_COLORS[SETTINGS.floating_damage_color.value].rgb} 255" font_size 80 ` +
            `world_units_per_pixel 0.125 justify_horizontal 1 justify_vertical 1 reorient_mode 1 enabled 1 fullbright 1 ` +
            `spawnflags 1 angles "0 0 90" }`);
        this.texts.push({ name, startTime: Instance.GetGameTime(), startX: x, startY: y, startZ: z });
    }

    update() {
        if (!SETTINGS.floating_damage_text.value) this.clear();
        const now = Instance.GetGameTime();
        this.texts = this.texts.filter(text => {
            const elapsed = now - text.startTime;
            if (elapsed >= FloatingTexts.LIFESPAN_SECONDS) {
                Entities.FireInput({ name: text.name, input: "Kill" });
                return false;
            }
            const z = text.startZ + elapsed / FloatingTexts.LIFESPAN_SECONDS * FloatingTexts.RISE;
            Entities.FireInput({ name: text.name, input: "SetAbsOrigin", value: `${text.startX} ${text.startY} ${z}` });
            return true;
        });
    }
}

// ============================================================================
// SETTINGS MENU
// ============================================================================
/** Setting values: parsing and changing, and opening the settings menu. */
class Settings {
    private static readonly KEY_BY_LOWER_CASE = new Map<string, SettingKey>(SETTING_KEYS.map(k => [k.toLowerCase(), k]));
    /** The settings menu is open. */
    isOpen = false;

    /** The setting a name means, any case. */
    keyOf(name: string): SettingKey | undefined { return Settings.KEY_BY_LOWER_CASE.get(name.toLowerCase()); }

    /** `--key value --key ...` as pairs; a key without a value gets `raw` undefined. */
    parseArgs(argStr: string): { key: string, raw: string | undefined }[] {
        const tokens = TextUtil.splitArgs(argStr);
        const pairs = [];
        for (let i = 0; i < tokens.length; i++) {
            const key = tokens[i].startsWith("--") ? tokens[i].slice(2) : "";
            if (key === "") continue;
            const next = tokens[i + 1];
            const hasValue = next !== undefined && !next.startsWith("--");
            pairs.push({ key, raw: hasValue ? next : undefined });
            if (hasValue) i++;
        }
        return pairs;
    }

    /** ON / OFF, a choice's name, or the number. */
    formatValue(name: SettingKey, value: boolean | number): string {
        if (typeof value === "boolean") return value ? "ON" : "OFF";
        const s: SettingDef = SETTINGS[name];
        return s.ui?.choices?.[value] ?? String(value);
    }

    openMenu() {
        if (this.isOpen || overlayMover.isPlacing) return;
        this.isOpen = true;
        settingsWindow.invalidate();
        cvarSettings.read();
        recoilCrosshair.read();
        Sounds.play("click");
    }

    closeMenu() {
        if (!this.isOpen) return;
        settingsTransfer.closeExport(true);
        this.isOpen = false;
        Sounds.play("click");
    }

    /** Stores a value of the setting's type (`parseValue`, SETTING_DEFAULTS). */
    assign(name: SettingKey, value: boolean | number) {
        const s: SettingDef = SETTINGS[name];
        s.value = value;
        Console.Log(`> ✓ ${name} = ${value}`);
        settingsWindow.invalidate();
    }

    /** Stores the values that differ, with one click for all. */
    change(...changes: (readonly [SettingKey, boolean | number])[]) {
        const todo = changes.filter(([name, value]) => SETTINGS[name].value !== value);
        if (todo.length === 0) return;
        for (const [name, value] of todo) this.assign(name, value);
        Sounds.play("click");
    }

    printHelp() {
        Console.Log(`\n> ══════ SETTINGS ══════`);
        for (const key of SETTING_KEYS) Console.Log(`> --${key} ${SETTINGS[key].value}   (${SETTINGS[key].type}) ${SETTINGS[key].desc}`);
        Console.Log(`> ═══════════════════════`);
        Console.Log(`> Usage:    pa_settings --setting value [--setting value ...]`);
        Console.Log(`> ═══════════════════════`);
    }

    /** The value `raw` (or a choice's name) gives setting `name`, or the error to print. A boolean without a value turns on. */
    parseValue(name: SettingKey, raw: string | undefined): { value: boolean | number } | { error: string } {
        const s: SettingDef = SETTINGS[name];
        if (s.type === "bool") {
            const value = raw === undefined ? true : TextUtil.parseBool(raw);
            return value === undefined ? { error: `> ✗ --${name} expects true/false.` } : { value };
        }
        const choices = s.ui?.choices, choice = choices?.findIndex(c => c.toLowerCase() === raw?.toLowerCase()) ?? -1;
        if (choice !== -1) return { value: choice };
        const n = s.type === "int" ? parseInt(raw ?? "", 10) : MathUtil.roundToHundredths(parseFloat(raw ?? ""));
        if (isNaN(n)) return { error: `> ✗ --${name} expects ${choices ? `${choices.join(" / ").toLowerCase()} or ` : ""}a number.` };
        if (n < s.min) return { error: `> ✗ --${name} must be ≥ ${s.min}.` };
        if (n > s.max) return { error: `> ✗ --${name} must be ≤ ${s.max}.` };
        return { value: n };
    }

    /** `pa_settings`: prints the settings, or sets the ones named. */
    command(argStr: string) {
        // While TEST reads settings.log, its lines are only compared, not applied.
        if (settingsTransfer.captureSettingsLine(argStr)) return;
        const pairs = this.parseArgs(argStr);
        if (pairs.length === 0) { this.printHelp(); return; }
        for (const { key, raw } of pairs) {
            const name = this.keyOf(key);
            if (!name) { Console.Log(`> ✗ Unknown setting: "${key}".`); continue; }
            const result = this.parseValue(name, raw);
            if ("error" in result) Console.Log(result.error);
            else this.assign(name, result.value);
        }
    }
}

type SettingsWindowPage = "home" | "settings" | "feed" | "changelog";
/** One row of the SETTINGS page: a section heading or a setting. */
type SettingsWindowRow = { kind: "head", title: string } | { kind: "row", key: SettingKey, ui: SettingUi };

/**
 * The settings menu (`pa_settings`), filled from data: SETTINGS from the `ui` of each setting (rows `pa_setting_row_<i>`), FEED
 * from the damage feed's history, CHANGELOG from CHANGELOG, HOME from the HOME_* constants. Drawn on the next tick while it
 * is open and something changed.
 */
class SettingsWindow {
    private static readonly PAGES: readonly SettingsWindowPage[] = ["home", "settings", "feed", "changelog"];
    /** What the layout has room for. */
    private static readonly MAX_ROWS = 24;
    private static readonly MAX_CHOICES = 3;
    private static readonly MAX_FEED_ROWS = 20;
    private static readonly MAX_CHANGELOG_VERSIONS = 10;
    private static readonly MAX_CHANGELOG_LINES = 40;
    private static readonly MAX_HOME_LINKS = 4;
    private static readonly MAX_HOME_SHOUTOUTS = 6;
    private static readonly ROWS = SettingsWindow.buildRows();

    private page: SettingsWindowPage = "home";
    private changelogIndex = 0;
    private feedPage = 0;
    private dirty = true;
    private readonly buttons: Record<string, () => void> = {
        pa_settings_tab_home:      () => this.clickPage("home"),
        pa_settings_tab_settings:  () => this.clickPage("settings"),
        pa_settings_tab_feed:      () => this.clickPage("feed"),
        pa_settings_tab_changelog: () => this.clickPage("changelog"),
        pa_home_version:           () => this.clickPage("changelog"),
        pa_settings_close:         () => settings.closeMenu(),
        pa_settings_export_button: () => settingsTransfer.openExport(),
        pa_settings_export_back:   () => settingsTransfer.closeExport(),
        pa_settings_test:          () => settingsTransfer.runTest(),
        pa_feed_prev:              () => this.turnFeedPage(-1),
        pa_feed_next:              () => this.turnFeedPage(1),
        pa_feed_dump:              () => this.dumpFeed(),
        pa_feed_clear:             () => this.clearFeed(),
    };

    /** A heading before each new section, then its settings, in the order of SETTINGS. */
    private static buildRows(): SettingsWindowRow[] {
        const rows: SettingsWindowRow[] = [];
        let section = "";
        for (const key of SETTING_KEYS) {
            const ui = SETTINGS[key].ui;
            if (!ui) continue;
            if (ui.section !== section) rows.push({ kind: "head", title: ui.section });
            section = ui.section;
            rows.push({ kind: "row", key, ui });
        }
        return rows;
    }

    /** The settings a row sets besides its own (swatch color, MOVE's x / y): its second reset button resets them. */
    private static extrasOf(ui: SettingUi): NumberSettingKey[] {
        return [ui.swatches, ...ui.move ?? []].filter(name => name !== undefined).filter(isNumberSettingKey);
    }

    /** It is drawn again on the next tick while it is open. */
    invalidate() { this.dirty = true; }

    onFeedChanged() { if (this.page === "feed") this.dirty = true; }

    update() {
        if (!this.dirty || !settings.isOpen) return;
        this.dirty = false;
        const L = mainLayout;
        const unsavedCount = settingsTransfer.unsavedCount();
        L.setText("pa_settings", "pa_version", PA_VERSION);
        for (const page of SettingsWindow.PAGES) {
            L.setClass(`pa_settings_tab_${page}`, "Selected", page === this.page);
            L.setClass(`pa_settings_page_${page}`, "Active", page === this.page);
        }
        L.setClass("pa_settings_tab_settings", "Unsaved", unsavedCount > 0);
        if (this.page === "home") this.drawHome();
        else if (this.page === "settings") this.drawRows();
        else if (this.page === "feed") this.drawFeed();
        else this.drawChangelog();
        this.drawFooter(unsavedCount);
        settingsTransfer.drawExportBar();
    }

    private drawHome() {
        const L = mainLayout;
        const page = "pa_settings_page_home";
        // The export bar is taller than the footer: the links make room while it is open.
        L.setClass(page, "ExportOpen", settingsTransfer.exportOpen);
        L.setText(page, "home_intro", HOME_INTRO);
        L.setText(page, "home_about", HOME_ABOUT);
        L.setText(page, "home_tip", SettingsWindow.tipOfTheDay());
        for (let i = 0; i < SettingsWindow.MAX_HOME_LINKS; i++) {
            const id = `pa_home_link_${i}`;
            const link = HOME_LINKS[i];
            L.setClass(id, "Hidden", !link);
            if (!link) continue;
            L.setText(id, "link_name", link.name);
            L.setText(id, "link_text", link.text);
            L.setText(id, "link_url", link.url.replace(/^https?:\/\//, "").replace(/^www\./, ""));
        }
        for (let i = 0; i < SettingsWindow.MAX_HOME_SHOUTOUTS; i++) {
            const id = `pa_home_shout_${i}`;
            const shoutout = HOME_SHOUTOUTS[i];
            L.setClass(id, "Hidden", !shoutout);
            if (!shoutout) continue;
            L.setText(id, "shout_name", shoutout.name);
            L.setText(id, "shout_text", shoutout.text);
        }
    }

    /** One of HOME_TIPS per day, in order: the local day if the game gives the script its time zone, else UTC. */
    private static tipOfTheDay(): string {
        const now = new Date();
        const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 86400000);
        return HOME_TIPS[day % HOME_TIPS.length];
    }

    private drawRows() {
        const L = mainLayout;
        for (let i = 0; i < SettingsWindow.MAX_ROWS; i++) {
            const id = `pa_setting_row_${i}`;
            const row = SettingsWindow.ROWS[i];
            L.setClass(id, "Hidden", !row);
            if (!row) continue;
            L.setClass(id, "Head", row.kind === "head");
            if (row.kind === "head") {
                L.setText(id, "setting_head", row.title);
                continue;
            }
            const { key, ui } = row;
            const value = SETTINGS[key].value;
            L.setText(id, "setting_label", ui.label);
            L.setText(id, "setting_desc", SETTINGS[key].desc);
            L.setText(id, "setting_default", settings.formatValue(key, SETTING_DEFAULTS[key]));
            L.setClass(id, "Modified", value !== SETTING_DEFAULTS[key]);
            L.setClass(id, "ExtrasModified", SettingsWindow.extrasOf(ui).some(k => SETTINGS[k].value !== SETTING_DEFAULTS[k]));
            const choices = typeof value === "boolean" ? ["OFF", "ON"] : ui.choices;
            L.setClass(id, "KindSwitch", choices !== undefined);
            L.setClass(id, "KindStep", choices === undefined);
            L.setClass(id, "HasMove", ui.move !== undefined);
            L.setClass(id, "HasSwatches", ui.swatches !== undefined);
            if (choices) {
                for (let c = 0; c < SettingsWindow.MAX_CHOICES; c++) {
                    const button = `pa_setting_${i}_choice_${c}`;
                    L.setClass(button, "Hidden", c >= choices.length);
                    if (c >= choices.length) continue;
                    L.setText(id, `setting_choice_${c}`, choices[c]);
                    L.setClass(button, "Selected", Number(value) === c);
                }
            } else {
                L.setText(id, "setting_value", settings.formatValue(key, value));
                L.setText(id, "setting_unit", ui.unit ?? "");
            }
            if (ui.swatches === undefined) continue;
            const [color] = SettingsWindow.extrasOf(ui);
            DAMAGE_COLORS.forEach((_, c) => L.setClass(`pa_setting_${i}_swatch_${c}`, "Selected", SETTINGS[color].value === c));
            L.setVariant(`pa_setting_${i}_chip`, "color", `PaSettingColor--${SETTING_DEFAULTS[color]}`);      // the default color
        }
    }

    private feedPageCount(): number { return Math.max(1, Math.ceil(damageFeed.history.length / SettingsWindow.MAX_FEED_ROWS)); }

    /** FEED: count, pager, and the page's messages, newest first. */
    private drawFeed() {
        const L = mainLayout;
        const list = damageFeed.history;
        const pages = this.feedPageCount();
        this.feedPage = Math.min(this.feedPage, pages - 1);
        const count = list.length === 0 ? "No messages yet" : `${list.length} ${list.length === 1 ? "message" : "messages"} · newest first`;
        L.setText("pa_settings_page_feed", "feed_count", count);
        L.setText("pa_settings_page_feed", "feed_page", TextUtil.ofTotal(this.feedPage + 1, pages));
        L.setClass("pa_feed_pager", "Hidden", pages <= 1);
        for (let i = 0; i < SettingsWindow.MAX_FEED_ROWS; i++) {
            const id = `pa_feed_${i}`;
            const m = list[list.length - 1 - (this.feedPage * SettingsWindow.MAX_FEED_ROWS + i)];
            L.setClass(id, "Hidden", !m);
            if (!m) continue;
            L.setText(id, "feed_clock", TextUtil.formatClock(m.time));
            DamageFeed.drawLine(id, `pa_feed_weapon_${i}`, m, HOST_SLOT);
        }
    }

    /** A version's lines: a NEW / CHANGED / FIXED heading before each group that has items, then the items. */
    private static changelogLines(entry: ChangelogEntry): { group: string, text: string, head: boolean }[] {
        const lines: { group: string, text: string, head: boolean }[] = [];
        for (const group of ["new", "changed", "fixed"] as const) {
            const items = entry[group];
            if (!items) continue;
            lines.push({ group, text: group.toUpperCase(), head: true });
            for (const text of items) lines.push({ group, text, head: false });
        }
        return lines;
    }

    private drawChangelog() {
        const L = mainLayout;
        for (let i = 0; i < SettingsWindow.MAX_CHANGELOG_VERSIONS; i++) {
            const id = `pa_changelog_version_${i}`;
            const entry = CHANGELOG[i];
            L.setClass(id, "Hidden", !entry);
            if (!entry) continue;
            L.setText(id, "changelog_version", entry.version);
            L.setText(id, "changelog_date", entry.date);
            L.setClass(id, "Selected", i === this.changelogIndex);
            L.setClass(id, "Latest", i === 0);
        }
        const entry = CHANGELOG[this.changelogIndex];
        L.setText("pa_settings_page_changelog", "changelog_title", entry.version);
        L.setText("pa_settings_page_changelog", "changelog_title_date", entry.date);
        const lines = SettingsWindow.changelogLines(entry);
        for (let i = 0; i < SettingsWindow.MAX_CHANGELOG_LINES; i++) {
            const id = `pa_changelog_line_${i}`;
            const line = lines[i];
            L.setClass(id, "Hidden", !line);
            if (!line) continue;
            L.setText(id, "changelog_text", line.text);
            L.setClass(id, "Head", line.head);
            L.setVariant(id, "group", `PaChangelog__Line--${line.group}`);
        }
    }

    private drawFooter(unsavedCount: number) {
        const L = mainLayout;
        const changedFromDefault = SETTING_KEYS.some(k => SETTINGS[k].value !== SETTING_DEFAULTS[k]);
        const text = unsavedCount > 0 ? `${unsavedCount} ${unsavedCount === 1 ? "change" : "changes"} not exported yet`
            : changedFromDefault ? "Everything is exported to settings.log" : "All settings are at their default";
        L.setText("pa_settings_footer", "settings_status", text);
        L.setClass("pa_settings_footer", "Unsaved", unsavedCount > 0);
        L.setClass("pa_settings_footer", "Saved", unsavedCount === 0 && changedFromDefault);
    }

    handleClick(buttonId: string) {
        const fixed = this.buttons[buttonId];
        if (fixed) { fixed(); return; }
        const [, kind, index, action] = /^pa_(setting|changelog_version|home_link)_(\d+)(?:_(\w+))?$/.exec(buttonId) ?? [];
        if (kind === "setting") this.clickRow(Number(index), action);
        else if (kind === "changelog_version") this.selectChangelogVersion(Number(index));
        else if (kind === "home_link") this.printLink(Number(index));
    }

    private clicked() {
        this.dirty = true;
        Sounds.play("click");
    }

    private clickPage(page: SettingsWindowPage) {
        if (page === this.page) return;
        this.page = page;
        this.clicked();
    }

    private selectChangelogVersion(index: number) {
        if (index === this.changelogIndex) return;
        this.changelogIndex = index;
        this.clicked();
    }

    /** A HOME link: its address in the console. */
    private printLink(index: number) {
        const link = HOME_LINKS[index];
        Console.Log(`> ${link.name}: ${link.url}`);
        ConsoleUtil.hostCommand("showconsole");
        Sounds.play("click");
    }

    private turnFeedPage(dir: number) {
        const page = MathUtil.clamp(this.feedPage + dir, 0, this.feedPageCount() - 1);
        if (page === this.feedPage) return;
        this.feedPage = page;
        this.clicked();
    }

    /** DUMP TO CONSOLE: the messages, oldest first; then the console opens. */
    private dumpFeed() {
        Console.Log(`> ══════ FEED · ${damageFeed.history.length} ══════`);
        for (const m of damageFeed.history) Console.Log(DamageFeed.plainText(m));
        ConsoleUtil.hostCommand("showconsole");
        Sounds.play("click");
    }

    private clearFeed() {
        damageFeed.clearHistory();
        this.clicked();
    }

    private clickRow(index: number, action: string) {
        const row = SettingsWindow.ROWS[index];
        if (row?.kind !== "row") return;
        const { key, ui } = row;
        const s: SettingDef = SETTINGS[key];
        const extras = SettingsWindow.extrasOf(ui);
        const choice = Number(action.slice("choice_".length));
        if (action.startsWith("choice_")) settings.change([key, s.type === "bool" ? choice === 1 : choice]);
        else if (action === "reset") settings.change([key, SETTING_DEFAULTS[key]]);
        else if (action === "extras_reset") settings.change(...extras.map(k => [k, SETTING_DEFAULTS[k]] as const));
        else if (action === "move") overlayMover.start([extras[0], extras[1]]);
        else if (action.startsWith("swatch_")) settings.change([extras[0], Number(action.slice("swatch_".length))]);
        else if (s.type !== "bool") settings.change([key, MathUtil.clamp(MathUtil.roundToHundredths(s.value + (action === "decrease" ? -s.step : s.step)), s.min, s.max)]);
    }
}

/**
 * settings.log (cfg/practiceaim/): the settings that differ from their default, run at every map start. EXPORT SETTINGS echoes
 * it into the console for "Save to Log"; TEST runs it again (exec_async) and compares its lines. File: `practiceaim
 * --settings_begin <count> <checksum>`, `pa_settings --name value ...` lines, `practiceaim --settings_end`.
 */
class SettingsTransfer {
    static readonly FILE = "practiceaim/settings.log";        // below cfg/
    /** No `--settings_end` this long after the last line: the file is cut off. */
    private static readonly STALL_SECONDS = 2.0;
    private static readonly DAMAGED = "settings.log is incomplete or damaged.";

    exportOpen = false;
    private exportLines: string[] = [];
    private exportDelayTicks = 0;
    private exportCount = 0;
    /** What settings.log holds as far as the script knows: loaded at map start, exported last, or read by TEST. */
    private fileValues: SettingValues = { ...SETTING_DEFAULTS };
    /** Reading the file: at map start ("load") or by TEST ("verify"). */
    private readPhase: "idle" | "awaitBegin" | "reading" = "idle";
    private readMode: "load" | "verify" = "load";
    private readTicksLeft = 0;
    private readLastLineTime = 0;
    private readExpected = 0;
    private readChecksum = "";
    private readPairs: { key: string, raw: string | undefined }[] = [];
    /** The last TEST's result; while a TEST reads, the line keeps the previous one. */
    private testState: "idle" | "ok" | "fail" = "idle";
    private testMessage = "";

    /** How many settings' values are not what settings.log holds. */
    unsavedCount(): number { return SETTING_KEYS.filter(k => SETTINGS[k].value !== this.fileValues[k]).length; }

    /** `name=value;` for every pair, in file order: what the checksum is made of. */
    private static checksumText(pairs: { key: string, raw: string | undefined }[]): string {
        return pairs.map(p => `${p.key}=${p.raw ?? ""};`).join("");
    }

    private static buildExportLines(changedKeys: SettingKey[]): string[] {
        const pairs = changedKeys.map(key => ({ key: key as string, raw: String(SETTINGS[key].value) }));
        const body: string[] = [];
        for (const p of pairs) {
            const add = ` --${p.key} ${p.raw}`;
            const last = body[body.length - 1];
            if (last !== undefined && `echoln ${last}${add}`.length <= ConsoleUtil.MAX_COMMAND_LENGTH) body[body.length - 1] += add;
            else body.push(`pa_settings${add}`);
        }
        return [
            ConsoleFile.header("settings.log", "Change settings in the settings menu, then export again."),
            `// Only settings that differ from the default are listed. It loads at every map start.`,
            `practiceaim --settings_begin ${pairs.length} ${TextUtil.checksum(SettingsTransfer.checksumText(pairs))}`,
            ...body,
            `practiceaim --settings_end`,
        ];
    }

    openExport() {
        if (this.exportOpen) return;
        const changedKeys = SETTING_KEYS.filter(k => SETTINGS[k].value !== SETTING_DEFAULTS[k]);
        this.exportLines = SettingsTransfer.buildExportLines(changedKeys);
        this.exportCount = changedKeys.length;
        this.exportDelayTicks = ConsoleFile.CLEAR_DELAY_TICKS;
        this.exportOpen = true;
        this.testState = "idle";
        // What was just written is what settings.log will hold once saved: the footer counts no changes now.
        this.fileValues = currentValues();
        ConsoleFile.startWriting();
        settingsWindow.invalidate();
        Sounds.play("click");
    }

    closeExport(quiet = false) {
        if (!this.exportOpen) return;
        this.exportOpen = false;
        this.exportDelayTicks = 0;
        ConsoleFile.stopWriting();
        settingsWindow.invalidate();
        if (!quiet) Sounds.play("click");
    }

    drawExportBar() {
        const L = mainLayout;
        L.setClass("pa_settings_export", "Active", this.exportOpen);
        L.setClass("pa_settings_footer", "Hidden", this.exportOpen);
        const n = this.exportCount;
        L.setText("pa_settings_export", "export_count", n === 0 ? "every setting is at its default, so the file stays empty"
            : n === 1 ? "only the 1 setting that differs from its default is saved"
            : `only the ${n} settings that differ from their default are saved`);
        const message = this.testState === "idle" ? "Reads settings.log back to check if it was saved correctly." : this.testMessage;
        L.setText("pa_settings_export", "test_result", message);
        L.setClass("pa_settings_export", "TestOk", this.testState === "ok");
        L.setClass("pa_settings_export", "TestFail", this.testState === "fail");
    }

    update() {
        if (this.exportDelayTicks > 0 && --this.exportDelayTicks === 0) {
            for (const line of this.exportLines) ConsoleFile.writeLine(line);
            ConsoleFile.fillUp(this.exportLines.length);
            ConsoleUtil.hostCommand("showconsole");
        }
        if (this.readPhase === "awaitBegin" && --this.readTicksLeft === 0) {
            this.readPhase = "idle";
            this.finishTest(false, "✗ settings.log was not found in csgo/cfg/practiceaim.");
        } else if (this.readPhase === "reading" && Instance.GetGameTime() - this.readLastLineTime > SettingsTransfer.STALL_SECONDS) {
            this.readPhase = "idle";
            this.reportDamaged();
        }
    }

    runTest() {
        if (!this.exportOpen || this.readPhase !== "idle") return;
        this.readMode = "verify";
        this.readPhase = "awaitBegin";
        this.readTicksLeft = ConsoleFile.READ_START_TIMEOUT_TICKS;
        // The console is still open from the export: closed, so the result can be seen.
        ConsoleUtil.hostCommand("hideconsole");
        ConsoleFile.read(SettingsTransfer.FILE);
        Sounds.play("click");
    }

    private finishTest(ok: boolean, message: string) {
        this.readMode = "load";
        this.testState = ok ? "ok" : "fail";
        this.testMessage = message;
        settingsWindow.invalidate();
        Sounds.play(ok ? "success" : "error");
    }

    private reportDamaged() {
        if (this.readMode === "verify") this.finishTest(false, `✗ ${SettingsTransfer.DAMAGED} Save it again, then test.`);
        else Console.Log(`> ${SettingsTransfer.DAMAGED}`);
    }

    /** `practiceaim --settings_begin <count> <checksum>`: TEST waits for it, otherwise (map start) the file is being loaded. */
    onBegin(count: string, checksum: string) {
        this.readPhase = "reading";
        this.readExpected = parseInt(count, 10);
        this.readChecksum = checksum;
        this.readPairs = [];
        this.readLastLineTime = Instance.GetGameTime();
    }

    /** A `pa_settings` line while the file is read: its pairs are collected. True if it must not change the settings (TEST). */
    captureSettingsLine(argStr: string): boolean {
        if (this.readPhase !== "reading") return false;
        this.readPairs.push(...settings.parseArgs(argStr));
        this.readLastLineTime = Instance.GetGameTime();
        return this.readMode === "verify";
    }

    /** `practiceaim --settings_end` */
    onEnd() {
        if (this.readPhase !== "reading") return;
        this.readPhase = "idle";
        const intact = this.readPairs.length === this.readExpected
            && TextUtil.checksum(SettingsTransfer.checksumText(this.readPairs)) === this.readChecksum;
        if (!intact) { this.reportDamaged(); return; }
        // What the file holds: its pairs over the defaults.
        const values = { ...SETTING_DEFAULTS };
        for (const { key, raw } of this.readPairs) {
            const name = settings.keyOf(key);
            if (!name) continue;
            const parsed = settings.parseValue(name, raw);
            if ("value" in parsed) values[name] = parsed.value;
        }
        this.fileValues = values;
        settingsWindow.invalidate();
        if (this.readMode === "load") return;
        const differ = SETTING_KEYS.filter(k => values[k] !== SETTINGS[k].value);
        if (differ.length === 0) {
            this.finishTest(true, "✓ settings.log was saved correctly. It loads at every map start.");
            return;
        }
        const names = differ.map(k => SETTINGS[k].ui?.label ?? k);
        const list = names.length > 4 ? `${names.slice(0, 4).join(", ")} and ${names.length - 4} more` : names.join(", ");
        this.finishTest(false, `✗ ${differ.length} ${differ.length === 1 ? "setting differs" : "settings differ"}: ${list}. Save it again, then test.`);
    }
}

/**
 * MOVE in an overlay's row (strafe graph, keypress overlay): the settings menu closes and the overlay gets a box. A click on
 * it picks the overlay up (+pa_remapmouse: the mouse axes run pa_mouse_x / pa_mouse_y), a click anywhere (the full-screen
 * catcher) drops it; [USE] keeps the position, [RELOAD] doesn't.
 */
class OverlayMover {
    static readonly CATCHER_PANEL = "pa_move_catcher";
    /** Bits of an offset without its sign (css .PaShift--0..10). */
    private static readonly SHIFT_BITS = 11;
    /** The overlay being placed. */
    private target: OffsetKeys | null = null;
    /** It is picked up and follows the mouse. */
    isCarrying = false;
    /** Where it is dragged to (fractional: slow mouse movement is not lost). */
    private x = 0;
    private y = 0;

    get isPlacing(): boolean { return this.target !== null; }

    isMoving(overlay: OffsetKeys): boolean { return this.target?.[0] === overlay[0]; }

    /** An overlay's offset: where it is dragged to while it is placed, else its settings. */
    private offsetOf(overlay: OffsetKeys): { x: number, y: number } {
        if (this.isMoving(overlay)) return { x: Math.round(this.x), y: Math.round(this.y) };
        return { x: SETTINGS[overlay[0]].value, y: SETTINGS[overlay[1]].value };
    }

    start(overlay: OffsetKeys) {
        this.x = SETTINGS[overlay[0]].value;
        this.y = SETTINGS[overlay[1]].value;
        settings.closeMenu();
        this.target = overlay;
    }

    /** pa_mouse_x / pa_mouse_y: several times per tick. */
    addMouseDelta(dx: number, dy: number) {
        if (!this.isCarrying || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
        this.x = MathUtil.clamp(this.x + dx, OVERLAY_MIN_OFFSET, OVERLAY_MAX_OFFSET);
        this.y = MathUtil.clamp(this.y + dy, OVERLAY_MIN_OFFSET, OVERLAY_MAX_OFFSET);
    }

    /** A click on the box (pick up) or on the catcher (drop). */
    handleClick() { if (this.target) this.setCarrying(!this.isCarrying); }

    private setCarrying(on: boolean) {
        if (on === this.isCarrying) return;
        this.isCarrying = on;
        Console.ServerCommand(on ? "+pa_remapmouse" : "-pa_remapmouse");
    }

    /** `confirm`: the position is kept. Then the settings menu is back (not at shutdown). */
    finish(confirm: boolean, reopenSettings: boolean) {
        const target = this.target;
        if (!target) return;
        const { x, y } = this.offsetOf(target);
        this.setCarrying(false);
        this.target = null;
        if (confirm) {
            settings.assign(target[0], x);
            settings.assign(target[1], y);
        }
        if (reopenSettings) settings.openMenu();
    }

    /**
     * The host's overlay's offset as classes: its sign on `root` (NegX / NegY), its bits (X / Y) on the whole-screen panels
     * `${shiftPrefix}<bit>`.
     */
    drawOffset(layout: LayoutEntity, root: string, shiftPrefix: string, overlay: OffsetKeys) {
        const { x, y } = this.offsetOf(overlay);
        layout.setClass(root, "NegX", x < 0);
        layout.setClass(root, "NegY", y < 0);
        for (let bit = 0; bit < OverlayMover.SHIFT_BITS; bit++) {
            layout.setClass(`${shiftPrefix}${bit}`, "X", ((Math.abs(x) >> bit) & 1) === 1);
            layout.setClass(`${shiftPrefix}${bit}`, "Y", ((Math.abs(y) >> bit) & 1) === 1);
        }
    }

    /** The host's overlay's box while it is placed. */
    drawBox(layout: LayoutEntity, boxPanel: string, overlay: OffsetKeys) {
        const isMoving = this.isMoving(overlay);
        layout.setClass(boxPanel, "On", isMoving);
        layout.setClass(boxPanel, "Selected", isMoving && this.isCarrying);
        if (!isMoving) return;
        const { x, y } = this.offsetOf(overlay);
        layout.setText(boxPanel, "move_pos", `X ${x}   Y ${y}`);
    }
}

/** [RELOAD] opens and closes the settings menu (reload_open_settings: only closes it); [USE] / [RELOAD] while an overlay is placed. */
class MenuInput {
    /** [USE] opens the buy menu in a buy zone: closed again on the next tick. */
    private closesBuyMenu = false;
    /** pa_menuopen was fired last, not pa_menuclose: the cfg's aliases let ESC run -pa_menu while the menu is open. */
    private escActive = false;

    update(pawn: CSPlayerPawn | null) {
        if (this.closesBuyMenu) Console.ClientCommand(HOST_SLOT, "buymenu 0");
        this.closesBuyMenu = false;
        if (!pawn) return;
        const use = pawn.WasInputJustPressed(CSInputs.USE);
        const reload = pawn.WasInputJustPressed(CSInputs.RELOAD);
        if (overlayMover.isPlacing) {
            this.closesBuyMenu = use;
            if (use || reload) overlayMover.finish(use, true);
        } else if (settings.isOpen) {
            this.closesBuyMenu = use;
            if (reload) this.closeTop();
        } else if (reload && SETTINGS.reload_open_settings.value && !pawn.IsBuyMenuOpen()) settings.openMenu();
    }

    /** -pa_menu: MOVE is aborted (the menu comes back), else the export bar closes, else the menu. */
    closeTop() {
        if (overlayMover.isPlacing) overlayMover.finish(false, true);
        else if (settingsTransfer.exportOpen) settingsTransfer.closeExport();
        else settings.closeMenu();
    }

    /** Once per tick: esc_close_settings. */
    updateEsc() {
        const active = SETTINGS.esc_close_settings.value && (settings.isOpen || overlayMover.isPlacing);
        if (active === this.escActive) return;
        this.escActive = active;
        Console.ServerCommand(active ? "pa_menuopen" : "pa_menuclose");
    }
}

// ============================================================================
// SPREAD CIRCLE
// ============================================================================
/** A client cvar CvarReader reads: the whole numbers it may have and the command that answers (one character keeps the lines short). */
type ClientCvar = { readonly name: string, readonly values: readonly number[], readonly answer: string };
type CvarValues = ReadonlyMap<ClientCvar, number>;
type CvarRead = {
    cvars: readonly ClientCvar[], done: (values: CvarValues) => void, values: Map<ClientCvar, number>,
    /** Lines to send, answers to come, ticks until those that don't come are given up. */
    lines: string[], answersLeft: number, ticksLeft: number,
    /** Asked for every value, not only for those seen before. */
    isInFull: boolean,
};

/**
 * Reads client cvars of the host. Scripts can't, but `toggle <cvar> ";<miss>" 0 ";<answer> 0" 1 ";<answer> 1" ...` runs the entry
 * after the current value as a command, or the first one if the value isn't listed. Numbers in answers are base 36 (shorter). A cvar
 * is asked for the values it had in earlier reads first: one line instead of up to 137.
 */
class CvarReader {
    static readonly MISS_COMMAND = "ɭ";
    /** Arguments a console line holds at most. */
    private static readonly MAX_ARGS = 64;
    /** The game ran the first 33,155 bytes of a tick's lines and dropped the rest: about half of that per tick. */
    private static readonly BATCH_BYTES = 16000;
    /** Without all answers this long after the last line, what came back is all there is. */
    private static readonly TIMEOUT_TICKS = 32;
    /** `toggle` prints the cvar: the Console log channel is quiet until this long after the last line. */
    private static readonly QUIET_TICKS = 8;
    /** The first one runs, the others wait. */
    private readonly reads: CvarRead[] = [];
    /** The values each cvar had so far. */
    private readonly seen = new Map<ClientCvar, Set<number>>();
    private quietTicksLeft = 0;

    /** `done` gets the values some ticks later, without those that aren't listed. */
    read(cvars: readonly ClientCvar[], done: (values: CvarValues) => void) {
        this.reads.push({ cvars, done, values: new Map(), lines: [], answersLeft: 0, ticksLeft: 0, isInFull: false });
        if (this.reads.length === 1) this.ask(cvars);
    }

    /** Sends the lines about `cvars` for the first read. */
    private ask(cvars: readonly ClientCvar[]) {
        const read = this.reads[0];
        read.lines = cvars.flatMap(cvar => CvarReader.linesOf(cvar, (read.isInFull ? undefined : this.seen.get(cvar)) ?? cvar.values));
        read.answersLeft = read.lines.length;
        read.ticksLeft = CvarReader.TIMEOUT_TICKS;
        this.sendBatch();
    }

    private static linesOf(cvar: ClientCvar, values: Iterable<number>): string[] {
        // An on/off cvar has both its values listed, and the game prints an error for what it can't take as one.
        const isSwitch = String(cvar.values) === "0,1";
        const start = isSwitch ? `toggle ${cvar.name}` : `toggle ${cvar.name} ";${CvarReader.MISS_COMMAND}"`;
        const startBytes = TextUtil.byteLength(start);
        const lines: string[] = [];
        let line = start, bytes = startBytes, args = 3;
        for (const value of isSwitch ? cvar.values : values) {
            const pair = ` ${value} ";${cvar.answer} ${value.toString(36)}"`;
            const pairBytes = TextUtil.byteLength(pair);
            if (args + 2 > CvarReader.MAX_ARGS || bytes + pairBytes > ConsoleUtil.MAX_COMMAND_LENGTH) {
                lines.push(line);
                line = start;
                bytes = startBytes;
                args = 3;
            }
            line += pair;
            bytes += pairBytes;
            args += 2;
        }
        return [...lines, line];
    }

    /** The first read's next lines, up to BATCH_BYTES. */
    private sendBatch() {
        if (this.quietTicksLeft === 0) Console.ServerCommand("log_flags Console +donotecho");
        this.quietTicksLeft = CvarReader.QUIET_TICKS;
        const { lines } = this.reads[0];
        for (let bytes = 0; lines.length > 0 && bytes + ConsoleUtil.MAX_COMMAND_LENGTH <= CvarReader.BATCH_BYTES;) {
            const line = lines.shift()!;
            bytes += TextUtil.byteLength(line);
            Console.ServerCommand(line);
        }
    }

    /** A line's answer: the cvar has this value; without one (MISS_COMMAND): it isn't in that line. */
    onAnswer(cvar?: ClientCvar, value = "") {
        const read = this.reads[0];
        if (!read) return;
        read.answersLeft--;
        if (!cvar) return;
        const n = parseInt(value, 36);
        read.values.set(cvar, n);
        this.seen.set(cvar, (this.seen.get(cvar) ?? new Set()).add(n));
    }

    /** Once per tick. */
    update() {
        if (this.quietTicksLeft > 0 && --this.quietTicksLeft === 0) Console.ServerCommand("log_flags Console -donotecho");
        const read = this.reads[0];
        if (!read) return;
        if (read.lines.length > 0) { this.sendBatch(); return; }
        if (read.answersLeft > 0 && --read.ticksLeft > 0) return;
        const changed = read.isInFull ? [] : read.cvars.filter(cvar => !read.values.has(cvar) && this.seen.has(cvar));
        if (changed.length > 0) {
            read.isInFull = true;
            this.ask(changed);
            return;
        }
        this.reads.shift();
        if (this.reads.length > 0) this.ask(this.reads[0].cvars);
        read.done(read.values);
    }
}

/** The settings that are client cvars: the game's spread circle (RecoilCrosshair lets it follow the recoil), its bullet holes and blood. */
const SETTING_CVARS = {
    show_spread:      { name: "weapon_debug_spread_show", values: [0, 1], answer: "pa_spread_is" },
    show_game_decals: { name: "r_csgo_render_decals",     values: [0, 1], answer: "pa_decals_are" },
} satisfies Partial<Record<BoolSettingKey, ClientCvar>>;
type CvarSettingKey = keyof typeof SETTING_CVARS;

/** Keeps SETTING_CVARS and their settings the same. The settings' defaults are the game's. */
class CvarSettings {
    private static readonly KEYS = Object.keys(SETTING_CVARS) as CvarSettingKey[];
    /** The cvars' values, as last set or read. */
    private readonly isOn = new Map<CvarSettingKey, boolean>(CvarSettings.KEYS.map(key => [key, SETTINGS[key].value]));

    /** When the settings menu opens, the settings take the cvars' values (they may have been set in the console). */
    read() {
        cvarReader.read(Object.values(SETTING_CVARS), values => {
            for (const key of CvarSettings.KEYS) {
                // No answer (sv_cheats 0): the default.
                SETTINGS[key].value = (values.get(SETTING_CVARS[key]) ?? Number(SETTING_DEFAULTS[key])) === 1;
                this.isOn.set(key, SETTINGS[key].value);
            }
            settingsWindow.invalidate();
        });
    }

    /** Once per tick: the cvars follow the settings. */
    update() { for (const key of CvarSettings.KEYS) this.set(key, SETTINGS[key].value); }

    /** `-practiceaim`: the game's defaults again. */
    clear() { for (const key of CvarSettings.KEYS) this.set(key, SETTING_DEFAULTS[key] === true); }

    private set(key: CvarSettingKey, on: boolean) {
        if (this.isOn.get(key) === on) return;
        this.isOn.set(key, on);
        ConsoleUtil.hostCommand(`${SETTING_CVARS[key].name} ${on ? 1 : 0}`);
    }
}

/** cl_crosshairstyle: only a dot. */
const DOT_STYLE = 6;
/**
 * The cvars of the host's crosshair that CrosshairCopy draws (fill: the bars and the dot, line: their outline) and RecoilCrosshair
 * changes (gap, recoil, height). Sizes are pixels of a `height` high screen, the game scales them to his. Whenever one changes, it sets
 * `height` to his screen's.
 */
const CROSSHAIR_CVARS = {
    style:     { name: "cl_crosshairstyle",          values: MathUtil.range(0, 9),      answer: "ɐ" },
    recoil:    { name: "cl_crosshair_recoil",        values: [0, 1],                    answer: "ɒ" },
    height:    { name: "cl_crosshair_screen_height", values: MathUtil.range(240, 4320), answer: "ɘ" },
    gap:       { name: "cl_crosshair_gap",           values: MathUtil.range(-100, 100), answer: "ɚ" },
    length:    { name: "cl_crosshair_length",        values: MathUtil.range(0, 255),    answer: "ɜ" },
    thickness: { name: "cl_crosshair_thickness",     values: MathUtil.range(0, 32),     answer: "ɝ" },
    outline:   { name: "cl_crosshair_drawoutline",   values: [0, 1, 2],                 answer: "ɞ" },
    dot:       { name: "cl_crosshairdot",            values: [0, 1],                    answer: "ɟ" },
    tStyle:    { name: "cl_crosshair_t",             values: [0, 1],                    answer: "ɡ" },
    fillRed:   { name: "cl_crosshaircolor_r",        values: MathUtil.range(0, 255),    answer: "ɢ" },
    fillGreen: { name: "cl_crosshaircolor_g",        values: MathUtil.range(0, 255),    answer: "ɤ" },
    fillBlue:  { name: "cl_crosshaircolor_b",        values: MathUtil.range(0, 255),    answer: "ɥ" },
    fillAlpha: { name: "cl_crosshaircolor_a",        values: MathUtil.range(0, 255),    answer: "ɦ" },
    lineRed:   { name: "cl_crosshairoutline_r",      values: MathUtil.range(0, 255),    answer: "ɨ" },
    lineGreen: { name: "cl_crosshairoutline_g",      values: MathUtil.range(0, 255),    answer: "ɩ" },
    lineBlue:  { name: "cl_crosshairoutline_b",      values: MathUtil.range(0, 255),    answer: "ɪ" },
    lineAlpha: { name: "cl_crosshairoutline_a",      values: MathUtil.range(0, 255),    answer: "ɫ" },
} satisfies Record<string, ClientCvar>;

/** A copy of the host's crosshair in the middle of the screen, drawn by the HUD (css: crosshair.py): a dot if it is one, else a static cross whatever its style is. */
class CrosshairCopy {
    private static readonly PANEL = "pa_crosshair";
    private static readonly HUD_HEIGHT = 1080;
    /** css: the last step of the gap and the length, of the thickness, of its part left of the middle, of a color channel, of the opacity. */
    private static readonly LAST_SIZE = 127;
    private static readonly LAST_THICKNESS = 63;
    private static readonly LAST_BEFORE = 31;
    private static readonly LAST_COLOR = 31;
    private static readonly LAST_FADE = 15;

    show(shown: boolean) { mainLayout.show(CrosshairCopy.PANEL, shown); }

    /** `screenHeight`: of his screen, in pixels. */
    draw(values: CvarValues, screenHeight: number) {
        const C = CrosshairCopy;
        const get = (key: keyof typeof CROSSHAIR_CVARS) => values.get(CROSSHAIR_CVARS[key])!;
        const flags = (panelId: string, name: string, step: number, last: number) =>
            mainLayout.setFlags(panelId, `PaCrosshair${name}--b`, MathUtil.clamp(step, 0, last));
        const onScreen = (key: "gap" | "length" | "thickness") => Math.round(get(key) * screenHeight / get("height"));
        // Twice the HUD pixels: whole ones if the game rounds them to this many pixels again, else a third more (one step).
        const steps = (pixels: number) => {
            const size = pixels * C.HUD_HEIGHT / screenHeight, whole = Math.round(size);
            return Math.round(whole * screenHeight / C.HUD_HEIGHT) === pixels ? 2 * whole : 2 * Math.floor(size) + 1;
        };
        const isNone = get("thickness") === 0, thickness = Math.max(1, onScreen("thickness")), length = onScreen("length");
        // The middle of an odd one is the pixel left of and over the middle of the screen. The gap counts from the middle, the bars never overlap.
        const before = Math.ceil(thickness / 2);
        flags(C.PANEL, "Thickness", steps(thickness), C.LAST_THICKNESS);
        flags(C.PANEL, "Before", steps(before), C.LAST_BEFORE);
        flags(C.PANEL, "Gap", steps(Math.max(onScreen("gap"), before)), C.LAST_SIZE);
        flags(C.PANEL, "Length", steps(length), C.LAST_SIZE);
        const isDot = get("style") === DOT_STYLE;
        const classes = {
            Odd: thickness % 2 === 1,
            Fine: steps(1) === 1,
            NoLine: get("outline") === 0,
            HalfLine: get("outline") === 2,
            NoBars: isNone || isDot || length === 0,
            NoDot: isNone || (!isDot && get("dot") === 0),
            NoTop: get("tStyle") === 1,
        };
        for (const [cls, on] of Object.entries(classes)) mainLayout.setClass(C.PANEL, cls, on);
        for (const layer of ["fill", "line"] as const) {
            const panelId = `${C.PANEL}_${layer}`;
            flags(panelId, "Fade", Math.round((1 - get(`${layer}Alpha`) / 255) * C.LAST_FADE), C.LAST_FADE);
            for (const color of ["Red", "Green", "Blue"] as const) {
                flags(`${panelId}_${color.toLowerCase()}`, color, Math.round(get(`${layer}${color}`) * C.LAST_COLOR / 255), C.LAST_COLOR);
            }
        }
    }
}

/**
 * show_spread: while the host shoots, his crosshair follows the recoil, and with it the game's spread circle; the crosshair itself is
 * hidden and the HUD shows a copy of it in the center. The game saves the crosshair's cvars in his config: they are only changed from
 * the first shot until HOLD_TICKS after the last one, and what is set back is read right before.
 */
class RecoilCrosshair {
    /** Until the recoil has settled: after half of it the circle would still jump 40 px to the center. */
    private static readonly HOLD_TICKS = 32;
    /** The HUD shows a change this many ticks after a cvar does: the copy comes before the crosshair goes, and goes after it is back. */
    private static readonly HUD_DELAY_TICKS = 3;
    /** Off every screen. `crosshair 0` hides the spread circle too. */
    private static readonly HIDDEN_GAP = 3840;
    /** In the order they are set back: the gap changes the height. */
    private static readonly CHANGED = [CROSSHAIR_CVARS.gap, CROSSHAIR_CVARS.recoil, CROSSHAIR_CVARS.height];
    private readonly copy = new CrosshairCopy();
    private wasOn = false;
    /** His crosshair as it was read last; null: not read, or one of its values isn't listed. */
    private crosshair: CvarValues | null = null;
    /** His screen's, read once the gap has changed; null: not yet, the one his crosshair was made for is taken. */
    private screenHeight: number | null = null;
    /** starting: the copy is there, the crosshair still too. ending: it is back, the copy still there. */
    private phase: "rest" | "starting" | "changed" | "ending" = "rest";
    private phaseTick = 0;
    private lastShotTick = 0;
    /** His values of CHANGED, read at the first shot. */
    private own: CvarValues | null = null;

    private get isOn(): boolean { return SETTINGS.show_spread.value; }

    private enter(phase: typeof this.phase) {
        this.phase = phase;
        this.phaseTick = StrafeGraph.tickNow();
    }

    /** The settings menu opens, or the setting was switched on: the copy will show the crosshair as it is now. */
    read() {
        this.setBack();
        if (!this.isOn) return;
        cvarReader.read(Object.values(CROSSHAIR_CVARS), values => {
            const missing = Object.values(CROSSHAIR_CVARS).filter(cvar => !values.has(cvar));
            this.crosshair = missing.length === 0 ? values : null;
            if (!this.crosshair) Console.Log(`> Show spread: your crosshair can't be copied (${missing.map(cvar => cvar.name).join(", ")}), the circle stays around it.`);
        });
    }

    /** A shot of the host. Sniper rifles and scopes have no crosshair to copy. */
    onGunFire(pawn: CSPlayerPawn, weapon: CSWeaponBase) {
        if (!this.isOn || !this.crosshair || pawn.IsScoped() || weapon.GetData().GetType() === CSWeaponType.SNIPER_RIFLE) return;
        this.lastShotTick = StrafeGraph.tickNow();
        if (this.phase !== "rest" && this.phase !== "ending") return;
        this.enter("starting");
        this.drawCopy();
        this.own = null;
        cvarReader.read(RecoilCrosshair.CHANGED, values => { this.own = values; });
    }

    /** Once per tick. */
    update() {
        if (this.isOn && !this.wasOn) this.read();
        this.wasOn = this.isOn;
        const now = StrafeGraph.tickNow();
        const isOver = now - this.lastShotTick >= RecoilCrosshair.HOLD_TICKS;
        const isShownByNow = now - this.phaseTick >= RecoilCrosshair.HUD_DELAY_TICKS;
        if (this.phase === "starting" && isOver) this.enter("rest");
        else if (this.phase === "starting" && isShownByNow && this.own?.size === RecoilCrosshair.CHANGED.length) {
            this.hide();
        } else if (this.phase === "changed" && isOver) this.setBack();
        else if (this.phase === "ending" && isShownByNow) this.enter("rest");
        this.copy.show(this.phase !== "rest");
    }

    /** The host's crosshair is his again, or stays his. */
    setBack() {
        if (this.phase === "starting") this.enter("rest");
        if (this.phase !== "changed") return;
        for (const cvar of RecoilCrosshair.CHANGED) ConsoleUtil.hostCommand(`${cvar.name} ${this.own!.get(cvar)!}`);
        this.enter("ending");
    }

    /** Only the copy is left, and the circle follows the recoil. */
    private hide() {
        ConsoleUtil.hostCommand(`${CROSSHAIR_CVARS.gap.name} ${RecoilCrosshair.HIDDEN_GAP}`);
        ConsoleUtil.hostCommand(`${CROSSHAIR_CVARS.recoil.name} 1`);
        this.enter("changed");
        cvarReader.read([CROSSHAIR_CVARS.height], values => {
            const height = values.get(CROSSHAIR_CVARS.height);
            if (height === undefined || height === this.screenHeight) return;
            this.screenHeight = height;
            this.drawCopy();
        });
    }

    private drawCopy() { this.copy.draw(this.crosshair!, this.screenHeight ?? this.crosshair!.get(CROSSHAIR_CVARS.height)!); }
}

// ============================================================================
// KEYPRESS OVERLAY
// ============================================================================
/** keypresses: the host's held keys, speed and position (dead or spectating: the watched player's), sent to the host only. */
class KeypressOverlay {
    static readonly BOX_PANEL = "pa_keys_box";
    private static readonly OFFSET: OffsetKeys = ["keypresses_x", "keypresses_y"];
    private static readonly ROOT_PANEL = "pa_keys";
    private static readonly KEYS: readonly { panelId: string, input: CSInputs }[] = [
        { panelId: "pa_key_w",      input: CSInputs.FORWARD },
        { panelId: "pa_key_a",      input: CSInputs.LEFT },
        { panelId: "pa_key_s",      input: CSInputs.BACK },
        { panelId: "pa_key_d",      input: CSInputs.RIGHT },
        { panelId: "pa_key_space",  input: CSInputs.JUMP },
        { panelId: "pa_key_shift",  input: CSInputs.WALK },
        { panelId: "pa_key_ctrl",   input: CSInputs.DUCK },
        { panelId: "pa_key_mouse1", input: CSInputs.ATTACK },
        { panelId: "pa_key_mouse2", input: CSInputs.ATTACK2 },
    ];
    /** A key stays lit this long after its release. */
    private static readonly RELEASE_HOLD_TICKS = 4;
    /** Key panel -> ticks left until it shows released. */
    private readonly holdLeft = new Map<string, number>();

    /** Once per tick. `subject`: whose keys. */
    update(subject: CSPlayerPawn | null) {
        const K = KeypressOverlay;
        // The settings menu would let it shine through.
        const isShown = overlayMover.isMoving(K.OFFSET) || (SETTINGS.keypresses.value && subject !== null && !settings.isOpen);
        mainLayout.show(K.ROOT_PANEL, isShown);
        overlayMover.drawBox(mainLayout, K.BOX_PANEL, K.OFFSET);
        if (!isShown) return;
        overlayMover.drawOffset(mainLayout, K.ROOT_PANEL, "pa_keys_shift_", K.OFFSET);
        if (!subject) return;
        for (const { panelId, input } of K.KEYS) {
            // Pressed during the tick counts too: a tap shorter than a tick.
            const down = subject.IsInputPressed(input) || subject.WasInputJustPressed(input);
            const left = this.holdLeft.get(panelId) ?? 0;
            this.holdLeft.set(panelId, down ? K.RELEASE_HOLD_TICKS : Math.max(0, left - 1));
            mainLayout.setClass(panelId, "Pressed", down || left > 0);
        }
        const v = subject.GetAbsVelocity();
        mainLayout.setText(K.ROOT_PANEL, "keys_speed", String(Math.round(Math.hypot(v.x, v.y))));
        const pos = subject.GetAbsOrigin();
        for (const axis of ["x", "y", "z"] as const) mainLayout.setText(K.ROOT_PANEL, `keys_${axis}`, K.formatCoord(pos[axis]));
    }

    /** Two decimals, no "-0.00". */
    private static formatCoord(value: number): string {
        const text = value.toFixed(2);
        return Number(text) === 0 ? "0.00" : text;
    }
}

// ============================================================================
// STRAFE GRAPH
// ============================================================================
/** One sample of the strafe graph. */
type StrafeSample = {
    speed: number,
    /** Its height, 0..LEVELS: under LIMIT_LEVEL while at most the limit, over it while faster. */
    level: number,
    /** The gun in hand has a limit (only then is a shot marked). */
    limited: boolean,
    /** Slow enough, on the ground and not just landed: a shot would be accurate. */
    accurate: boolean,
    onGround: boolean,
};
/** A sample's events: a shot, whether it hit a player; a jump, its caret's class (hopOf; "" white, null: no jump). */
type StrafeEvents = { shot: boolean, hit: boolean, jump: string | null };

/** One of the graph's two versions: its layout, and how often it is drawn. */
type GraphVersion = {
    layout: LayoutEntity,
    /** Ticks a column stands for (a divisor of CHUNK). */
    columnTicks: number,
    /** A column is drawn this many ticks before it slides into view (css). */
    lag: number,
};

/**
 * strafe_graph: a player's speed (Human.subject) over the last 5.5 s with its shots and jumps, for that player, on a
 * layout entity of its own: practiceaim_graph.xml, or practiceaim_graph_lowfps.xml with strafe_graph_low_fps. The line is
 * CHUNKS chunks of CHUNK ticks in nested columns, sliding left a chunk at a time. Every tick is read in both versions. The
 * settings are the host's for everybody; only the position (strafe_graph_x / _y) is just for the host's own graph.
 */
class StrafeGraph {
    /** MOVE: the click target at the graph's place. */
    static readonly HIT_PANEL = "pa_move_hit";
    private static readonly OFFSET: OffsetKeys = ["strafe_graph_x", "strafe_graph_y"];
    private static readonly ROOT_PANEL = "pa_strafe_graph";
    private static readonly BOX_PANEL = "pa_sg_box";
    private static readonly MOVER_PANEL = "pa_sg_mover";
    private static readonly BAR_PANEL = "pa_sg_bar";
    private static readonly MAX_PANEL = "pa_sg_max";
    private static readonly GUN_PANEL = "pa_sg_gun";
    private static readonly STEPS_PANEL = "pa_sg_steps";
    /** Ticks per chunk (0.5 s) and chunks (css Chunk--at0..14); ticks in view (5.5 s: the max is of them). */
    private static readonly CHUNK = 32;
    private static readonly CHUNKS = 15;
    private static readonly VIEW = 352;
    /** The place of the chunk being drawn; the next waits at the place after it, the oldest leaps to the last place. */
    private static readonly DRAWN_AT = 12;
    /** The bar, the numbers and the state are set every this many ticks (the bar glides in between, css 31 ms). */
    private static readonly READOUT_EVERY = 2;
    /** Heights 0..LEVELS: CAP_SPEED at the top, the gun's top speed at TOP_LEVEL, its limit at LIMIT_LEVEL (heightOf). */
    private static readonly LEVELS = 125;
    private static readonly TOP_LEVEL = 94;
    private static readonly LIMIT_LEVEL = 32;
    private static readonly CAP_SPEED = 350;
    /** From this speed (u/s) steps can be heard: the blue line (strafe_graph_footsteps). */
    private static readonly STEP_SPEED = 135;
    /** The blue line's number goes where it is this many levels or fewer from the top speed's (Crowded). */
    private static readonly CROWDED_LEVELS = 14;
    /** hopOf: a hop jumps up to MISSED_HOP_TICKS after landing; HOP_CAP is sv_enablebunnyhopping 0's speed cap. */
    private static readonly MISSED_HOP_TICKS = 20;
    private static readonly KEPT_SHARE = 0.97;
    private static readonly HOP_CAP = 286;
    private static readonly GAIN = 1;
    /** A hop that gained speed (green): a perf. */
    private static readonly HOP_GAIN = "PaStrafeGraph__Jump--gain";
    /** strafe_graph_pause: after this many samples on the ground under STILL_SPEED (u/s), without shot or jump, it stops. */
    private static readonly PAUSE_AFTER = 32;
    private static readonly STILL_SPEED = 1;
    /** A column's height change at most; a bigger one is made up by the next columns. */
    private static readonly SLOPE = 40;
    /** Flags of a column's change (css PaGraphSlope<C>--b0..6). */
    private static readonly SLOPE_FLAGS = 7;
    /** Each change's code (index: change + SLOPE): the smaller the change, the fewer flags (css the same). */
    private static readonly SLOPE_CODES = StrafeGraph.slopeCodes();
    /** Marks per chunk (past the last: no mark). */
    private static readonly MARKS = 8;
    /** A shot in a chunk's first SPILL ticks is marked in the older chunk: on top there, it would cover the mark. */
    private static readonly SPILL = 5;
    /** Missed samples drawn at most (with the newest value); after a longer gap the line starts over. */
    private static readonly MAX_CATCH_UP = 16;
    /** Accurate up to this share of the top speed. Crouching moves at exactly that share: the slack keeps it accurate. */
    private static readonly ACCURATE_SHARE = 0.34;
    private static readonly ACCURATE_SLACK = 0.01;
    /** The heights' top speed without a limit (knife, grenades, Zeus, C4): the weapon data's, else NO_LIMIT_TOP_SPEED. */
    private static readonly NO_LIMIT_TOP_SPEED = 250;
    private static readonly NO_LIMIT_TOP_SPEEDS: Readonly<Record<string, number>> = {
        weapon_hegrenade: 245, weapon_flashbang: 245, weapon_smokegrenade: 245, weapon_molotov: 245, weapon_incgrenade: 245,
        weapon_decoy: 245, weapon_taser: 230,
    };
    /** The weapon data's top speed (u/s) of each gun with a limit (the script can't read it); SCOPED: zoomed in, if slower. */
    private static readonly TOP_SPEEDS: Readonly<Record<string, number>> = {
        weapon_ak47: 215, weapon_m4a1: 225, weapon_m4a1_silencer: 225, weapon_famas: 220, weapon_galilar: 215, weapon_aug: 220,
        weapon_sg556: 210, weapon_awp: 200, weapon_ssg08: 230, weapon_scar20: 215, weapon_g3sg1: 215,
        weapon_deagle: 230, weapon_revolver: 220, weapon_glock: 240, weapon_hkp2000: 240, weapon_usp_silencer: 240, weapon_p250: 240,
        weapon_fiveseven: 240, weapon_tec9: 240, weapon_cz75a: 240, weapon_elite: 240,
        weapon_mp9: 240, weapon_mac10: 240, weapon_mp7: 220, weapon_mp5sd: 235, weapon_ump45: 230, weapon_p90: 230, weapon_bizon: 240,
        weapon_nova: 220, weapon_xm1014: 215, weapon_mag7: 225, weapon_sawedoff: 210, weapon_m249: 195, weapon_negev: 150,
    };
    private static readonly SCOPED_TOP_SPEEDS: Readonly<Record<string, number>> = {
        weapon_awp: 100, weapon_scar20: 120, weapon_g3sg1: 120, weapon_aug: 150, weapon_sg556: 150,
    };
    /** Inaccurate this long (s) after any landing: the weapon data's m_flRecoveryTimeStand (also used crouched). */
    private static readonly LAND_RECOVERY: Readonly<Record<string, number>> = {
        weapon_ak47: 0.368, weapon_m4a1: 0.338941, weapon_m4a1_silencer: 0.338941, weapon_famas: 0.25, weapon_galilar: 0.3,
        weapon_aug: 0.429727, weapon_sg556: 0.452886, weapon_awp: 0.34539, weapon_ssg08: 0.142096, weapon_scar20: 0.544331,
        weapon_g3sg1: 0.544331, weapon_deagle: 0.8112, weapon_revolver: 0.9, weapon_glock: 0.2, weapon_hkp2000: 0.349532,
        weapon_usp_silencer: 0.349532, weapon_p250: 0.345388, weapon_fiveseven: 0.2, weapon_tec9: 0.391, weapon_cz75a: 0.2425,
        weapon_elite: 0.524989, weapon_mp9: 0.25789, weapon_mac10: 0.399729, weapon_mp7: 0.437491, weapon_mp5sd: 0.437491,
        weapon_ump45: 0.349993, weapon_p90: 0.372098, weapon_bizon: 0.331572, weapon_nova: 0.460517, weapon_xm1014: 0.506569,
        weapon_mag7: 0.399729, weapon_sawedoff: 0.460517, weapon_m249: 0.828931, weapon_negev: 0.3,
    };
    private readonly normal: GraphVersion;
    private readonly lowFps: GraphVersion;
    /** Its layout is there while the graph is on or placed. */
    private version: GraphVersion;
    /** The pawn shown; null: the graph is hidden. */
    private subject: CSPlayerPawn | null = null;
    /** The game's sample number (its tick) drawn last; null: the next one starts the line over. */
    private lastSample: number | null = null;
    /** The graph's sample numbers start at a chunk: graph sample = game sample - base. */
    private base = 0;
    /** The chunk of the last sample drawn; -1: none since the layout was made. */
    private lastChunk = -1;
    /** The height the line has reached, the next column's start (null: the line starts). */
    private drawnLevel: number | null = null;
    /** The newest samples as drawn (VIEW and the version's lag): the readout shows the one at the plot's edge, the max is of those in view. */
    private readonly recent: StrafeSample[] = [];
    /** The shot and the jump of the column that isn't full yet. */
    private columnShot: { sample: StrafeSample, hit: boolean } | null = null;
    private columnJump: string | null = null;
    /** Per chunk slot: the shot marks in use, its jump mark in use, hidden until drawn over (Stale). */
    private readonly marksUsed = new Array<number>(StrafeGraph.CHUNKS).fill(0);
    private readonly jumpUsed = new Array<boolean>(StrafeGraph.CHUNKS).fill(false);
    private readonly stale = new Array<boolean>(StrafeGraph.CHUNKS).fill(false);
    /** The subject's shot since the last sample: the next sample takes its speed (the line runs through its mark). */
    private pendingShot: { speed: number, onGround: boolean, landing: boolean, hit: boolean } | null = null;
    /** The tick the subject's last hit on a player came, for a shot whose OnGunFire comes after it. */
    private hitAt: number | null = null;
    /** Green hops in a row; the last run's count stays until a green hop starts a new run. */
    private perfs = 0;
    private perfRunOver = false;
    /** The subject's jump since the last sample (since: ticks after its landing; null: none since the jump before). */
    private pendingJump: { since: number | null } | null = null;
    /** The ticks of the subject's last landing and jump (null: none seen). */
    private landedAt: number | null = null;
    private jumpedAt: number | null = null;
    /** The subject's speed at its last sample in the air, at its last landing, after its last jump (null: none). */
    private airSpeed = 0;
    private landSpeed = 0;
    private jumpSpeed: number | null = null;
    /** The previous sample's scale (the heights' top speed): a sample where it changed is drawn on it. */
    private prevScale: number | null = null;
    /** strafe_graph_pause: samples in a row standing still; the graph stands still (Paused). */
    private stillSamples = 0;
    private paused = false;

    /** `slot`: the player who sees it. */
    constructor(private readonly slot: number) {
        const layout = (name: string, file: string) => new LayoutEntity(`${name}_${slot}`, file, () => this.onNewLayout(), slot);
        this.normal = { layout: layout("pa_graph_layout", "practiceaim_graph"), columnTicks: 1, lag: 4 };
        this.lowFps = { layout: layout("pa_graph_lowfps_layout", "practiceaim_graph_lowfps"), columnTicks: 2, lag: 5 };
        this.version = this.normal;
    }

    private get layout(): LayoutEntity { return this.version.layout; }

    private get isHosts(): boolean { return this.slot === HOST_SLOT; }

    /** Once per tick. `subject`: whose speed. */
    update(subject: CSPlayerPawn | null) {
        const moving = this.isHosts && overlayMover.isMoving(StrafeGraph.OFFSET);
        if (this.isHosts) this.drawMover(moving);
        const version = SETTINGS.strafe_graph_low_fps.value ? this.lowFps : this.normal;
        const isOff = !SETTINGS.strafe_graph.value && !moving;
        if (isOff || version !== this.version) {
            if (!this.removeLayout()) return;
            this.version = version;
            if (isOff) return;
        }
        if (!this.layout.isThere) {
            this.layout.create();
            return;
        }
        this.layout.show(StrafeGraph.ROOT_PANEL, subject !== null);
        if (subject !== this.subject) {
            this.subject = subject;
            this.forgetSubject();
        }
        if (!subject) return;
        this.drawPlacement();
        const sample = StrafeGraph.tickNow();
        const last = this.lastSample;
        if (sample === last) return;
        const gun = Weapons.dataName(subject.GetActiveWeapon());
        const top = StrafeGraph.topOf(subject, gun);
        this.drawGun(top, gun);
        const fresh = last === null || sample < last || sample - last > StrafeGraph.MAX_CATCH_UP;
        const now = this.readSample(subject, top, gun, sample, fresh);
        const jump = this.readHop(subject);
        this.countPerf(jump);
        if (fresh) this.startOver(sample);
        else if (this.standsStill(now, jump)) {
            this.base += sample - last;      // the next sample goes on from the last one drawn
            this.lastSample = sample;
            this.layout.setClass(StrafeGraph.ROOT_PANEL, "Paused", !moving);   // placing: the MOVE box's X / Y are there
            return;
        }
        else for (let n = last + 1; n < sample; n++) this.drawSample(n - this.base, now.sample, null);
        this.layout.setClass(StrafeGraph.ROOT_PANEL, "Paused", false);
        this.drawSample(sample - this.base, now.sample, { shot: now.shot, hit: now.hit, jump });
        this.lastSample = sample;
        if (sample % StrafeGraph.READOUT_EVERY === 0) this.drawReadout();
    }

    /** strafe_graph_pause: it stops once its chunk is full (stopped mid-chunk, the slide would show undrawn columns). */
    private standsStill(now: { sample: StrafeSample, shot: boolean }, jump: string | null): boolean {
        const s = now.sample;
        const still = SETTINGS.strafe_graph_pause.value && s.onGround && s.speed < StrafeGraph.STILL_SPEED && !now.shot && jump === null;
        this.stillSamples = still ? this.stillSamples + 1 : 0;
        if (!still) this.paused = false;
        else if (this.stillSamples >= StrafeGraph.PAUSE_AFTER && (this.lastSample! + 1 - this.base) % StrafeGraph.CHUNK === 0) this.paused = true;
        return this.paused;
    }

    /** A new subject (or none): what was kept of the last one goes, the line starts over. */
    private forgetSubject() {
        this.lastSample = null;
        this.perfs = 0;
        this.perfRunOver = false;
        this.pendingShot = null;
        this.pendingJump = null;
        this.landedAt = null;
        this.jumpedAt = null;
        this.airSpeed = 0;
        this.landSpeed = 0;
        this.jumpSpeed = null;
    }

    /** The jump since the last sample: its caret's class (hopOf; null: none), by the speed now. */
    private readHop(subject: CSPlayerPawn): string | null {
        const speed = StrafeGraph.speedOf(subject);
        const pending = this.pendingJump;
        this.pendingJump = null;
        const hop = pending ? this.hopOf(pending.since, speed) : null;
        if (pending) this.jumpSpeed = speed;
        // A landing takes the last sample's speed in the air: by its event the game may have clamped the speed.
        if (subject.GetGroundEntity() === undefined) this.airSpeed = speed;
        return hop;
    }

    /** A hop (null: no jump): a green one adds to the perfs, any other ends their run (its count stays until the next green one). */
    private countPerf(hop: string | null) {
        if (hop === null) return;
        if (hop !== StrafeGraph.HOP_GAIN) { this.perfRunOver = true; return; }
        this.perfs = this.perfRunOver ? 1 : this.perfs + 1;
        this.perfRunOver = false;
    }

    /** A jump's caret class ("" white): `since` ticks after landing (null: none since the jump before), `speed` after it. */
    private hopOf(since: number | null, speed: number): string {
        const S = StrafeGraph;
        if (since === null || since > S.MISSED_HOP_TICKS) return "";
        if (speed < S.KEPT_SHARE * Math.min(this.landSpeed, S.HOP_CAP)) return "PaStrafeGraph__Jump--lost";
        return this.jumpSpeed !== null && speed >= this.jumpSpeed + S.GAIN ? S.HOP_GAIN : "PaStrafeGraph__Jump--kept";
    }

    /** The game's tick: a sample's number. */
    static tickNow(): number { return Math.round(Instance.GetGameTime() * TICKS_PER_SECOND); }

    /** Whether a landing at tick `landedAt` (null: none) is less than the gun's recovery time before `tick` (LAND_RECOVERY). */
    private static isLanding(gun: string | null, landedAt: number | null, tick: number): boolean {
        const recovery = gun ? StrafeGraph.LAND_RECOVERY[gun] ?? 0 : 0;
        return landedAt !== null && tick - landedAt < recovery * TICKS_PER_SECOND;
    }

    /** Slow enough for an accurate shot. `top`: the gun's top speed. */
    private static isSlow(speed: number, top: number): boolean {
        return speed <= top * StrafeGraph.ACCURATE_SHARE + StrafeGraph.ACCURATE_SLACK;
    }

    /** Whether a shot is accurate, as the graph marks it (null: a gun without a limit, no mark). `landedAt`: the tick the shooter landed last. */
    static rateShot(shooter: CSPlayerPawn, weapon: CSWeaponBase, landedAt: number | null): boolean | null {
        const gun = Weapons.dataName(weapon);
        const top = StrafeGraph.topOf(shooter, gun);
        if (top === null) return null;
        return StrafeGraph.isSlow(StrafeGraph.speedOf(shooter), top) && shooter.GetGroundEntity() !== undefined
            && !StrafeGraph.isLanding(gun, landedAt, StrafeGraph.tickNow());
    }

    /** A shot of the subject with a gun that has a limit: kept for the next sample, which gets its mark. */
    onGunFire(weapon: CSWeaponBase) {
        const subject = this.subject;
        if (!subject || this.pendingShot || weapon.GetOwner() !== subject) return;
        const name = Weapons.dataName(weapon);
        if (!name || StrafeGraph.TOP_SPEEDS[name] === undefined) return;
        const tick = StrafeGraph.tickNow();
        this.pendingShot = {
            speed: StrafeGraph.speedOf(subject),
            onGround: subject.GetGroundEntity() !== undefined,
            landing: StrafeGraph.isLanding(name, this.landedAt, tick),
            hit: this.hitAt === tick,
        };
    }

    /** OnPlayerDamage: the subject's shot since the last sample hit a player (`attacker`: for bullets the gun's owner). */
    onPlayerDamage(attacker: Entity | undefined) {
        if (!this.subject || attacker !== this.subject) return;
        this.hitAt = StrafeGraph.tickNow();
        if (this.pendingShot) this.pendingShot.hit = true;
    }

    /** OnPlayerJump: the subject's jump is kept for the next sample's mark, with the ticks since its landing. */
    onPlayerJump(pawn: CSPlayerPawn) {
        if (pawn !== this.subject) return;
        const tick = StrafeGraph.tickNow();
        const landed = this.landedAt;
        const since = landed !== null && (this.jumpedAt === null || landed > this.jumpedAt) ? tick - landed : null;
        this.jumpedAt = tick;
        this.pendingJump = { since };
    }

    /** OnPlayerLand: inaccurate for a while; on the tick of a jump not drawn yet, that jump's landing. */
    onPlayerLand(pawn: CSPlayerPawn) {
        if (pawn !== this.subject) return;
        const tick = StrafeGraph.tickNow();
        this.landedAt = tick;
        this.landSpeed = this.airSpeed;
        if (this.jumpedAt === tick && this.pendingJump !== null) this.pendingJump = { since: 0 };
    }

    /** Off, the other version or shutdown: the graph's layout goes; false: not yet (LayoutEntity.remove). */
    removeLayout(): boolean {
        this.subject = null;
        this.forgetSubject();
        return this.layout.remove();
    }

    /** A new layout entity shows the XML's state: the line starts over. */
    private onNewLayout() {
        this.lastSample = null;
        this.lastChunk = -1;
        this.marksUsed.fill(0);
        this.jumpUsed.fill(false);
        this.stale.fill(false);
    }

    private static slopeCodes(): number[] {
        const ones = MathUtil.ones;
        const byOnes = [...Array(1 << StrafeGraph.SLOPE_FLAGS).keys()].sort((a, b) => ones(a) - ones(b) || a - b);
        const S = StrafeGraph.SLOPE;
        return [...Array(2 * S + 1).keys()].map(i => byOnes[i > S ? 2 * (i - S) - 1 : 2 * (S - i)]);
    }

    private static speedOf(pawn: CSPlayerPawn): number {
        const v = pawn.GetAbsVelocity();
        return Math.hypot(v.x, v.y);
    }

    /** The gun's top speed (`name`: its data name; zoomed in: SCOPED's); null: no limit (knife, grenades ...). */
    private static topOf(pawn: CSPlayerPawn, name: string | null): number | null {
        if (!name) return null;
        return (pawn.IsScoped() ? StrafeGraph.SCOPED_TOP_SPEEDS[name] : undefined) ?? StrafeGraph.TOP_SPEEDS[name] ?? null;
    }

    /** The heights' top speed: the gun's (`top`), without a limit the item's (`gun`: its data name). */
    private static scaleOf(top: number | null, gun: string | null): number {
        return top ?? (gun ? StrafeGraph.NO_LIMIT_TOP_SPEEDS[gun] : undefined) ?? StrafeGraph.NO_LIMIT_TOP_SPEED;
    }

    /** A speed's height, not rounded: `top` (the scale's top speed) at TOP_LEVEL, faster squeezed in up to CAP_SPEED at LEVELS. */
    private static heightOf(speed: number, top: number): number {
        const T = StrafeGraph.TOP_LEVEL;
        if (speed <= top) return speed / top * T;
        return T + (Math.min(speed, StrafeGraph.CAP_SPEED) - top) / (StrafeGraph.CAP_SPEED - top) * (StrafeGraph.LEVELS - T);
    }

    /** A sample's height: a slow speed (at most the limit) never on or over LIMIT_LEVEL, any other never on or under it. */
    private static levelOf(speed: number, top: number, slow: boolean): number {
        const L = StrafeGraph.LIMIT_LEVEL;
        const level = MathUtil.clamp(Math.round(StrafeGraph.heightOf(speed, top)), 0, StrafeGraph.LEVELS);
        return slow ? Math.min(level, L - 1) : Math.max(level, L + 1);
    }

    /** The speed now, or at the shot since the last sample; after a gun switch on the old scale (the speed lags a tick). */
    private readSample(subject: CSPlayerPawn, top: number | null, gun: string | null, tick: number, fresh: boolean):
        { sample: StrafeSample, shot: boolean, hit: boolean } {
        const shot = this.pendingShot;
        this.pendingShot = null;
        const speed = shot ? shot.speed : StrafeGraph.speedOf(subject);
        const onGround = shot ? shot.onGround : subject.GetGroundEntity() !== undefined;
        const landing = shot ? shot.landing : StrafeGraph.isLanding(gun, this.landedAt, tick);
        const scale = StrafeGraph.scaleOf(top, gun);
        const drawScale = fresh ? scale : this.prevScale ?? scale;
        this.prevScale = scale;
        const slow = StrafeGraph.isSlow(speed, drawScale);
        const level = StrafeGraph.levelOf(speed, drawScale, slow);
        const limited = top !== null;
        const accurate = (slow || !limited) && onGround && !landing;
        return { sample: { speed, level, limited, accurate, onGround }, shot: shot !== null, hit: shot?.hit ?? false };
    }

    /** Where a chunk slot is while `chunk` is drawn: 0 the oldest (left) ... DRAWN_AT the one drawn, then waiting, then leapt. */
    private static positionOf(slot: number, chunk: number): number {
        return MathUtil.wrapIndex(slot - chunk + StrafeGraph.DRAWN_AT, StrafeGraph.CHUNKS);
    }

    /** The line starts again at the next chunk; the others stay hidden until drawn over (an old line, undrawn columns). */
    private startOver(sample: number) {
        const chunk = this.lastChunk + 1;
        this.base = sample - chunk * StrafeGraph.CHUNK;
        for (let slot = 0; slot < StrafeGraph.CHUNKS; slot++) {
            if (slot !== chunk % StrafeGraph.CHUNKS) this.setStale(slot, true);
        }
        this.drawnLevel = null;
        this.columnShot = null;
        this.columnJump = null;
        this.recent.length = 0;
        this.stillSamples = 0;
        this.paused = false;
    }

    /** A new chunk is drawn: every chunk moves one place left, the oldest to the last place (hidden there, then drawn over). */
    private step(chunk: number) {
        for (let slot = 0; slot < StrafeGraph.CHUNKS; slot++) {
            const at = StrafeGraph.positionOf(slot, chunk);
            const id = `pa_sg_${slot}`;
            this.layout.setVariant(id, "at", `PaStrafeGraph__Chunk--at${at}`, `PaStrafeGraph__Chunk--at${StrafeGraph.positionOf(slot, 0)}`);
            if (at === StrafeGraph.CHUNKS - 1) this.clearChunk(slot);
            else if (at === StrafeGraph.DRAWN_AT) this.setStale(slot, false);
        }
    }

    private setStale(slot: number, on: boolean) {
        this.layout.setClass(`pa_sg_${slot}`, "Stale", on);
        this.stale[slot] = on;
    }

    /** A chunk that leapt to the last place: its marks go (its columns are drawn over before they come into view). */
    private clearChunk(slot: number) {
        for (let i = 0; i < this.marksUsed[slot]; i++) this.layout.setVariant(`pa_sg_${slot}_m${i}`, "kind", "");
        this.marksUsed[slot] = 0;
        if (this.jumpUsed[slot]) {
            this.layout.setClass(`pa_sg_${slot}_j`, "On", false);
            this.layout.setVariant(`pa_sg_${slot}_j`, "hop", "");
        }
        this.jumpUsed[slot] = false;
    }

    /** Graph sample `n` (events null: a missed one again). The last tick of a column draws it. */
    private drawSample(n: number, s: StrafeSample, events: StrafeEvents | null) {
        const chunk = Math.floor(n / StrafeGraph.CHUNK);
        const slot = chunk % StrafeGraph.CHUNKS;
        if (chunk !== this.lastChunk) this.step(chunk);
        this.lastChunk = chunk;
        if (events?.shot && s.limited) this.columnShot = { sample: s, hit: events.hit };
        if (events && events.jump !== null) this.columnJump = events.jump;
        const tick = n % StrafeGraph.CHUNK;
        const isColumnFull = (tick + 1) % this.version.columnTicks === 0;
        this.recent.push(isColumnFull ? { ...s, level: this.drawColumn(slot, tick, s) } : s);
        if (this.recent.length > StrafeGraph.VIEW + this.version.lag) this.recent.shift();
    }

    /** The column that ends at `tick` of its chunk: its height change, SLOPE at most, and its marks; returns the height reached. */
    private drawColumn(slot: number, tick: number, last: StrafeSample): number {
        const { columnTicks } = this.version;
        const shot = this.columnShot;
        const s = shot?.sample ?? last;      // the line runs through the shot's mark
        const from = this.drawnLevel ?? s.level;
        if (tick < columnTicks) this.layout.setFlags(`pa_sg_${slot}_r`, "PaGraphLevel--b", MathUtil.grayCode(from));
        const change = MathUtil.clamp(s.level - from, -StrafeGraph.SLOPE, StrafeGraph.SLOPE);
        const level = from + change;
        const col = Math.floor(tick / columnTicks);
        this.layout.setFlags(`pa_sg_${slot}_${col}`, `PaGraphSlope${col}--b`, StrafeGraph.SLOPE_CODES[change + StrafeGraph.SLOPE]);
        if (shot) this.addMark(slot, tick, level, s.accurate, shot.hit);
        if (this.columnJump !== null) this.addJump(slot, tick, this.columnJump);
        this.columnShot = null;
        this.columnJump = null;
        this.drawnLevel = level;
        return level;
    }

    /** Where a mark at a tick goes: its chunk, or in its first SPILL ticks the older one (x: CHUNK ticks further). */
    private markPlace(slot: number, tick: number): { into: number, x: number } {
        const older = (slot + StrafeGraph.CHUNKS - 1) % StrafeGraph.CHUNKS;
        const spill = tick < StrafeGraph.SPILL && !this.stale[older];
        return spill ? { into: older, x: tick + StrafeGraph.CHUNK } : { into: slot, x: tick };
    }

    /** A shot's mark on the line: an accurate one that hit a player is a + (Mark--hit). */
    private addMark(slot: number, tick: number, level: number, accurate: boolean, hit: boolean) {
        const { into, x } = this.markPlace(slot, tick);
        const i = this.marksUsed[into];
        if (i >= StrafeGraph.MARKS) return;
        this.marksUsed[into] = i + 1;
        const mark = `pa_sg_${into}_m${i}`;
        this.layout.setFlags(mark, "PaGraphX--b", x);
        this.layout.setFlags(mark, "PaGraphLevel--b", MathUtil.grayCode(level));
        this.layout.setVariant(mark, "kind", !accurate ? "PaStrafeGraph__Mark--miss" : hit ? "PaStrafeGraph__Mark--hit" : "PaStrafeGraph__Mark--ok");
    }

    /** A jump's caret under the data (no tint there: no spill), one a chunk; `hop` its class ("" white). */
    private addJump(slot: number, tick: number, hop: string) {
        if (this.jumpUsed[slot]) return;
        this.jumpUsed[slot] = true;
        this.layout.setFlags(`pa_sg_${slot}_j`, "PaGraphX--b", tick);
        this.layout.setVariant(`pa_sg_${slot}_j`, "hop", hop);
        this.layout.setClass(`pa_sg_${slot}_j`, "On", true);
    }

    /** The gun in hand: whether it has a limit, the lines' numbers, the footsteps' line and the icon. */
    private drawGun(top: number | null, gun: string | null) {
        const scale = StrafeGraph.scaleOf(top, gun);
        this.layout.setClass(StrafeGraph.ROOT_PANEL, "NoLimit", top === null);
        this.layout.setText(StrafeGraph.ROOT_PANEL, "sg_limit", String(Math.round(scale * StrafeGraph.ACCURATE_SHARE)));
        this.layout.setText(StrafeGraph.ROOT_PANEL, "sg_top", String(Math.round(scale)));
        const steps = Math.round(StrafeGraph.heightOf(StrafeGraph.STEP_SPEED, scale));
        this.layout.setFlags(StrafeGraph.STEPS_PANEL, "PaGraphLevel--b", MathUtil.grayCode(steps));
        this.layout.setClass(StrafeGraph.STEPS_PANEL, "Crowded", Math.abs(steps - StrafeGraph.TOP_LEVEL) <= StrafeGraph.CROWDED_LEVELS);
        this.layout.setClass(StrafeGraph.STEPS_PANEL, "Hidden", !SETTINGS.strafe_graph_footsteps.value);
        Weapons.drawIcon(this.layout, StrafeGraph.GUN_PANEL, gun === null ? null : Weapons.iconOf(gun));
    }

    /** The bar, number and state of the sample the line's visible end heads for, the top speed in view, the perfs. */
    private drawReadout() {
        const S = StrafeGraph;
        const end = this.recent.length - 1 - Math.min(this.recent.length - 1, this.version.lag - S.READOUT_EVERY);
        const s = this.recent[end];
        this.layout.setFlags(S.BAR_PANEL, "PaGraphLevel--b", MathUtil.grayCode(s.level));
        this.layout.setClass(S.ROOT_PANEL, "Inaccurate", !s.accurate);
        this.layout.setText(S.ROOT_PANEL, "sg_speed", String(Math.round(s.speed)));
        let max = s;
        for (let i = Math.max(0, end - S.VIEW + 1); i < end; i++) {
            const r = this.recent[i];
            if (r.speed > max.speed || (r.speed === max.speed && r.level > max.level)) max = r;     // equal: the highest drawn (a spike the line lags)
        }
        this.layout.setFlags(S.MAX_PANEL, "PaGraphLevel--b", MathUtil.grayCode(max.level));
        this.layout.setText(S.ROOT_PANEL, "sg_max", String(Math.round(max.speed)));
        this.layout.setText(S.ROOT_PANEL, "sg_perfs", String(this.perfs));
    }

    /** Whether the settings menu covers it (Uncovered), its offset and the MOVE box: all three are the host's. */
    private drawPlacement() {
        this.layout.setClass(StrafeGraph.ROOT_PANEL, "Uncovered", !(this.isHosts && settings.isOpen));
        if (!this.isHosts) return;
        overlayMover.drawOffset(this.layout, StrafeGraph.ROOT_PANEL, "pa_sg_shift_", StrafeGraph.OFFSET);
        overlayMover.drawBox(this.layout, StrafeGraph.BOX_PANEL, StrafeGraph.OFFSET);
    }

    /** MOVE's click target at the graph's place, on the main layout. */
    private drawMover(moving: boolean) {
        mainLayout.show(StrafeGraph.MOVER_PANEL, moving);
        mainLayout.setClass(StrafeGraph.HIT_PANEL, "On", moving);
        if (moving) overlayMover.drawOffset(mainLayout, StrafeGraph.MOVER_PANEL, "pa_sg_mover_shift_", StrafeGraph.OFFSET);
    }
}

/**
 * A strafe graph for everybody but the bots, each on a layout of its own. Everybody's game loads every layout, but a graph's
 * classes and texts only go to its player (LayoutEntity's owner).
 */
class StrafeGraphs {
    /** By player slot. */
    private readonly graphs = new Map<number, StrafeGraph>();

    /** Once per tick. */
    update() {
        const viewers = new Map(Players.humans.map(human => [human.slot, human]));
        for (const slot of viewers.keys()) if (!this.graphs.has(slot)) this.graphs.set(slot, new StrafeGraph(slot));
        for (const [slot, graph] of this.graphs) {
            const viewer = viewers.get(slot);
            if (viewer) graph.update(viewer.subject);
            else if (graph.removeLayout()) this.graphs.delete(slot);
        }
    }

    forEach(call: (graph: StrafeGraph) => void) { this.graphs.forEach(call); }

    /** `-practiceaim`. */
    clear() {
        for (const graph of this.graphs.values()) graph.removeLayout();
    }
}

// ============================================================================
// IMPACT DOTS
// ============================================================================
/** The hits that get a dot. */
type Shot = { hits: Vec3[], accurate: boolean, onPlayer: boolean };
type Rgb = readonly [r: number, g: number, b: number];

/**
 * A glowing dot in the world: everybody sees it, also through walls. It is the game's player ping effect with another picture, so it needs
 * no files of our own. The game draws that effect with one picture at a time: all dots have to use the same.
 */
class ImpactDot {
    private static readonly EFFECT = "particles/overhead_icon_fx/player_ping_flash_outline.vpcf";
    private static readonly PICTURE = "materials/particle/particle_flares/particle_flare_001.vtex";
    /** Loaded for everybody before the first dot: the effect, and one that brings PICTURE along. */
    static readonly RESOURCES: readonly string[] = [ImpactDot.EFFECT, "particles/ambient_fx/aircraft_navgreen.vpcf"];
    /** The effect draws it this far above its entity (u). */
    private static readonly ABOVE = 9;
    /** It starts 2 ticks after its move (START_DELAY, s): by then the players' games know its new place. */
    private static readonly START_TICKS = 2;
    private static readonly START_DELAY = 0.03;
    private static readonly MIN_TICKS_BETWEEN = 4.5;
    /** Looked up again when it is gone. */
    private entity: Entity | undefined;
    /** null: it is off. */
    private color: Rgb | null = null;
    private brightness = 0;
    private fullTicksLeft = 0;
    private fadeTicks = 0;

    constructor(private readonly name: string) {}

    /** None while it is on its way (ent_create), and after a new round. */
    find(): Entity | undefined {
        if (!this.entity?.IsValid()) this.entity = Entities.FindByName(this.name)[0];
        return this.entity;
    }

    create() {
        this.color = null;
        Console.ServerCommand(`ent_create env_particle_glow { targetname "${this.name}" effect_name "${ImpactDot.EFFECT}" effect_textureOverride "${ImpactDot.PICTURE}" start_active 0 }`);
    }

    show({ x, y, z }: Vec3, color: Rgb) {
        const entity = this.find();
        if (!entity) return;
        this.stop();
        entity.Teleport({ position: { x, y, z: z - ImpactDot.ABOVE } });
        this.color = color;
        this.brightness = 1;
        this.fullTicksLeft = ImpactDot.START_TICKS + SETTINGS.impact_stay.value * TICKS_PER_SECOND;
        this.fadeTicks = SETTINGS.impact_fade.value * TICKS_PER_SECOND;
        this.sendColor(color, ImpactDot.START_DELAY);
        this.send("Start", undefined, ImpactDot.START_DELAY);
    }

    /** So many a player needs: with the fastest guns, a bullet hits every MIN_TICKS_BETWEEN ticks while the older dots still fade out. */
    static countNeeded(): number {
        const busyTicks = ImpactDot.START_TICKS + SETTINGS.impact_trail.value * TICKS_PER_SECOND + 1;
        return 1 + Math.ceil(busyTicks / ImpactDot.MIN_TICKS_BETWEEN);
    }

    /** The next bullet has hit: it fades out from when that one's dot is there. */
    giveWay() {
        this.fullTicksLeft = Math.min(this.fullTicksLeft, ImpactDot.START_TICKS);
        this.fadeTicks = SETTINGS.impact_trail.value * TICKS_PER_SECOND;
    }

    /** Once per tick. */
    update() {
        if (!this.color) return;
        if (this.fullTicksLeft >= 1) {
            this.fullTicksLeft--;
            return;
        }
        this.brightness -= 1 / this.fadeTicks;
        if (this.brightness > 0.01) this.sendColor(this.color);
        else this.stop();
    }

    remove() { this.send("Kill"); }

    private stop() {
        if (this.color) this.send("DestroyImmediately");
        this.color = null;
    }

    /** The effect only adds light: a darker dot is a fainter one. */
    private sendColor(color: Rgb, delay?: number) { this.send("SetControlPoint", `1: ${color.map(c => Math.round(c * this.brightness)).join(" ")}`, delay); }

    private send(input: string, value?: string, delay?: number) { Entities.FireInput({ name: this.name, input, value, delay }); }
}

/**
 * A player's dots, where his bullets hit: green for an accurate shot, red for an inaccurate one. The last one stays (impact_stay), then it
 * fades out (impact_fade). When the next bullet hits first, it fades out from there on, over impact_trail.
 */
class PlayerImpacts {
    private static readonly GREEN: Rgb = [12, 255, 30];
    private static readonly RED: Rgb = [255, 18, 18];
    /** The effects are looked up this often: a new round removes them. Sooner when their number changes, but not before they are there. */
    private static readonly LOOKUP_SECONDS = 1;
    private static readonly RESIZE_SECONDS = 0.1;
    /** impact_mode ALL: enough dots for this many hits a shot (walls), one after the other; or for all pellets of a shotgun's. */
    private static readonly HITS_PER_SHOT = 4;
    /** They take turns, the last shot's first. */
    private readonly dots: ImpactDot[] = [];
    private made = 0;
    private lookedUpAt = -Infinity;
    /** The shot since the last tick. */
    private shot: Shot | null = null;
    /** The tick of his last landing (null: none seen). */
    private landedAt: number | null = null;

    constructor(private readonly slot: number) {}

    /** Double brightness: two dots in the same place, their light adds up. */
    private static dotsPerHit(): number { return SETTINGS.impact_double_brightness.value ? 2 : 1; }
    private static mode() { return IMPACT_MODES[SETTINGS.impact_mode.value]; }

    private static countNeeded(): number {
        const hits = PlayerImpacts.mode() === "ALL" ? PlayerImpacts.HITS_PER_SHOT : 1;
        return PlayerImpacts.dotsPerHit() * hits * ImpactDot.countNeeded();
    }

    /** Time to look the effects up again. */
    isDue(): boolean {
        const seconds = this.dots.length === PlayerImpacts.countNeeded() ? PlayerImpacts.LOOKUP_SECONDS : PlayerImpacts.RESIZE_SECONDS;
        return Instance.GetGameTime() - this.lookedUpAt >= seconds;
    }

    /** Makes the missing effects and removes those too many. */
    lookUp() {
        const count = PlayerImpacts.countNeeded();
        this.lookedUpAt = Instance.GetGameTime();
        for (const dot of this.dots.splice(count)) dot.remove();
        while (this.dots.length < count) this.dots.push(new ImpactDot(`pa_impact_${this.slot}_${this.made++}`));
        for (const dot of this.dots) if (!dot.find()) dot.create();
    }

    /** Once per tick. */
    update() {
        if (this.shot) {
            const { hits, accurate } = this.shot, perHit = PlayerImpacts.dotsPerHit();
            for (const dot of this.dots) dot.giveWay();
            for (const hit of hits.slice(0, this.dots.length / perHit)) {
                const next = this.dots.splice(-perHit);
                for (const dot of next) dot.show(hit, accurate ? PlayerImpacts.GREEN : PlayerImpacts.RED);
                this.dots.unshift(...next);
            }
            this.shot = null;
        }
        for (const dot of this.dots) dot.update();
    }

    remove() { for (const dot of this.dots) dot.remove(); }

    /** A shot can have several (through a wall, a shotgun), in this order. FIRST: the first one, or the first on a player. */
    onBulletImpact(shooter: CSPlayerPawn, weapon: CSWeaponBase, position: Vec3, onPlayer: boolean) {
        const { shot } = this, mode = PlayerImpacts.mode();
        if (!shot) {
            const accurate = StrafeGraph.rateShot(shooter, weapon, this.landedAt);
            if (accurate !== null) this.shot = { hits: [position], accurate, onPlayer };
        } else if (mode === "ALL") {
            shot.hits.push(position);
        } else if (mode === "LAST" || (onPlayer && !shot.onPlayer)) {
            this.shot = { ...shot, hits: [position], onPlayer };
        }
    }

    onPlayerLand() { this.landedAt = StrafeGraph.tickNow(); }
}

/** show_impacts: the dots of every player and bot. They are in the world: everybody sees everybody's. */
class Impacts {
    /** By player slot. */
    private readonly players = new Map<number, PlayerImpacts>();
    private isLoaded = false;

    /** Once per tick. */
    update() {
        if (SETTINGS.show_impacts.value && !this.isLoaded) {
            this.isLoaded = true;
            Instance.Precache({ resources: [...ImpactDot.RESOURCES] });     // for friends too
        }
        const slots = SETTINGS.show_impacts.value ? Players.all.map(player => player.GetPlayerSlot()) : [];
        for (const slot of slots) if (!this.players.has(slot)) this.players.set(slot, new PlayerImpacts(slot));
        for (const [slot, impacts] of this.players) {
            if (slots.includes(slot)) continue;
            impacts.remove();
            this.players.delete(slot);
        }
        // One a tick: the console drops commands when everybody's effects are made at once.
        [...this.players.values()].find(impacts => impacts.isDue())?.lookUp();
        for (const impacts of this.players.values()) impacts.update();
    }

    private dotsOf(pawn: CSPlayerPawn): PlayerImpacts | undefined {
        const slot = pawn.GetPlayerController()?.GetPlayerSlot();
        return slot === undefined ? undefined : this.players.get(slot);
    }

    onBulletImpact(weapon: CSWeaponBase, position: Vec3, hitEntity: Entity | undefined) {
        const shooter = weapon.GetOwner();
        if (shooter) this.dotsOf(shooter)?.onBulletImpact(shooter, weapon, position, Players.isPawn(hitEntity));
    }

    onPlayerLand(pawn: CSPlayerPawn) { this.dotsOf(pawn)?.onPlayerLand(); }

    /** `-practiceaim`. */
    clear() {
        for (const impacts of this.players.values()) impacts.remove();
        this.players.clear();
    }
}

// ============================================================================
// COMMANDS, EVENTS, GAME LOOP
// ============================================================================
/** The console commands, in the order the help lists them. */
class Commands {
    /** What `practiceaim` prints. */
    private static readonly help: [usage: string, text: string][] = [];

    static registerAll() {
        Commands.register("pa_menu [on/off]", "Open / close the settings menu.", (argStr) => {
            if (TextUtil.parseToggleState(argStr, settings.isOpen)) settings.openMenu();
            else settings.closeMenu();
        });
        Commands.register("-pa_menu", "Close the settings menu. MOVE or the export bar closes first.", () => menuInput.closeTop());
        Commands.register("pa_settings [--setting value ...]", "View or change settings.", (argStr) => settings.command(argStr));
        Commands.registerToggle("pa_strafegraph", "Toggle everybody's strafe graph (your speed and shots of the last 5 seconds).", "strafe_graph");
        Commands.registerToggle("pa_keypresses", "Toggle the keypress overlay (your keys, speed and position).", "keypresses");
        Commands.registerToggle("pa_printdamage", "Toggle damage reporting.", "print_damage");
        Commands.help.push(["pa_mouse_x / pa_mouse_y <move>", "MOVE in the settings: +pa_remapmouse has to bind the mouse axes to these."]);
        // Fired many times per tick; the first argument is the movement.
        Console.RegisterCheatCommand("pa_mouse_x", (argStr) => overlayMover.addMouseDelta(parseFloat(argStr), 0));
        Console.RegisterCheatCommand("pa_mouse_y", (argStr) => overlayMover.addMouseDelta(0, parseFloat(argStr)));
        Commands.register("-practiceaim", "Clean up all entities created by the script.", Commands.shutdown);

        // Not in the help: the help itself, and what CvarReader's toggles run.
        Console.RegisterCheatCommand("practiceaim", Commands.practiceaim);
        Console.RegisterCheatCommand(CvarReader.MISS_COMMAND, () => cvarReader.onAnswer());
        for (const cvar of [...Object.values(SETTING_CVARS), ...Object.values(CROSSHAIR_CVARS)]) {
            Console.RegisterCheatCommand(cvar.answer, (argStr) => cvarReader.onAnswer(cvar, argStr));
        }
    }

    /** `usage`: the command's name and what it takes, `text`: its line in the help. */
    private static register(usage: string, text: string, callback: (argStr: string) => void) {
        Commands.help.push([usage, text]);
        Console.RegisterCheatCommand(usage.split(" ")[0], callback);
    }

    /** `cmd` switches the setting, `cmd 1` / `cmd 0` (on / off ...) sets it. */
    private static registerToggle(command: string, text: string, key: BoolSettingKey) {
        Commands.register(`${command} [on/off]`, text, (argStr) => settings.change([key, TextUtil.parseToggleState(argStr, SETTINGS[key].value)]));
    }

    /** Prints the help; `--settings_begin / --settings_end` frame settings.log (SettingsTransfer). */
    private static practiceaim(argStr: string) {
        const [option, count = "", checksum = ""] = TextUtil.splitArgs(argStr);
        if (option === "--settings_begin") { settingsTransfer.onBegin(count, checksum); return; }
        if (option === "--settings_end") { settingsTransfer.onEnd(); return; }
        Console.Log(`\n> ═══════════════════════════════════════`);
        Console.Log(`> Available practiceaim commands:`);
        Console.Log(`> ═══════════════════════════════════════`);
        for (const [usage, text] of Commands.help) Console.Log(`> ${usage.padEnd(34)} ${text}`);
        Console.Log(`> ═══════════════════════════════════════`);
    }

    /** `-practiceaim`: everything the script made goes. */
    private static shutdown() {
        overlayMover.finish(false, false);
        settings.closeMenu();
        menuInput.updateEsc();
        recoilCrosshair.setBack();
        cvarSettings.clear();
        floatingTexts.clear();
        impacts.clear();
        strafeGraphs.clear();
        mainLayout.setInputCapture(false);
        mainLayout.remove();
    }
}

class GameEvents {
    static registerAll() {
        Instance.OnActivate(GameEvents.onActivate);
        Instance.OnPlayerDamage(({ player, damage, inflictor, weapon, hitGroup }) => {
            if (!player) return;
            strafeGraphs.forEach(graph => graph.onPlayerDamage(inflictor));
            const amount = Math.floor(damage);
            if (SETTINGS.floating_damage_text.value) floatingTexts.spawnDamage(player.GetAbsOrigin(), amount, player.IsDucking() || player.IsDucked());
            if (!SETTINGS.print_damage.value) return;
            const hitGroupText = hitGroup === CSHitGroup.INVALID ? "" : `(${CSHitGroup[hitGroup]})`;
            // Some maps' bots have names that end with spaces.
            const name = (player.GetPlayerController()?.GetPlayerName() ?? "").trimEnd();
            damageFeed.add(name, amount, Weapons.damageIcon(weapon, inflictor), hitGroupText);
        });
        Instance.OnGunFire(({ weapon }) => {
            strafeGraphs.forEach(graph => graph.onGunFire(weapon));
            const hostPawn = Players.getHostPawn();
            if (hostPawn && weapon.GetOwner() === hostPawn) recoilCrosshair.onGunFire(hostPawn, weapon);
        });
        Instance.OnBulletImpact(({ weapon, position, hitEntity }) => impacts.onBulletImpact(weapon, position, hitEntity));
        Instance.OnPlayerJump(({ player }) => strafeGraphs.forEach(graph => graph.onPlayerJump(player)));
        Instance.OnPlayerLand(({ player }) => {
            strafeGraphs.forEach(graph => graph.onPlayerLand(player));
            impacts.onPlayerLand(player);
        });
        Instance.OnPlayerActivate(({ player }) => Hud.showTitle(player));
        // Only the host has the settings menu and MOVE.
        Instance.OnCustomHudClicked(({ player, buttonId }) => {
            if (!Players.isValidEnt(player) || player.GetPlayerSlot() !== HOST_SLOT) return;
            if ([StrafeGraph.HIT_PANEL, KeypressOverlay.BOX_PANEL, OverlayMover.CATCHER_PANEL].includes(buttonId)) overlayMover.handleClick();
            else settingsWindow.handleClick(buttonId);
        });
    }

    private static onActivate() {
        mainLayout.create();
        for (const player of Instance.GetAllPlayerControllers()) Hud.showTitle(player);
        // The mouse and ESC are the game's.
        Console.ServerCommand("-pa_remapmouse");
        Console.ServerCommand("pa_menuclose");
        Console.ServerCommand(`execifexists ${SettingsTransfer.FILE}`);
    }
}

class GameLoop {
    static register() {
        Instance.SetThink(GameLoop.tick);
        Instance.SetNextThink(Instance.GetGameTime());
    }

    /** An error would skip SetNextThink and stop the script until it is reloaded: it is logged, the next tick runs as usual. */
    private static tick() {
        try {
            GameLoop.runTick();
        } catch (e) {
            Console.Log(`> PracticeAim tick error: ${e}`);
        }
        Instance.SetNextThink(Instance.GetGameTime());
    }

    private static runTick() {
        settingsTransfer.update();
        floatingTexts.update();
        cvarReader.update();
        menuInput.updateEsc();
        if (!mainLayout.isThere) {
            recoilCrosshair.setBack();
            return;
        }
        cvarSettings.update();
        recoilCrosshair.update();
        Players.update();
        const host = Players.humans.find(human => human.slot === HOST_SLOT);
        const hostPawn = host?.pawn ?? null;
        menuInput.update(hostPawn);
        damageFeed.update();
        settingsWindow.update();
        Hud.update(hostPawn);
        keypressOverlay.update(host?.subject ?? null);
        strafeGraphs.update();
        impacts.update();
    }
}

// ============================================================================
// COMPOSITION ROOT
// ============================================================================
const mainLayout = new LayoutEntity("pa_layout", "practiceaim", () => {
    settingsWindow.invalidate();
    damageFeed.invalidate();
}, HOST_SLOT);
const settings = new Settings();
const settingsWindow = new SettingsWindow();
const settingsTransfer = new SettingsTransfer();
const overlayMover = new OverlayMover();
const menuInput = new MenuInput();
const damageFeed = new DamageFeed();
const floatingTexts = new FloatingTexts();
const cvarReader = new CvarReader();
const cvarSettings = new CvarSettings();
const recoilCrosshair = new RecoilCrosshair();
const keypressOverlay = new KeypressOverlay();
const strafeGraphs = new StrafeGraphs();
const impacts = new Impacts();

Commands.registerAll();
GameEvents.registerAll();
GameLoop.register();
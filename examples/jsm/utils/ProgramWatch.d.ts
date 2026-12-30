// (No type of three's is named here: from inside the package, 'three' would not be the application's typings.)

export interface WatchedProgram {
    /** Where the application was, and whether compiling was allowed. */
    phase: string;
    allowed: boolean;
    /** Milliseconds since the watch began. */
    time: number;
    shader: string;
    material: string;
    object: string;
    /** Where the object hangs, from the top. */
    path: string;
    /** `canvas`, or the render target. */
    target: string;
    /** What sets it apart from the nearest program of its shader compiled before; nothing, for the first. */
    why: string[];
    /** Milliseconds to make. */
    made: number;
    /** Its first drawing; `null` until then. */
    used: { phase: string; allowed: boolean; time: number; waited: number; compiling: boolean } | null;
}

export interface ProgramViolation<P = WatchedProgram> {
    kind: 'compiled' | 'first drawn';
    program: P;
    message: string;
}

export interface ProgramHitch {
    phase: string;
    allowed: boolean;
    /** Milliseconds since the frame before; and how many of them went to programs. */
    time: number;
    shader: number;
    /** How many programs were compiled in it. */
    programs: number;
}

export interface ProgramReport {
    environment: { revision: string; userAgent: string; gpu: string; parallelCompile: boolean; asyncShaderCompile: boolean };
    totals: { programs: number; made: number; firstDrawn: number; waited: number; violations: number; frames: number; hitches: number; hitchesWithPrograms: number };
    phases: { phase: string; programs: number; made: number; firstDrawn: number; waited: number; violations: number; hitches: number; hitchTime: number; hitchShader: number }[];
    /** `program`: its place in `programs`. */
    violations: ProgramViolation<number>[];
    hitches: ProgramHitch[];
    programs: WatchedProgram[];
}

export interface ProgramWatchOptions {
    /** A violation throws, where it happens. For tests. */
    strict?: boolean;
    /** A program compiled in time but first drawn while not allowed is a violation too. */
    firstUse?: boolean;
    /** A frame that comes this many milliseconds after the last is a hitch (50). */
    hitch?: number;
    /** No more hitches are kept (200); all are counted. */
    keep?: number;
}

/** Keeps what a WebGLRenderer compiles, and tells when it compiles at the wrong time. */
export class ProgramWatch {
    /** `renderer`: the WebGLRenderer to watch. */
    constructor(renderer: object, options?: ProgramWatchOptions);
    /** Where the application is, in its own words. */
    phase: string;
    /** Whether this is a time when programs may be compiled. */
    allowed: boolean;
    strict: boolean;
    firstUse: boolean;
    hitch: number;
    keep: number;
    readonly programs: WatchedProgram[];
    readonly violations: ProgramViolation[];
    readonly hitches: ProgramHitch[];
    readonly frames: number;
    /** A frame begins: one that comes late is kept as a hitch. */
    frame(now: number): void;
    /** The frames stop for a while: the next is not late. */
    pause(): void;
    /** Times every frame of the page from here on. */
    start(): this;
    stop(): void;
    /** What was seen, as plain data. */
    report(): ProgramReport;
    /** The report, in words. */
    text(): string;
    dispose(): void;
}

export interface WebGLStub {
    /** The context: pass it as a renderer's `context`, or have a canvas's `getContext()` return it. */
    gl: WebGL2RenderingContext;
    canvas: { width: number; height: number };
    /** The programs compiled. */
    programs: object[];
    /** The driver is done compiling: programs report themselves complete (`parallel`). */
    finishPrograms(): void;
    /** How many times a function of the context was called. */
    count(name: string): number;
    /** How many draws were asked for. */
    draws(): number;
    /** How many of the queries that wait for a program's link to complete. */
    blocking(): number;
    /** How many times a program was asked whether it is complete. */
    completionQueries(): number;
}

/** A WebGL2 context that draws nothing and counts what it is asked, to run WebGLRenderer without a browser. */
export function createWebGLStub(options?: { parallel?: boolean }): WebGLStub;

/** Makes a page that can draw nothing (jsdom) one an application can start on. Returns what puts it back. */
export function stubPage(stub: WebGLStub, scope?: object): () => void;

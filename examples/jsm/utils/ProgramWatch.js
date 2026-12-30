import { REVISION } from 'three';

// A switch a program is compiled with is short: the shader as written is not one. Nor is what it is called.
const SHORT = 64;
const NAMES = [ 'shaderName', 'shaderType' ];

const plural = ( n, what ) => `${ n } ${ what }${ n === 1 ? '' : what.endsWith( 'h' ) ? 'es' : 's' }`;

const named = ( o ) => o.name ? `${ o.type } "${ o.name }"` : o.type;

function switchesOf( parameters ) {

	const switches = {};

	for ( const name in parameters ) {

		const value = parameters[ name ];

		if ( typeof value === 'boolean' || typeof value === 'number' || ( typeof value === 'string' && value.length <= SHORT ) ) switches[ name ] = value;

	}

	return switches;

}

// Where an object hangs, from the top: by which it can be found when it has no name.
function pathOf( object ) {

	const path = [];

	for ( let o = object; o !== null; o = o.parent ) path.unshift( named( o ) );

	return path.join( ' > ' );

}

/**
 * Keeps what a {@link WebGLRenderer} compiles, and tells when it compiles at the wrong time.
 *
 * A shader program compiled while the application runs holds the frame that first draws with
 * it. So an application compiles what it needs while that does not show, as it loads or makes
 * things, and tells the watch when that time is over:
 *
 * ```js
 * const watch = new ProgramWatch( renderer );
 * watch.phase = 'loading';
 * // ... everything made and compiled ...
 * watch.phase = 'play';
 * watch.allowed = false;
 * ```
 *
 * Whatever is compiled from then on is a violation: kept in `violations`, with what asked for
 * it and why no program compiled before would do, and thrown where it happens if the watch is
 * `strict`, which is for tests. `start()` also keeps the frames that came late, with how much
 * of each went to programs, and `report()` gives all of it as plain data, to be sent wherever
 * it will be read.
 *
 * It needs no extension of WebGL, and no graphics card: a test can run it on a
 * `WebGLStub`.
 *
 * @three_import import { ProgramWatch } from 'three/addons/utils/ProgramWatch.js';
 */
class ProgramWatch {

	/**
	 * @param {WebGLRenderer} renderer - The renderer to watch.
	 * @param {Object} [options]
	 * @param {boolean} [options.strict=false] - Whether a violation throws, where it happens. For tests:
	 * the renderer is not left in a state to go on from.
	 * @param {boolean} [options.firstUse=false] - Whether a program compiled in time but first drawn
	 * while not allowed is a violation too. A first drawing waits for a program that is still compiling,
	 * and some drivers do part of their work then.
	 * @param {number} [options.hitch=50] - A frame is a hitch if it comes this many milliseconds after the last,
	 * @param {number} [options.ratio=2.5] - and this many times later than frames usually come on the device.
	 * @param {number} [options.keep=200] - No more hitches are kept; all are counted.
	 */
	constructor( renderer, { strict = false, firstUse = false, hitch = 50, ratio = 2.5, keep = 200 } = {} ) {

		/**
		 * Where the application is, in its own words: kept with what happens there.
		 *
		 * @type {string}
		 */
		this.phase = '';

		/**
		 * Whether this is a time when programs may be compiled.
		 *
		 * @type {boolean}
		 */
		this.allowed = true;

		this.strict = strict;
		this.firstUse = firstUse;
		this.hitch = hitch;
		this.ratio = ratio;
		this.keep = keep;

		/**
		 * The programs compiled, in order: each `{ phase, allowed, time, shader, material, object,
		 * path, target, why, made, used }`. `why` lists what sets it apart from the nearest program of its
		 * shader compiled before. `used` is `null` until it is drawn, then `{ phase, allowed, time, waited,
		 * compiling }`. Times are in milliseconds; `time` since the watch began.
		 *
		 * @type {Array<Object>}
		 */
		this.programs = [];

		/**
		 * What was compiled, or first drawn, while not allowed: each `{ kind, program, message }`.
		 *
		 * @type {Array<Object>}
		 */
		this.violations = [];

		/**
		 * The frames that came late for the device: each `{ phase, allowed, time, shader, programs }`, with
		 * the milliseconds since the frame before, how many of them went to programs, and how many programs.
		 *
		 * @type {Array<Object>}
		 */
		this.hitches = [];

		/**
		 * How many frames were timed.
		 *
		 * @type {number}
		 */
		this.frames = 0;

		this._renderer = renderer;
		this._began = performance.now();
		this._switches = [];
		this._byId = new Map();
		this._last = null;
		this._usual = null;
		this._phases = [];
		this._shader = 0;
		this._compiled = 0;
		this._hitches = 0;
		this._hitchesWithPrograms = 0;
		this._request = null;

		const debug = renderer.debug;

		this._created = debug.onProgramCreated;
		this._firstUse = debug.onProgramFirstUse;

		debug.onProgramCreated = ( program, info ) => {

			if ( typeof this._created === 'function' ) this._created( program, info );

			this._onCreated( program, info );

		};

		debug.onProgramFirstUse = ( program, info ) => {

			if ( typeof this._firstUse === 'function' ) this._firstUse( program, info );

			this._onFirstUse( program, info );

		};

	}

	// The phases, in the order the application went through them.
	_seen() {

		if ( this._phases.includes( this.phase ) === false ) this._phases.push( this.phase );

	}

	_onCreated( program, info ) {

		this._seen();

		const switches = switchesOf( info.parameters );

		// three's own shaders have a name; an application's, its own if it gave one, and are told apart by what they are written as
		const shader = switches.shaderID || switches.shaderName || switches.shaderType;
		const kind = switches.shaderID || `${ shader } ${ switches.customVertexShaderID } ${ switches.customFragmentShaderID }`;

		// what sets it apart from the nearest of its shader compiled before

		let why = null;

		for ( let i = 0; i < this.programs.length; i ++ ) {

			if ( this.programs[ i ].kind !== kind ) continue;

			const other = this._switches[ i ];
			const differs = [];

			for ( const name of new Set( [ ...Object.keys( switches ), ...Object.keys( other ) ] ) ) {

				if ( switches[ name ] !== other[ name ] && NAMES.includes( name ) === false ) differs.push( `${ name }: ${ switches[ name ] } (was ${ other[ name ] })` );

			}

			if ( why === null || differs.length < why.length ) why = differs;

		}

		const target = info.renderTarget;

		const kept = {
			phase: this.phase,
			allowed: this.allowed,
			time: performance.now() - this._began,
			shader,
			kind,
			material: named( info.material ),
			object: `${ named( info.object ) } (${ info.object.geometry.type })`,
			path: pathOf( info.object ),
			target: target === null ? 'canvas' : `render target ${ target.width }x${ target.height }`,
			why: why || [],
			made: info.time,
			used: null
		};

		this.programs.push( kept );
		this._switches.push( switches );
		this._byId.set( program.id, kept );

		this._shader += info.time;
		this._compiled ++;

		if ( this.allowed === false ) this._violation( 'compiled', kept );

	}

	_onFirstUse( program, info ) {

		const kept = this._byId.get( program.id );

		this._seen();
		this._shader += info.time;

		// compiled before the watch began: nothing is known of it

		if ( kept === undefined ) return;

		kept.used = { phase: this.phase, allowed: this.allowed, time: performance.now() - this._began, waited: info.time, compiling: info.ready === false };

		// one compiled while not allowed is told of already

		if ( this.firstUse === true && this.allowed === false && kept.allowed === true ) this._violation( 'first drawn', kept );

	}

	_violation( kind, program ) {

		const where = this.phase === '' ? '' : ` (phase "${ this.phase }")`;
		const before = kind === 'compiled' ? '.' : `; it was compiled${ program.phase === '' ? ' before' : ` in phase "${ program.phase }"` }.`;

		const message = [
			`THREE.ProgramWatch: shader program ${ kind } while not allowed${ where }${ before }`,
			`  program: ${ program.shader }, for ${ program.material }`,
			`  object: ${ program.object }, at ${ program.path }`,
			`  drawn to: ${ program.target }`,
			`  why new: ${ program.why.length === 0 ? 'the first program of this shader' : 'differs from the nearest earlier program in ' + program.why.join( ', ' ) }`
		].join( '\n' );

		this.violations.push( { kind, program, message } );

		if ( this.strict === true ) throw new Error( message );

	}

	/**
	 * A frame begins: one that comes late is kept as a hitch. Called by `start()`; an application
	 * with its own loop, or a test, may call it instead.
	 *
	 * @param {number} now - When, in milliseconds.
	 */
	frame( now ) {

		this._seen();

		if ( this._last !== null ) {

			const time = now - this._last;
			const usual = this._usual;

			this.frames ++;

			// late for this device: long, and several times as long as its frames usually are

			if ( usual !== null && time >= this.hitch && time >= usual * this.ratio ) {

				this._hitches ++;

				if ( this._compiled > 0 ) this._hitchesWithPrograms ++;

				if ( this.hitches.length < this.keep ) this.hitches.push( { phase: this.phase, allowed: this.allowed, time, shader: this._shader, programs: this._compiled } );

			}

			// How long frames usually are: one that came late tells little of that, but frames that stay slow are the new usual.

			this._usual = usual === null ? time : usual + ( Math.min( time, usual * this.ratio ) - usual ) * 0.1;

		}

		this._last = now;
		this._shader = 0;
		this._compiled = 0;

	}

	/**
	 * The frames stop for a while, as when the page is hidden: the next is not late.
	 */
	pause() {

		this._last = null;

	}

	/**
	 * Times every frame of the page from here on, but while it is hidden.
	 *
	 * @return {ProgramWatch} The watch.
	 */
	start() {

		const tick = ( now ) => {

			this.frame( now );
			this._request = requestAnimationFrame( tick );

		};

		this._hidden = () => this.pause();

		document.addEventListener( 'visibilitychange', this._hidden );

		this._request = requestAnimationFrame( tick );

		return this;

	}

	/**
	 * No longer times frames.
	 */
	stop() {

		if ( this._request === null ) return;

		cancelAnimationFrame( this._request );
		document.removeEventListener( 'visibilitychange', this._hidden );

		this._request = null;
		this.pause();

	}

	/**
	 * What was seen, as plain data that can be sent anywhere: where it ran, totals, each phase,
	 * the violations, the hitches and the programs.
	 *
	 * @return {Object} `{ environment, totals, phases, violations, hitches, programs }`.
	 */
	report() {

		const renderer = this._renderer;
		const gl = renderer.getContext();
		const unmasked = gl.getExtension( 'WEBGL_debug_renderer_info' );
		const gpu = unmasked !== null ? gl.getParameter( unmasked.UNMASKED_RENDERER_WEBGL ) : gl.getParameter( gl.RENDERER );

		const phases = this._phases.map( ( phase ) => ( { phase, programs: 0, made: 0, firstDrawn: 0, waited: 0, violations: 0, hitches: 0, hitchTime: 0, hitchShader: 0 } ) );
		const phaseOf = ( name ) => phases[ this._phases.indexOf( name ) ];

		let made = 0, waited = 0, firstDrawn = 0, firstDrawnLate = 0, waitedLate = 0;

		for ( const program of this.programs ) {

			const phase = phaseOf( program.phase );

			phase.programs ++;
			phase.made += program.made;
			made += program.made;

			if ( program.used !== null ) {

				const used = phaseOf( program.used.phase );

				used.firstDrawn ++;
				used.waited += program.used.waited;
				firstDrawn ++;
				waited += program.used.waited;

				if ( program.used.allowed === false ) {

					firstDrawnLate ++;
					waitedLate += program.used.waited;

				}

			}

		}

		for ( const violation of this.violations ) phaseOf( violation.kind === 'compiled' ? violation.program.phase : violation.program.used.phase ).violations ++;

		for ( const hitch of this.hitches ) {

			const phase = phaseOf( hitch.phase );

			phase.hitches ++;
			phase.hitchTime += hitch.time;
			phase.hitchShader += hitch.shader;

		}

		return {

			environment: {
				revision: REVISION,
				userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
				gpu: typeof gpu === 'string' ? gpu : 'unknown',
				parallelCompile: renderer.extensions.has( 'KHR_parallel_shader_compile' ),
				asyncShaderCompile: renderer.asyncShaderCompile === true
			},

			totals: {
				programs: this.programs.length,
				made,
				firstDrawn,
				waited,
				firstDrawnLate,
				waitedLate,
				violations: this.violations.length,
				frames: this.frames,
				usualFrame: this._usual === null ? 0 : this._usual,
				hitches: this._hitches,
				hitchesWithPrograms: this._hitchesWithPrograms
			},

			phases,

			violations: this.violations.map( ( { kind, program, message } ) => ( { kind, program: this.programs.indexOf( program ), message } ) ),

			hitches: this.hitches.map( ( hitch ) => ( { ...hitch } ) ),

			// (what tells programs of one shader apart is of no use outside)
			programs: this.programs.map( ( { kind, ...program } ) => program ) // eslint-disable-line no-unused-vars

		};

	}

	/**
	 * The report, in words: for a console, a log, or whoever is to act on it.
	 *
	 * @return {string} A few lines, then one for each phase, and each violation in full.
	 */
	text() {

		const { environment, totals, phases, violations } = this.report();
		const ms = ( n ) => `${ n.toFixed( 1 ) } ms`;

		const lines = [
			`THREE.ProgramWatch: ${ plural( totals.programs, 'program' ) } compiled (${ ms( totals.made ) } to make, ${ ms( totals.waited ) } waited for at first drawing), ${ plural( totals.violations, 'violation' ) }.`,
			`  ${ totals.firstDrawnLate } first drawn while not allowed (${ ms( totals.waitedLate ) } waited).`,
			`  ${ plural( totals.frames, 'frame' ) } timed, usually ${ ms( totals.usualFrame ) } apart; ${ plural( totals.hitches, 'hitch' ) }, ${ totals.hitchesWithPrograms } with a program compiled in it.`,
			`  three r${ environment.revision } on ${ environment.gpu }; background compile ${ environment.parallelCompile ? 'available' : 'not available' }; ${ environment.userAgent }`
		];

		for ( const phase of phases ) {

			lines.push( `  phase "${ phase.phase }": ${ plural( phase.programs, 'program' ) } compiled, ${ phase.firstDrawn } first drawn (${ ms( phase.waited ) } waited), ${ plural( phase.violations, 'violation' ) }, ${ plural( phase.hitches, 'hitch' ) } (${ ms( phase.hitchTime ) }, of which programs ${ ms( phase.hitchShader ) })` );

		}

		for ( const violation of violations ) lines.push( violation.message );

		return lines.join( '\n' );

	}

	/**
	 * Ends the watch: the renderer tells whoever it told before.
	 */
	dispose() {

		this.stop();

		this._renderer.debug.onProgramCreated = this._created;
		this._renderer.debug.onProgramFirstUse = this._firstUse;

	}

}

export { ProgramWatch };

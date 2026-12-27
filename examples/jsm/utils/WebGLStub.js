import { WebGLConstants } from './WebGLConstants.js';

// From https://www.khronos.org/registry/webgl/extensions/KHR_parallel_shader_compile/
const COMPLETION_STATUS_KHR = 0x91B1;

// Queries that make a driver wait for a program's link to complete.
const BLOCKING = [ 'getProgramParameter', 'getProgramInfoLog', 'getShaderParameter', 'getShaderInfoLog',
	'getActiveUniform', 'getUniformLocation', 'getActiveAttrib', 'getAttribLocation' ];

const DRAWS = [ 'drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced' ];

/**
 * A WebGL2 context that draws nothing and counts what it is asked, to run WebGLRenderer
 * without a browser: in a test, pass it as the renderer's `context`, or have a canvas's
 * `getContext()` return it. What a scene compiles and draws can then be checked in Node.js.
 * Programs link at once unless `parallel` is set: then they report themselves incomplete
 * until `finishPrograms()` is called, as with KHR_parallel_shader_compile.
 *
 * @param {Object} [options]
 * @param {boolean} [options.parallel=true] - Whether KHR_parallel_shader_compile is offered.
 * @return {Object} `{ gl, canvas, programs, finishPrograms, count, draws, blocking, completionQueries }`.
 */
function createWebGLStub( { parallel = true } = {} ) {

	const counts = new Map();
	const programs = [];
	let nextId = 1;
	let blocking = 0;
	let completionQueries = 0;

	const canvas = { width: 300, height: 150, style: {}, addEventListener() {}, removeEventListener() {} };

	const object = ( kind ) => ( { kind, id: nextId ++ } );

	const parameters = {
		[ WebGLConstants.VERSION ]: 'WebGL 2.0 (OpenGL ES 3.0 Chromium)',
		[ WebGLConstants.SHADING_LANGUAGE_VERSION ]: 'WebGL GLSL ES 3.00 (OpenGL ES GLSL ES 3.0 Chromium)',
		[ WebGLConstants.SCISSOR_BOX ]: new Int32Array( [ 0, 0, canvas.width, canvas.height ] ),
		[ WebGLConstants.VIEWPORT ]: new Int32Array( [ 0, 0, canvas.width, canvas.height ] ),
		[ WebGLConstants.MAX_TEXTURE_SIZE ]: 4096,
		[ WebGLConstants.MAX_CUBE_MAP_TEXTURE_SIZE ]: 4096,
		[ WebGLConstants.MAX_3D_TEXTURE_SIZE ]: 2048
	};

	const implemented = {

		canvas,
		drawingBufferWidth: canvas.width,
		drawingBufferHeight: canvas.height,

		getContextAttributes: () => ( { alpha: true, depth: true, stencil: false, antialias: false, premultipliedAlpha: true } ),
		getSupportedExtensions: () => parallel ? [ 'KHR_parallel_shader_compile' ] : [],
		getExtension: ( name ) => ( parallel && name === 'KHR_parallel_shader_compile' ) ? {} : null,
		getParameter: ( name ) => name in parameters ? parameters[ name ] : 16,
		getShaderPrecisionFormat: () => ( { rangeMin: 127, rangeMax: 127, precision: 23 } ),
		getError: () => WebGLConstants.NO_ERROR,
		isContextLost: () => false,
		checkFramebufferStatus: () => WebGLConstants.FRAMEBUFFER_COMPLETE,

		createBuffer: () => object( 'buffer' ),
		createFramebuffer: () => object( 'framebuffer' ),
		createRenderbuffer: () => object( 'renderbuffer' ),
		createTexture: () => object( 'texture' ),
		createVertexArray: () => object( 'vertexArray' ),
		createShader: () => object( 'shader' ),

		createProgram: () => {

			const program = object( 'program' );
			program.complete = ! parallel;
			programs.push( program );
			return program;

		},

		getProgramParameter: ( program, name ) => {

			if ( name === COMPLETION_STATUS_KHR ) {

				completionQueries ++;
				return program.complete;

			}

			blocking ++;

			if ( name === WebGLConstants.ACTIVE_UNIFORMS || name === WebGLConstants.ACTIVE_ATTRIBUTES ) return 0;
			return true;

		},

		getShaderParameter: () => true,
		getProgramInfoLog: () => '',
		getShaderInfoLog: () => ''

	};

	// What the context is asked: each function is made once, and counts its calls.

	const functions = {};

	function functionOf( name, does ) {

		const waits = BLOCKING.includes( name ) && name !== 'getProgramParameter';

		counts.set( name, 0 );

		return ( ...args ) => {

			counts.set( name, counts.get( name ) + 1 );

			if ( waits ) blocking ++;

			return does !== undefined ? does( ...args ) : undefined;

		};

	}

	const gl = new Proxy( implemented, {

		get( target, name ) {

			if ( name in WebGLConstants ) return WebGLConstants[ name ];

			const value = target[ name ];

			if ( typeof name !== 'string' || ( value !== undefined && typeof value !== 'function' ) ) return value;

			return functions[ name ] || ( functions[ name ] = functionOf( name, value ) );

		}

	} );

	const count = ( name ) => counts.get( name ) || 0;

	return {

		gl,
		canvas,
		programs,

		// the driver is done compiling: programs report themselves complete
		finishPrograms() {

			for ( const program of programs ) program.complete = true;

		},

		// how many times a function of the context was called
		count,

		// how many draws were asked for
		draws: () => DRAWS.reduce( ( sum, name ) => sum + count( name ), 0 ),

		// how many of the queries that wait for a program's link to complete
		blocking: () => blocking,

		// how many times a program was asked whether it is complete
		completionQueries: () => completionQueries

	};

}

export { createWebGLStub };

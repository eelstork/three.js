/* global QUnit */

import {
	BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, Scene, WebGLRenderer, WebGLRenderTarget
} from 'three';

import { ProgramWatch } from '../../../../examples/jsm/utils/ProgramWatch.js';
import { createWebGLStub } from '../../../../examples/jsm/utils/WebGLStub.js';

// A renderer that draws nothing, a scene of one box, and a watch on the renderer.
function stage( options ) {

	const stub = createWebGLStub( { parallel: false } );
	const renderer = new WebGLRenderer( { canvas: stub.canvas, context: stub.gl } );

	const scene = new Scene();

	const camera = new PerspectiveCamera();
	camera.position.z = 5;

	const material = new MeshBasicMaterial();
	material.name = 'paint';

	const mesh = new Mesh( new BoxGeometry(), material );
	mesh.name = 'box';

	const group = new Group();
	group.name = 'props';
	group.add( mesh );
	scene.add( group );

	const watch = new ProgramWatch( renderer, options );

	return { stub, renderer, scene, camera, mesh, group, watch, draw: () => renderer.render( scene, camera ) };

}

// Something that needs a program of its own.
function another( name = 'lamp' ) {

	const material = new MeshLambertMaterial();
	material.name = name;

	const mesh = new Mesh( new BoxGeometry(), material );
	mesh.name = name;

	return mesh;

}

export default QUnit.module( 'Addons', () => {

	QUnit.module( 'Utils', () => {

		QUnit.module( 'ProgramWatch', () => {

			QUnit.module( 'what is compiled', () => {

				QUnit.test( 'each program is kept with what asked for it, and where the application was', ( assert ) => {

					const s = stage();
					s.watch.phase = 'title';

					s.draw();
					s.draw();

					assert.strictEqual( s.watch.programs.length, 1, 'one program' );

					const program = s.watch.programs[ 0 ];

					assert.strictEqual( program.phase, 'title' );
					assert.strictEqual( program.allowed, true );
					assert.strictEqual( program.shader, 'basic' );
					assert.strictEqual( program.material, 'MeshBasicMaterial "paint"' );
					assert.strictEqual( program.object, 'Mesh "box" (BoxGeometry)' );
					assert.strictEqual( program.path, 'Scene > Group "props" > Mesh "box"' );
					assert.strictEqual( program.target, 'canvas' );
					assert.deepEqual( program.why, [], 'the first of its shader' );
					assert.ok( program.made >= 0, 'how long it took to make' );

				} );

				QUnit.test( 'one drawn to a render target says which', ( assert ) => {

					const s = stage();

					s.renderer.setRenderTarget( new WebGLRenderTarget( 64, 32 ) );
					s.draw();

					assert.strictEqual( s.watch.programs[ 0 ].target, 'render target 64x32' );

				} );

				QUnit.test( 'one of a shader compiled before says what sets it apart from the nearest of them', ( assert ) => {

					const s = stage();

					s.draw();

					const glass = new Mesh( s.mesh.geometry, new MeshBasicMaterial( { transparent: true } ) );
					s.scene.add( glass );
					s.draw();

					const flat = new Mesh( s.mesh.geometry, new MeshBasicMaterial( { transparent: true, fog: false } ) );
					s.scene.add( flat );
					s.draw();

					assert.deepEqual( s.watch.programs[ 1 ].why, [ 'opaque: false (was true)' ] );
					assert.deepEqual( s.watch.programs[ 2 ].why, [ 'useFog: false (was true)' ], 'the nearest is the second' );

				} );

				QUnit.test( 'its first drawing is kept with it: where, and how long it waited', ( assert ) => {

					const s = stage();
					s.watch.phase = 'title';

					s.renderer.compile( s.scene, s.camera );

					assert.strictEqual( s.watch.programs[ 0 ].used, null, 'compiled, not drawn' );

					s.watch.phase = 'play';
					s.draw();

					const { used } = s.watch.programs[ 0 ];

					assert.strictEqual( used.phase, 'play' );
					assert.strictEqual( used.allowed, true );
					assert.strictEqual( used.compiling, false );
					assert.ok( used.waited >= 0 );

				} );

				QUnit.test( 'a program compiled before the watch began is not known: its first drawing is let by', ( assert ) => {

					const stub = createWebGLStub( { parallel: false } );
					const renderer = new WebGLRenderer( { canvas: stub.canvas, context: stub.gl } );

					const scene = new Scene();
					scene.add( new Mesh( new BoxGeometry(), new MeshBasicMaterial() ) );

					const camera = new PerspectiveCamera();
					renderer.compile( scene, camera );

					const watch = new ProgramWatch( renderer, { firstUse: true, strict: true } );
					watch.allowed = false;

					renderer.render( scene, camera );

					assert.strictEqual( watch.programs.length, 0 );
					assert.strictEqual( watch.violations.length, 0 );

				} );

				QUnit.test( 'what the application had set to be told is still told', ( assert ) => {

					const stub = createWebGLStub( { parallel: false } );
					const renderer = new WebGLRenderer( { canvas: stub.canvas, context: stub.gl } );

					const told = [];
					renderer.debug.onProgramCreated = () => told.push( 'created' );
					renderer.debug.onProgramFirstUse = () => told.push( 'used' );

					const watch = new ProgramWatch( renderer );

					const scene = new Scene();
					scene.add( new Mesh( new BoxGeometry(), new MeshBasicMaterial() ) );
					renderer.render( scene, new PerspectiveCamera() );

					assert.deepEqual( told, [ 'created', 'used' ] );
					assert.strictEqual( watch.programs.length, 1 );

					watch.dispose();
					scene.add( another() );
					renderer.render( scene, new PerspectiveCamera() );

					assert.deepEqual( told, [ 'created', 'used', 'created', 'used' ], 'and is again once the watch is over' );
					assert.strictEqual( watch.programs.length, 1, 'which keeps no more' );

				} );

			} );

			QUnit.module( 'the wrong time', () => {

				QUnit.test( 'a program compiled while it is not allowed is kept as a violation, which says what and why', ( assert ) => {

					const s = stage();
					s.watch.phase = 'title';
					s.draw();

					s.watch.phase = 'fight';
					s.watch.allowed = false;
					s.draw();

					assert.strictEqual( s.watch.violations.length, 0, 'nothing new, nothing wrong' );

					s.group.add( another() );
					s.draw();

					assert.strictEqual( s.watch.violations.length, 1 );

					const violation = s.watch.violations[ 0 ];

					assert.strictEqual( violation.kind, 'compiled' );
					assert.strictEqual( violation.program, s.watch.programs[ 1 ] );
					assert.strictEqual( violation.message, [
						'THREE.ProgramWatch: shader program compiled while not allowed (phase "fight").',
						'  program: lambert, for MeshLambertMaterial "lamp"',
						'  object: Mesh "lamp" (BoxGeometry), at Scene > Group "props" > Mesh "lamp"',
						'  drawn to: canvas',
						'  why new: the first program of this shader'
					].join( '\n' ) );

				} );

				QUnit.test( 'the message of one that differs from an earlier one says in what', ( assert ) => {

					const s = stage();
					s.draw();

					s.watch.allowed = false;
					s.scene.add( new Mesh( s.mesh.geometry, new MeshBasicMaterial( { transparent: true } ) ) );
					s.draw();

					assert.ok( s.watch.violations[ 0 ].message.endsWith( '  why new: differs from the nearest earlier program in opaque: false (was true)' ), s.watch.violations[ 0 ].message );
					assert.ok( s.watch.violations[ 0 ].message.includes( '(phase "")' ) === false, 'no phase, none told' );

				} );

				QUnit.test( 'strict: it breaks the run there, with the same message', ( assert ) => {

					const s = stage( { strict: true } );
					s.draw();

					s.watch.phase = 'fight';
					s.watch.allowed = false;
					s.group.add( another() );

					assert.throws( () => s.draw(), ( error ) => error.message === s.watch.violations[ 0 ].message && /compiled while not allowed \(phase "fight"\)/.test( error.message ) );

				} );

				QUnit.test( 'a program compiled in time and first drawn while it is not allowed is no violation unless asked', ( assert ) => {

					const s = stage();
					s.watch.phase = 'title';
					s.renderer.compile( s.scene, s.camera );

					s.watch.phase = 'fight';
					s.watch.allowed = false;
					s.draw();

					assert.strictEqual( s.watch.violations.length, 0 );
					assert.strictEqual( s.watch.programs[ 0 ].used.allowed, false, 'kept all the same' );

				} );

				QUnit.test( 'firstUse: a first drawing while it is not allowed is a violation too', ( assert ) => {

					const s = stage( { firstUse: true } );
					s.watch.phase = 'title';
					s.renderer.compile( s.scene, s.camera );

					s.watch.phase = 'fight';
					s.watch.allowed = false;
					s.draw();

					assert.strictEqual( s.watch.violations.length, 1 );
					assert.strictEqual( s.watch.violations[ 0 ].kind, 'first drawn' );
					assert.strictEqual( s.watch.violations[ 0 ].message.split( '\n' )[ 0 ], 'THREE.ProgramWatch: shader program first drawn while not allowed (phase "fight"); it was compiled in phase "title".' );

				} );

				QUnit.test( 'firstUse and strict: that breaks the run too', ( assert ) => {

					const s = stage( { firstUse: true, strict: true } );
					s.renderer.compile( s.scene, s.camera );

					s.watch.allowed = false;

					assert.throws( () => s.draw(), /first drawn while not allowed/ );

				} );

				QUnit.test( 'one compiled and drawn while not allowed is one violation, not two', ( assert ) => {

					const s = stage( { firstUse: true } );

					s.watch.allowed = false;
					s.draw();

					assert.deepEqual( s.watch.violations.map( ( v ) => v.kind ), [ 'compiled' ] );

				} );

			} );

			QUnit.module( 'frames', () => {

				QUnit.test( 'a frame that comes late is kept as a hitch, with how much of it went to programs', ( assert ) => {

					const s = stage( { hitch: 50 } );
					s.watch.phase = 'title';

					s.watch.frame( 1000 );
					s.watch.frame( 1016 );
					s.draw();
					s.watch.frame( 1136 );

					s.watch.phase = 'fight';
					s.watch.frame( 1152 );
					s.watch.frame( 1252 );

					assert.strictEqual( s.watch.frames, 4, 'frames since the first' );
					assert.strictEqual( s.watch.hitches.length, 2 );

					const [ first, second ] = s.watch.hitches;

					assert.strictEqual( first.phase, 'title' );
					assert.strictEqual( first.time, 120 );
					assert.strictEqual( first.programs, 1, 'a program was compiled in it' );
					assert.ok( first.shader >= 0 );

					assert.strictEqual( second.phase, 'fight' );
					assert.strictEqual( second.time, 100 );
					assert.strictEqual( second.programs, 0, 'none in this one' );
					assert.strictEqual( second.shader, 0 );

				} );

				QUnit.test( 'a pause is no hitch: the next frame starts afresh', ( assert ) => {

					const s = stage();

					s.watch.frame( 1000 );
					s.watch.pause();
					s.watch.frame( 9000 );
					s.watch.frame( 9016 );

					assert.strictEqual( s.watch.hitches.length, 0 );

				} );

				QUnit.test( 'no more hitches are kept than asked, but all are counted', ( assert ) => {

					const s = stage( { keep: 2 } );

					// every other frame comes late
					for ( let i = 0, now = 0; i < 9; i ++ ) s.watch.frame( now += i % 2 ? 16 : 100 );

					assert.strictEqual( s.watch.hitches.length, 2 );
					assert.strictEqual( s.watch.report().totals.hitches, 4 );

				} );

				QUnit.test( 'late is late for the device: where every frame is slow, none of them is a hitch', ( assert ) => {

					const s = stage( { hitch: 50 } );

					// a page that draws four frames a second
					for ( let i = 0; i < 20; i ++ ) s.watch.frame( i * 250 );

					assert.strictEqual( s.watch.hitches.length, 0 );
					assert.strictEqual( Math.round( s.watch.report().totals.usualFrame ), 250, 'how long its frames usually take is told' );

					// but one that takes three times as long is
					s.watch.frame( 20 * 250 + 500 );

					assert.strictEqual( s.watch.hitches.length, 1 );
					assert.strictEqual( s.watch.hitches[ 0 ].time, 750 );

					// and so is the next: one hitch does not make slow the usual
					s.watch.frame( 20 * 250 + 500 + 250 );
					s.watch.frame( 20 * 250 + 500 + 250 + 750 );

					assert.strictEqual( s.watch.hitches.length, 2 );

					// but frames that stay slow are
					for ( let i = 0, now = 6500; i < 30; i ++ ) s.watch.frame( now += 750 );

					assert.ok( s.watch.hitches.length < 8, `${ s.watch.hitches.length } hitches` );

				} );

				QUnit.test( 'a frame that is quick enough is no hitch, however much slower than the rest', ( assert ) => {

					const s = stage( { hitch: 50 } );

					for ( let i = 0, now = 0; i < 20; i ++ ) s.watch.frame( now += i === 15 ? 40 : 8 );

					assert.strictEqual( s.watch.hitches.length, 0 );

				} );

			} );

			QUnit.module( 'start', ( hooks ) => {

				// a page: frames that come when the test says, and that can be hidden

				let page, before;

				hooks.beforeEach( () => {

					page = { next: null, cancelled: null, listeners: new Map() };
					before = { requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame, document: globalThis.document };

					globalThis.requestAnimationFrame = ( callback ) => {

						page.next = callback;
						return 7;

					};

					globalThis.cancelAnimationFrame = ( id ) => page.cancelled = id;
					globalThis.document = { addEventListener: ( name, f ) => page.listeners.set( name, f ), removeEventListener: ( name ) => page.listeners.delete( name ) };

				} );

				hooks.afterEach( () => Object.assign( globalThis, before ) );

				QUnit.test( 'times every frame of the page, but while it is hidden; stop ends that', ( assert ) => {

					const s = stage();

					assert.strictEqual( s.watch.start(), s.watch, 'gives the watch' );

					page.next( 0 );
					page.next( 16 );
					page.next( 32 );

					assert.strictEqual( s.watch.frames, 2 );

					// hidden for a while: the frame after is not late

					page.listeners.get( 'visibilitychange' )();
					page.next( 5000 );
					page.next( 5016 );

					assert.strictEqual( s.watch.frames, 3 );
					assert.strictEqual( s.watch.hitches.length, 0 );

					s.watch.stop();

					assert.strictEqual( page.cancelled, 7 );
					assert.strictEqual( page.listeners.size, 0 );

				} );

				QUnit.test( 'stop, and dispose, of a watch that times nothing do nothing to the page', ( assert ) => {

					const s = stage();

					s.watch.stop();
					s.watch.dispose();

					assert.strictEqual( page.cancelled, null );

				} );

			} );

			QUnit.module( 'report', () => {

				QUnit.test( 'what was seen, as plain data: totals, each phase, violations, hitches, programs', ( assert ) => {

					const s = stage();
					s.watch.phase = 'title';
					s.watch.frame( 0 );
					s.draw();
					s.watch.frame( 16 );

					s.watch.phase = 'fight';
					s.watch.allowed = false;
					s.group.add( another() );
					s.draw();
					s.watch.frame( 216 );

					const report = JSON.parse( JSON.stringify( s.watch.report() ) );

					assert.strictEqual( report.totals.programs, 2 );
					assert.strictEqual( report.totals.violations, 1 );
					assert.strictEqual( report.totals.frames, 2 );
					assert.strictEqual( report.totals.hitches, 1 );
					assert.strictEqual( report.totals.hitchesWithPrograms, 1 );

					assert.deepEqual( report.phases.map( ( p ) => [ p.phase, p.programs, p.firstDrawn, p.violations, p.hitches ] ), [[ 'title', 1, 1, 0, 0 ], [ 'fight', 1, 1, 1, 1 ]] );

					assert.strictEqual( report.totals.firstDrawnLate, 1, 'first drawn while not allowed, violation or not' );
					assert.ok( report.totals.waitedLate >= 0 );

					assert.strictEqual( report.violations[ 0 ].kind, 'compiled' );
					assert.strictEqual( report.violations[ 0 ].program, 1, 'which program, by its place' );
					assert.strictEqual( report.programs[ 1 ].material, 'MeshLambertMaterial "lamp"' );
					assert.strictEqual( report.hitches[ 0 ].time, 200 );

					assert.strictEqual( report.environment.parallelCompile, false );
					assert.strictEqual( report.environment.asyncShaderCompile, true );
					assert.strictEqual( typeof report.environment.revision, 'string' );
					assert.strictEqual( report.environment.gpu, 'unknown', 'the stub tells of none' );

				} );

				QUnit.test( 'phases come in the order the application went through them, whatever happened in each', ( assert ) => {

					const s = stage();

					s.watch.phase = 'title';
					s.watch.frame( 0 );
					s.watch.frame( 16 );

					s.watch.phase = 'menu';
					s.watch.frame( 32 );

					s.watch.phase = 'fight';
					s.draw();
					s.watch.frame( 48 );

					assert.deepEqual( s.watch.report().phases.map( ( p ) => p.phase ), [ 'title', 'menu', 'fight' ] );

				} );

				QUnit.test( 'and as text, for whoever reads it', ( assert ) => {

					const s = stage();
					s.watch.phase = 'fight';
					s.watch.allowed = false;
					s.watch.frame( 0 );
					s.watch.frame( 16 );
					s.draw();
					s.watch.frame( 316 );

					const text = s.watch.text();

					assert.ok( text.includes( '1 program' ), text );
					assert.ok( text.includes( '1 violation' ), text );
					assert.ok( text.includes( 'compiled while not allowed (phase "fight")' ), text );
					assert.ok( text.includes( '1 hitch' ), text );

				} );

				QUnit.test( 'nothing seen, nothing to say but that', ( assert ) => {

					const text = stage().watch.text();

					assert.ok( text.includes( '0 programs' ), text );
					assert.ok( text.includes( '0 violations' ), text );

				} );

			} );

		} );

	} );

} );

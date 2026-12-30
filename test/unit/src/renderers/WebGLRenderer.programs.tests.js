/* global QUnit */

import { WebGLRenderer } from '../../../../src/renderers/WebGLRenderer.js';
import { WebGLRenderTarget } from '../../../../src/renderers/WebGLRenderTarget.js';
import { Scene } from '../../../../src/scenes/Scene.js';
import { PerspectiveCamera } from '../../../../src/cameras/PerspectiveCamera.js';
import { Mesh } from '../../../../src/objects/Mesh.js';
import { BoxGeometry } from '../../../../src/geometries/BoxGeometry.js';
import { MeshBasicMaterial } from '../../../../src/materials/MeshBasicMaterial.js';
import { MeshLambertMaterial } from '../../../../src/materials/MeshLambertMaterial.js';
import { MeshNormalMaterial } from '../../../../src/materials/MeshNormalMaterial.js';
import { DirectionalLight } from '../../../../src/lights/DirectionalLight.js';

import { DoubleSide, SRGBColorSpace } from '../../../../src/constants.js';

import { createWebGLStub } from '../../../../examples/jsm/utils/WebGLStub.js';

// A renderer on a context that draws nothing, with a scene of one mesh.
function stage( options ) {

	const stub = createWebGLStub( options );
	const renderer = new WebGLRenderer( { canvas: stub.canvas, context: stub.gl } );

	const scene = new Scene();

	const camera = new PerspectiveCamera();
	camera.position.z = 5;

	const mesh = new Mesh( new BoxGeometry(), new MeshBasicMaterial() );
	scene.add( mesh );

	return { stub, renderer, scene, camera, mesh };

}

function withShadow( { renderer, scene, mesh } ) {

	const light = new DirectionalLight();
	light.castShadow = true;
	scene.add( light );

	mesh.castShadow = true;
	renderer.shadowMap.enabled = true;

	return light;

}

function record( renderer, name ) {

	const events = [];
	renderer.debug[ name ] = ( program, info ) => events.push( { program, info } );
	return events;

}

export default QUnit.module( 'Renderers', () => {

	QUnit.module( 'WebGLRenderer programs', () => {

		QUnit.module( 'debug.onProgramCreated', () => {

			QUnit.test( 'tells once what made a program', ( assert ) => {

				const { renderer, scene, camera, mesh } = stage( { parallel: false } );
				const events = record( renderer, 'onProgramCreated' );

				let parameters;
				mesh.material.onBeforeCompile = ( p ) => parameters = p;

				renderer.render( scene, camera );
				renderer.render( scene, camera );

				assert.strictEqual( events.length, 1, 'one program, one call' );

				const { program, info } = events[ 0 ];

				assert.strictEqual( program, renderer.info.programs[ 0 ], 'the program' );
				assert.strictEqual( info.material, mesh.material, 'the material' );
				assert.strictEqual( info.object, mesh, 'the object' );
				assert.strictEqual( info.renderTarget, null, 'the render target' );
				assert.strictEqual( info.parameters, parameters, 'the parameters the program is made from' );
				assert.ok( info.time >= 0, 'the time it took' );

			} );

			QUnit.test( 'is silent when a material reuses a program', ( assert ) => {

				const { renderer, scene, camera, mesh } = stage( { parallel: false } );
				const events = record( renderer, 'onProgramCreated' );

				scene.add( new Mesh( mesh.geometry, new MeshBasicMaterial() ) );

				renderer.render( scene, camera );

				assert.strictEqual( renderer.info.programs.length, 1 );
				assert.strictEqual( events.length, 1 );

			} );

			QUnit.test( 'names the render target a program is made for', ( assert ) => {

				const { renderer, scene, camera } = stage( { parallel: false } );
				const events = record( renderer, 'onProgramCreated' );

				const target = new WebGLRenderTarget( 4, 4 );

				renderer.setRenderTarget( target );
				renderer.render( scene, camera );

				assert.strictEqual( events.length, 1 );
				assert.strictEqual( events[ 0 ].info.renderTarget, target );

			} );

			QUnit.test( 'tells of the programs of the shadow pass', ( assert ) => {

				const s = stage( { parallel: false } );
				const events = record( s.renderer, 'onProgramCreated' );
				const light = withShadow( s );

				s.renderer.render( s.scene, s.camera );

				const depth = events.filter( ( { info } ) => info.material.isMeshDepthMaterial );

				assert.strictEqual( events.length, 2, 'depth and colour' );
				assert.strictEqual( depth.length, 1 );
				assert.strictEqual( depth[ 0 ].info.object, s.mesh, 'the caster' );
				assert.strictEqual( depth[ 0 ].info.renderTarget, light.shadow.map, 'the shadow map' );

			} );

			QUnit.test( 'tells of the programs compile() makes', ( assert ) => {

				const { renderer, scene, camera, mesh } = stage( { parallel: false } );
				const created = record( renderer, 'onProgramCreated' );
				const used = record( renderer, 'onProgramFirstUse' );

				renderer.compile( scene, camera );

				assert.strictEqual( created.length, 1 );
				assert.strictEqual( created[ 0 ].info.material, mesh.material );
				assert.strictEqual( used.length, 0, 'made, not used' );

			} );

		} );

		QUnit.module( 'debug.onProgramFirstUse', () => {

			QUnit.test( 'tells once how long the first use took', ( assert ) => {

				const { renderer, scene, camera } = stage( { parallel: false } );
				const events = record( renderer, 'onProgramFirstUse' );

				renderer.render( scene, camera );
				renderer.render( scene, camera );

				assert.strictEqual( events.length, 1 );
				assert.strictEqual( events[ 0 ].program, renderer.info.programs[ 0 ] );
				assert.ok( events[ 0 ].info.time >= 0 );

			} );

			QUnit.test( 'tells whether the program was ready, or was waited for', ( assert ) => {

				const waited = stage();
				waited.renderer.asyncShaderCompile = false;
				const waitedEvents = record( waited.renderer, 'onProgramFirstUse' );

				waited.renderer.render( waited.scene, waited.camera );

				assert.strictEqual( waitedEvents[ 0 ].info.ready, false, 'used while compiling' );

				const ready = stage();
				const readyEvents = record( ready.renderer, 'onProgramFirstUse' );

				ready.renderer.render( ready.scene, ready.camera );
				ready.stub.finishPrograms();
				ready.renderer.render( ready.scene, ready.camera );

				assert.strictEqual( readyEvents.length, 1 );
				assert.strictEqual( readyEvents[ 0 ].info.ready, true, 'used once compiled' );

			} );

		} );

		QUnit.module( 'compileAsync', () => {

			QUnit.test( 'is done once each program has been used a first time: drawing waits for nothing', async ( assert ) => {

				const { stub, renderer, scene, camera } = stage();
				const used = record( renderer, 'onProgramFirstUse' );

				const done = renderer.compileAsync( scene, camera );

				assert.strictEqual( used.length, 0, 'still compiling' );
				assert.strictEqual( stub.blocking(), 0 );

				stub.finishPrograms();
				await done;

				assert.strictEqual( used.length, 1, 'used once compiled' );
				assert.strictEqual( used[ 0 ].info.ready, true );

				const waited = stub.blocking();

				renderer.render( scene, camera );

				assert.strictEqual( used.length, 1, 'not for the first time when drawn' );
				assert.strictEqual( stub.blocking(), waited, 'which waits for nothing' );
				assert.strictEqual( stub.draws(), 1 );

			} );

			QUnit.test( 'without KHR_parallel_shader_compile too', async ( assert ) => {

				const { renderer, scene, camera } = stage( { parallel: false } );
				const used = record( renderer, 'onProgramFirstUse' );

				await renderer.compileAsync( scene, camera );

				assert.strictEqual( used.length, 1 );

			} );

			QUnit.test( 'for every program of a material: both sides of one drawn in two passes', async ( assert ) => {

				const { renderer, scene, camera, mesh } = stage( { parallel: false } );
				const used = record( renderer, 'onProgramFirstUse' );

				mesh.material.transparent = true;
				mesh.material.side = DoubleSide;

				await renderer.compileAsync( scene, camera );

				assert.strictEqual( renderer.info.programs.length, 2 );
				assert.strictEqual( used.length, 2 );

			} );

		} );

		QUnit.module( 'asyncShaderCompile', () => {

			QUnit.test( 'is on', ( assert ) => {

				assert.strictEqual( stage().renderer.asyncShaderCompile, true );

			} );

			QUnit.test( 'leaves out what is still compiling, without waiting', ( assert ) => {

				const { stub, renderer, scene, camera } = stage();

				renderer.render( scene, camera );

				assert.strictEqual( stub.programs.length, 1, 'the program is made' );
				assert.strictEqual( stub.draws(), 0, 'nothing drawn' );
				assert.strictEqual( stub.blocking(), 0, 'nothing waited for' );
				assert.strictEqual( renderer.info.render.calls, 0 );
				assert.strictEqual( renderer.info.render.deferred, 1 );

				stub.finishPrograms();
				renderer.render( scene, camera );

				assert.strictEqual( stub.draws(), 1, 'drawn once compiled' );
				assert.strictEqual( renderer.info.render.calls, 1 );
				assert.strictEqual( renderer.info.render.deferred, 0 );

			} );

			QUnit.test( 'waits when turned off', ( assert ) => {

				const { stub, renderer, scene, camera } = stage();
				renderer.asyncShaderCompile = false;

				renderer.render( scene, camera );

				assert.strictEqual( stub.draws(), 1 );
				assert.strictEqual( renderer.info.render.deferred, 0 );

			} );

			QUnit.test( 'waits without KHR_parallel_shader_compile', ( assert ) => {

				const { stub, renderer, scene, camera } = stage( { parallel: false } );

				renderer.render( scene, camera );

				assert.strictEqual( stub.draws(), 1 );

			} );

			QUnit.test( 'draws what is compiled while the rest compiles', ( assert ) => {

				const { stub, renderer, scene, camera, mesh } = stage();

				renderer.render( scene, camera );
				stub.finishPrograms();

				scene.add( new Mesh( mesh.geometry, new MeshNormalMaterial() ) );
				renderer.render( scene, camera );

				assert.strictEqual( stub.draws(), 1 );
				assert.strictEqual( renderer.info.render.deferred, 1 );

			} );

			QUnit.test( 'asks once a render whether a program is compiled', ( assert ) => {

				const { stub, renderer, scene, camera, mesh } = stage();

				scene.add( new Mesh( mesh.geometry, mesh.material ) );
				scene.add( new Mesh( mesh.geometry, mesh.material ) );

				renderer.render( scene, camera );

				assert.strictEqual( renderer.info.render.deferred, 3 );
				assert.strictEqual( stub.completionQueries(), 1 );

				renderer.render( scene, camera );

				assert.strictEqual( stub.completionQueries(), 2 );

			} );

			QUnit.test( 'waits in a render target', ( assert ) => {

				const { stub, renderer, scene, camera } = stage();

				renderer.setRenderTarget( new WebGLRenderTarget( 4, 4 ) );
				renderer.render( scene, camera );

				assert.strictEqual( stub.draws(), 1 );

			} );

			QUnit.test( 'leaves out in a render target that allows it', ( assert ) => {

				const { stub, renderer, scene, camera } = stage();

				const target = new WebGLRenderTarget( 4, 4 );
				target.asyncShaderCompile = true;

				renderer.setRenderTarget( target );
				renderer.render( scene, camera );

				assert.strictEqual( stub.draws(), 0 );

				stub.finishPrograms();
				renderer.render( scene, camera );

				assert.strictEqual( stub.draws(), 1 );

			} );

			QUnit.test( 'leaves out in an XR render target', ( assert ) => {

				const { stub, renderer, scene, camera } = stage();

				// as WebXRManager makes them
				const target = new WebGLRenderTarget( 4, 4, { colorSpace: SRGBColorSpace } );
				target.isXRRenderTarget = true;

				renderer.setRenderTarget( target );
				renderer.render( scene, camera );

				assert.strictEqual( stub.draws(), 0 );

			} );

			QUnit.test( 'a render target\'s leave is copied with it', ( assert ) => {

				const target = new WebGLRenderTarget( 4, 4 );

				assert.strictEqual( target.asyncShaderCompile, false, 'not allowed unless said' );

				target.asyncShaderCompile = true;

				assert.strictEqual( target.clone().asyncShaderCompile, true );

			} );

			QUnit.test( 'waits for what is not rendered as part of a scene', ( assert ) => {

				const { stub, renderer, camera, mesh } = stage();

				renderer.render( mesh, camera );

				assert.strictEqual( stub.draws(), 1 );

			} );

			QUnit.test( 'leaves out of the shadow pass too', ( assert ) => {

				const s = stage();
				withShadow( s );

				s.renderer.render( s.scene, s.camera );

				assert.strictEqual( s.stub.programs.length, 2, 'depth and colour' );
				assert.strictEqual( s.stub.draws(), 0 );
				assert.strictEqual( s.stub.blocking(), 0 );
				assert.strictEqual( s.renderer.info.render.deferred, 2, 'both passes counted' );

				s.stub.finishPrograms();
				s.renderer.render( s.scene, s.camera );

				assert.strictEqual( s.stub.draws(), 2 );
				assert.strictEqual( s.renderer.info.render.deferred, 0 );

			} );

			QUnit.test( 'counts the shadow pass when info is reset by hand', ( assert ) => {

				const s = stage();
				withShadow( s );
				s.renderer.info.autoReset = false;

				s.renderer.render( s.scene, s.camera );

				assert.strictEqual( s.renderer.info.render.deferred, 2 );

				s.renderer.info.reset();

				assert.strictEqual( s.renderer.info.render.deferred, 0 );

			} );

			QUnit.test( 'waits in a shadow map that is updated by hand', ( assert ) => {

				const s = stage();
				withShadow( s );

				s.renderer.shadowMap.autoUpdate = false;
				s.renderer.shadowMap.needsUpdate = true;

				s.renderer.render( s.scene, s.camera );

				assert.strictEqual( s.stub.draws(), 1, 'the caster is in the map' );
				assert.strictEqual( s.renderer.info.render.deferred, 1, 'the colour pass is left out' );

			} );

			QUnit.test( 'a render within a render keeps to its own target', ( assert ) => {

				const { stub, renderer, scene, camera, mesh } = stage();

				// as a mirror does: another scene drawn to a target while this one is drawn
				const inner = new Scene();
				inner.add( new Mesh( mesh.geometry, new MeshLambertMaterial() ) );

				const target = new WebGLRenderTarget( 4, 4 );

				mesh.onBeforeRender = () => {

					renderer.setRenderTarget( target );
					renderer.render( inner, camera );
					renderer.setRenderTarget( null );

				};

				scene.add( new Mesh( mesh.geometry, new MeshNormalMaterial() ) );

				renderer.render( scene, camera );

				assert.strictEqual( stub.programs.length, 3 );
				assert.strictEqual( stub.draws(), 1, 'the inner scene is drawn, the outer left out' );

			} );

		} );

	} );

} );

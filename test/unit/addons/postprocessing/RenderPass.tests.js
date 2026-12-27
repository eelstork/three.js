/* global QUnit */

import { BoxGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';

import { RenderPass } from '../../../../examples/jsm/postprocessing/RenderPass.js';

import { createWebGLStub } from '../../../../examples/jsm/utils/WebGLStub.js';

export default QUnit.module( 'Addons', () => {

	QUnit.module( 'Postprocessing', () => {

		QUnit.module( 'RenderPass', () => {

			QUnit.test( 'leaves out what is still compiling, as a render to the canvas does', ( assert ) => {

				const stub = createWebGLStub();
				const renderer = new WebGLRenderer( { canvas: stub.canvas, context: stub.gl } );

				const scene = new Scene();
				scene.add( new Mesh( new BoxGeometry(), new MeshBasicMaterial() ) );

				const camera = new PerspectiveCamera();
				camera.position.z = 5;

				const pass = new RenderPass( scene, camera );

				// the buffers of a composer
				const readBuffer = new WebGLRenderTarget( 4, 4 );
				const writeBuffer = readBuffer.clone();

				pass.render( renderer, writeBuffer, readBuffer );

				assert.strictEqual( stub.programs.length, 1, 'the program is made' );
				assert.strictEqual( stub.draws(), 0, 'nothing drawn' );
				assert.strictEqual( stub.blocking(), 0, 'nothing waited for' );
				assert.strictEqual( readBuffer.asyncShaderCompile, false, 'the buffer is left as it was' );

				stub.finishPrograms();
				pass.render( renderer, writeBuffer, readBuffer );

				assert.strictEqual( stub.draws(), 1, 'drawn once compiled' );

			} );

			QUnit.test( 'leaves out on the canvas too', ( assert ) => {

				const stub = createWebGLStub();
				const renderer = new WebGLRenderer( { canvas: stub.canvas, context: stub.gl } );

				const scene = new Scene();
				scene.add( new Mesh( new BoxGeometry(), new MeshBasicMaterial() ) );

				const pass = new RenderPass( scene, new PerspectiveCamera() );
				pass.renderToScreen = true;

				pass.render( renderer, null, null );

				assert.strictEqual( stub.draws(), 0 );

			} );

			QUnit.test( 'waits where the renderer is told to', ( assert ) => {

				const stub = createWebGLStub();
				const renderer = new WebGLRenderer( { canvas: stub.canvas, context: stub.gl } );
				renderer.asyncShaderCompile = false;

				const scene = new Scene();
				scene.add( new Mesh( new BoxGeometry(), new MeshBasicMaterial() ) );

				const pass = new RenderPass( scene, new PerspectiveCamera() );

				const readBuffer = new WebGLRenderTarget( 4, 4 );

				pass.render( renderer, readBuffer.clone(), readBuffer );

				assert.strictEqual( stub.draws(), 1 );

			} );

		} );

	} );

} );

/* global QUnit */

import { createWebGLStub, stubPage } from '../../../../examples/jsm/utils/WebGLStub.js';

// A page as a unit test has it: canvases that can draw nothing, no sound, no fonts.
function bare() {

	class HTMLCanvasElement {

		getContext() {

			return null;

		}

	}

	return { HTMLCanvasElement, document: {} };

}

export default QUnit.module( 'Addons', () => {

	QUnit.module( 'Utils', () => {

		QUnit.module( 'WebGLStub', () => {

			QUnit.test( 'stubPage: a page that can draw nothing is one an application can start on', async ( assert ) => {

				const scope = bare();
				const stub = createWebGLStub();

				const restore = stubPage( stub, scope );

				const canvas = new scope.HTMLCanvasElement();

				assert.strictEqual( canvas.getContext( 'webgl2' ), stub.gl, 'WebGL 2: the stub' );
				assert.strictEqual( canvas.getContext( 'webgl' ), null, 'nothing older' );

				// 2D: whatever is painted is not; what is measured or read back has a size

				const paint = canvas.getContext( '2d' );
				paint.fillStyle = 'red';
				paint.fillRect( 0, 0, 1, 1 );
				paint.createLinearGradient( 0, 0, 1, 1 ).addColorStop( 0, 'red' );

				assert.strictEqual( paint.measureText( 'word' ).width, 10 );
				assert.strictEqual( paint.getImageData( 0, 0, 2, 3 ).data.length, 24 );
				assert.strictEqual( paint.createImageData( 4, 1 ).data.length, 16 );

				// sound: there, silent

				const audio = new scope.AudioContext();
				audio.createGain().gain.setValueAtTime( 0, audio.currentTime );

				assert.strictEqual( audio.currentTime, 0 );
				assert.strictEqual( audio.createBuffer( 1, 8, audio.sampleRate ).getChannelData( 0 ).length, 8 );
				assert.strictEqual( await audio.resume(), undefined );

				// fonts: none to wait for

				assert.strictEqual( scope.document.fonts.check( '12px serif' ), true );
				assert.deepEqual( await scope.document.fonts.load( '12px serif' ), [] );

				restore();

				assert.strictEqual( canvas.getContext( 'webgl2' ), null, 'put back' );
				assert.strictEqual( scope.AudioContext, undefined );
				assert.strictEqual( scope.document.fonts, undefined );

			} );

			QUnit.test( 'stubPage: what the page has of its own is left to it', ( assert ) => {

				const scope = bare();
				const AudioContext = scope.AudioContext = class {};
				const fonts = scope.document.fonts = {};

				const restore = stubPage( createWebGLStub(), scope );

				assert.strictEqual( scope.AudioContext, AudioContext );
				assert.strictEqual( scope.document.fonts, fonts );

				restore();

				assert.strictEqual( scope.AudioContext, AudioContext );
				assert.strictEqual( scope.document.fonts, fonts );

			} );

		} );

	} );

} );

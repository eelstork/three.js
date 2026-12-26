// Shader programs on a real driver: runs programs.html in a browser and reports what it checks.
//
//     node test/e2e/programs.js
//
// The browser is puppeteer's, or the one PUPPETEER_EXECUTABLE_PATH names.

import puppeteer from 'puppeteer';
import express from 'express';
import path from 'path';

const port = 1235;

const app = express();
app.use( express.static( path.resolve() ) );
const server = app.listen( port, main );

async function main() {

	let failed = 1;

	const browser = await puppeteer.launch( { headless: 'new', args: [ '--no-sandbox', '--enable-gpu', '--enable-unsafe-swiftshader' ] } );

	try {

		const page = await browser.newPage();

		page.on( 'pageerror', ( error ) => console.error( 'page error:', error.message ) );

		await page.goto( `http://localhost:${ port }/test/e2e/programs.html` );
		await page.waitForFunction( 'window.results !== undefined', { timeout: 60000 } );

		const results = await page.evaluate( 'window.results' );

		for ( const { name, ok, detail } of results ) {

			console.log( `${ ok ? 'ok' : 'not ok' } - ${ name }${ detail ? ' (' + detail + ')' : '' }` );

		}

		failed = results.filter( ( result ) => ! result.ok ).length;

		console.log( `# pass ${ results.length - failed }\n# fail ${ failed }` );

	} finally {

		await browser.close();
		server.close();

	}

	process.exit( failed === 0 ? 0 : 1 );

}

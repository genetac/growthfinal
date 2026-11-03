import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {buildPhpKit,run,dispose} from '../../helpers/php-kit.mjs';

test('PHP: long chains, tenant boundaries, cycles and failed writes are safe',()=>{
 const kit=buildPhpKit();try{const path=join(kit,'php-merged-privacy.php');copyFileSync(fileURLToPath(new URL('../../client-runtime/php-merged-privacy.php',import.meta.url)),path);const r=run('php',['-f',path,'boundaries'],{cwd:kit});assert.equal(r.status,0,r.stderr||r.stdout);assert.equal(JSON.parse(r.stdout).status,'PASS');}finally{dispose(kit);}
});

import {writeFileSync} from 'node:fs';
import {listBlueprints,getBlueprint} from '../src/blueprints.mjs';
for(const {id} of listBlueprints())writeFileSync(new URL(`../capabilities/${id}/domain.blueprint.json`,import.meta.url),JSON.stringify(getBlueprint(id),null,2)+'\n');
process.stdout.write(`Exported ${listBlueprints().length} review-only domain blueprints.\n`);

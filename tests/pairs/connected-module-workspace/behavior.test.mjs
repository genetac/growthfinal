import {test} from 'node:test';
import assert from 'node:assert/strict';
import {moduleWorkspaceModel} from '../../../lib/module-workspace.ts';
import {solutions} from '../../../lib/solution-catalog.ts';
import {projection} from './fixtures.mjs';



test('all catalog modules have navigable relationships and build selection closes over required dependencies',()=>{
  // Revision 2026-12-09: the furniture-workshop solution (workshop pack) makes 62 catalog areas.
  assert.equal(solutions.length,62);
  for(const solution of solutions){
    const model=moduleWorkspaceModel([solution.id]);
    assert.deepEqual(model.explicit,[solution.id]);
    for(const id of model.selected)for(const required of solutions.find(row=>row.id===id).requires){
      assert.ok(model.selected.includes(required),id+' -> '+required);
      assert.ok(model.links.some(link=>link.from===id&&link.to===required&&link.kind==='required'));
    }
    assert.deepEqual(moduleWorkspaceModel(JSON.parse(JSON.stringify(model.explicit))).selected,model.selected);
  }
});

test('dossier website score derives from checked facts while other dimensions remain unmeasured',()=>{
  const data=projection([{field:'website.check.title',value:{status:'pass'}},{field:'website.check.description',value:{status:'fail'}}]);
  assert.equal(data.scores.find(row=>row.key==='website').value,50);
  for(const key of ['visibility','local','authority'])assert.equal(data.scores.find(row=>row.key===key).value,null);
});

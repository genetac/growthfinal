import {moduleContract} from '@/lib/module-contract';
import {presentationFor} from '@/lib/module-presentation';
import {selectedModuleCoverage,type WelcomeOffer} from '@/lib/welcome-catalog';
export function ModuleAtAGlance({id,chosen}:{id:string;chosen:WelcomeOffer[]}){
 const contract=moduleContract(id),model=presentationFor(id),selection=selectedModuleCoverage(id,chosen);
 return <section className="me-at-a-glance" aria-label="Module at a glance"><div><div><small>YOUR SCOPE</small><strong>{selection.full?'Included in your selection':selection.foundation?'Built-in foundation selected':contract.coverage.label}</strong></div><div><small>AVAILABLE EXAMPLE</small><strong>{model.label}</strong></div></div><p>Proposed workflow · confirm for your business</p><ol>{contract.flow.map((step,i)=><li key={step}><span>{String(i+1).padStart(2,'0')}</span>{step}</li>)}</ol>{selection.foundation&&!selection.full&&<small>Finish or extend this foundation through a separately reviewed scope.</small>}</section>;
}

<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\AiBudgets;
use Alma\Growth\{BudgetLedger,V};

/** Spending budgets (PHP twin of ../store.ts and ../api.ts): the owner's view over the shared budget ledger. */
final class Store extends BudgetLedger {}
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>['status'=>fn($c,$p)=>['budgets'=>$c['store']->status($c['now'])],'history'=>fn($c,$p)=>$c['store']->history((string)($p['scope']??''))],
 'commands'=>['set-budget'=>fn($c,$b)=>$c['store']->setBudget(V::field($b,'scope'),$b['budget']??null,$b['revision']??null),
  'override'=>fn($c,$b)=>$c['store']->override(V::field($b,'scope'),$b['extraMinor']??null,V::field($b,'reason'),$c['actor'],$c['now'])]];

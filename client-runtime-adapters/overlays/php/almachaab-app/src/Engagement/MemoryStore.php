<?php
declare(strict_types=1);

namespace Alma\Engagement;

/** In-memory store: the reference for what a real store must do. Backs the golden-vector runner and the tests. */
final class MemoryStore
{
    public array $accounts = [];
    public array $entries = [];
    public array $lots = [];
    public array $holds = [];
    public array $policy;
    private int $seq = 0;
    /** @var callable */
    private $clock;

    public function __construct(array $policy, ?callable $clock = null)
    {
        $this->policy = $policy;
        $this->clock = $clock ?? fn() => Units::now();
    }

    public function newId(string $kind): string
    {
        return $kind . '_' . str_pad(base_convert((string) ++$this->seq, 10, 36), 5, '0', STR_PAD_LEFT);
    }

    public function open(string $programId, ?string $id = null): array
    {
        $a = Ledger::openAccount($id ?? $this->newId('acct'), $programId);
        $this->accounts[$a['id']] = $a;
        return $a;
    }

    public function view(string $accountId): array
    {
        $account = $this->accounts[$accountId] ?? throw new \RuntimeException("no account $accountId");
        return [
            'account' => $account,
            'lots' => array_values(array_filter($this->lots, fn($l) => $l['accountId'] === $accountId && $l['state'] === 'open')),
            'holds' => array_values(array_filter($this->holds, fn($h) => $h['accountId'] === $accountId && $h['state'] === 'held')),
        ];
    }

    public function run(string $accountId, array $command, ?string $now = null): array
    {
        $need = Commands::lookupsFor($command);
        $view = $this->view($accountId);
        $mine = array_values(array_filter($this->entries, fn($e) => $e['accountId'] === $accountId));
        $find = fn($pred, $list) => array_values(array_filter($list, $pred))[0] ?? null;
        $target = isset($need['targetEntryId']) ? $find(fn($e) => $e['id'] === $need['targetEntryId'], $mine) : null;
        $loaded = [
            'view' => $view,
            'prior' => isset($need['entryKey']) ? $find(fn($e) => $e['key'] === $need['entryKey'], $mine) : null,
            'priorHold' => isset($need['holdKey']) ? $find(fn($h) => $h['accountId'] === $accountId && $h['key'] === $need['holdKey'], array_values($this->holds)) : null,
            'target' => $target,
            'targetLots' => $target ? array_values(array_filter($this->lots, fn($l) => $l['entryId'] === $target['id'])) : [],
            'alreadyUndone' => $target ? array_sum(array_map(fn($e) => $e['undoes'] === $target['id'] ? abs($e['delta']) : 0, $mine)) : 0,
        ];
        $ctx = ['now' => $now ?? ($this->clock)(), 'policy' => $this->policy, 'newId' => fn($k) => $this->newId($k)];
        $decision = Commands::decide($loaded, $command, $ctx);
        if ($decision['outcome'] === 'applied') $this->persist($decision, $view['account']['revision']);
        return $decision;
    }

    /** Compare-and-set on revision, then append. */
    public function persist(array $d, int $expectedRevision): void
    {
        if ($this->accounts[$d['account']['id']]['revision'] !== $expectedRevision) throw new \RuntimeException('stale_revision');
        foreach ($d['entries'] as $e) foreach ($this->entries as $x) if ($x['accountId'] === $e['accountId'] && $x['key'] === $e['key']) throw new \RuntimeException("duplicate key {$e['key']}");
        foreach ($d['entries'] as $e) $this->entries[] = $e;
        foreach ($d['lots'] as $l) $this->lots[$l['id']] = $l;
        foreach ($d['holds'] as $h) $this->holds[$h['id']] = $h;
        $this->accounts[$d['account']['id']] = $d['account'];
    }

    public function history(string $accountId): array
    {
        return [
            'account' => $this->accounts[$accountId],
            'entries' => array_values(array_filter($this->entries, fn($e) => $e['accountId'] === $accountId)),
            'lots' => array_values(array_filter($this->lots, fn($l) => $l['accountId'] === $accountId)),
            'holds' => array_values(array_filter($this->holds, fn($h) => $h['accountId'] === $accountId)),
        ];
    }
}

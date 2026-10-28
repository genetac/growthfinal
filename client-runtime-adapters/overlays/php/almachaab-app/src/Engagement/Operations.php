<?php
declare(strict_types=1);

namespace Alma\Engagement;

use Alma\{Config, Db, HttpError, Settings};

/**
 * Operations for a client installation (plan Phase 11): a consistent database backup, a check that a backup file can be
 * restored, the ledger integrity check, and a member's data for an access request. See docs/current/CLIENT-OPERATIONS.md
 * in Growth OS and README-GROWTH-OS.md in the kit. Same behaviour as the Node kit's lib/engagement-operations.ts.
 */
final class Operations
{
    /** Writes a consistent copy of the database (SQLite VACUUM INTO) and records it for the owner's health view. */
    public static function backup(?string $dir = null): array
    {
        $db = (string) Config::get('db_path');
        $dir = $dir ?: dirname($db) . '/backups';
        if (!is_dir($dir) && !mkdir($dir, 0700, true)) throw new \RuntimeException("cannot create $dir");
        $file = rtrim($dir, '/') . '/custom-' . gmdate('Ymd-His') . '.db';
        if (is_file($file)) throw new \RuntimeException("$file already exists");
        Db::pdo()->exec('VACUUM INTO ' . Db::pdo()->quote($file));
        @chmod($file, 0600);
        $check = self::restoreCheck($file);
        $record = ['at' => Units::now(), 'file' => basename($file), 'bytes' => filesize($file), 'sha256' => hash_file('sha256', $file), 'restorable' => $check['ok']];
        Settings::set('engagement:last-backup', $record);
        Settings::reset();
        return $record + ['path' => $file, 'check' => $check];
    }

    /**
     * Opens a backup file on its own (never the live database) and checks it can be restored: SQLite's integrity check,
     * the kit and engagement tables are there, and every account balance equals the sum of its ledger entries.
     */
    public static function restoreCheck(string $file): array
    {
        if (!is_file($file)) throw new \RuntimeException("no such file: $file");
        $pdo = new \PDO('sqlite:' . $file, null, null, [\PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION, \PDO::ATTR_DEFAULT_FETCH_MODE => \PDO::FETCH_ASSOC]);
        $integrity = array_map(fn($r) => (string) array_values($r)[0], $pdo->query('PRAGMA integrity_check')->fetchAll());
        $tables = array_map(fn($r) => (string) $r['name'], $pdo->query("SELECT name FROM sqlite_master WHERE type = 'table'")->fetchAll());
        $missing = array_values(array_diff(['Order', 'User', 'Setting', 'eng_accounts', 'eng_entries', 'eng_contacts', 'eng_consents'], $tables));
        $mismatch = [];
        $accounts = 0;
        if (!$missing) {
            $accounts = (int) $pdo->query('SELECT COUNT(*) FROM eng_accounts')->fetchColumn();
            $mismatch = array_map(fn($r) => (string) $r['id'], $pdo->query('SELECT a.id FROM eng_accounts a LEFT JOIN (SELECT account_id, SUM(delta) AS s FROM eng_entries GROUP BY account_id) e ON e.account_id = a.id WHERE a.balance != COALESCE(e.s, 0) ORDER BY a.id LIMIT 50')->fetchAll());
        }
        $pdo = null;
        return ['ok' => $integrity === ['ok'] && !$missing && !$mismatch, 'file' => basename($file), 'sqlite' => array_slice($integrity, 0, 20), 'missingTables' => $missing, 'accounts' => $accounts, 'balanceMismatches' => $mismatch];
    }

    public static function integrity(): array
    {
        return (new PrivacyStore(Runtime::engine()))->integrity();
    }

    /** Owner only: everything the programs hold about one person, plus their orders in this kit. The request is logged. */
    public static function exportMember(array $who, string $by, string $role): array
    {
        if ($role !== 'owner') throw new HttpError(403, 'Duomenų išrašą gali parengti tik savininkas.');
        $contacts = Runtime::contacts();
        $id = is_string($who['contactId'] ?? null) && $who['contactId'] !== '' ? $who['contactId'] : null;
        if ($id === null && is_string($who['email'] ?? null)) {
            $email = Contacts::normalizeEmail($who['email']);
            $id = $email ? Db::value('SELECT id FROM eng_contacts WHERE tenant_id = ? AND email_norm = ? ORDER BY merged_into IS NOT NULL, created_at LIMIT 1', [Runtime::engine()->tenant, $email]) : null;
        }
        if (!$id) throw new HttpError(404, 'Klientas nerastas.');
        $store = new PrivacyStore(Runtime::engine());
        $survivor = $store->survivor((string) $id);
        $c = $survivor ? $contacts->get($survivor) : null;
        if (!$c) throw new HttpError(404, 'Klientas nerastas.');
        $blocked = $c['emailNorm'] ? Runtime::campaigns()->suppressedAt($c['emailNorm']) !== null : null;
        $data = $store->exportContact($survivor, $blocked);
        $orders = [];
        $userIds = array_values(array_filter([$c['userId'] ?? null]));
        $orderIds = array_map(fn($l) => $l['id'], array_filter($data['links'], fn($l) => $l['type'] === 'order'));
        $where = []; $args = [];
        if ($userIds) { $where[] = 'userId = ?'; $args[] = $userIds[0]; }
        if ($orderIds) { $where[] = 'id IN (' . implode(',', array_fill(0, count($orderIds), '?')) . ')'; array_push($args, ...$orderIds); }
        if ($where) foreach (Db::all('SELECT number, type, status, total, paymentStatus, createdAt FROM "Order" WHERE ' . implode(' OR ', $where) . ' ORDER BY createdAt', $args) as $o)
            $orders[] = ['number' => (string) $o['number'], 'type' => (string) $o['type'], 'status' => (string) $o['status'], 'total' => (float) $o['total'], 'paymentStatus' => (string) $o['paymentStatus'], 'createdAt' => Db::iso($o['createdAt'])];
        self::log('export', $survivor, $by);
        return ['generatedAt' => Units::now(), 'generatedBy' => $by, 'business' => Config::siteUrl(), 'data' => $data, 'orders' => $orders,
            'notes' => ['Taškai neturi piniginės vertės.', 'Naujienlaiškių blokavimo sąraše saugoma tik adreso maiša (hash), todėl nurodoma tik taip / ne.', 'Užsakymai saugomi pagal apskaitos ir mokesčių taisykles; jų trynimą sprendžia verslas.']];
    }

    /** Who prepared an export or erased someone, and when; kept to show requests were handled. No personal data. */
    public static function log(string $action, string $contactId, string $by): void
    {
        $log = Settings::get('engagement:privacy-log');
        $log = is_array($log) ? $log : [];
        $log[] = ['action' => $action, 'contact' => hash('sha256', 'privacy:' . $contactId), 'by' => $by, 'at' => Units::now()];
        Settings::set('engagement:privacy-log', array_slice($log, -500));
        Settings::reset();
    }

    public static function privacyLog(): array
    {
        $log = Settings::get('engagement:privacy-log');
        return is_array($log) ? array_reverse(array_slice($log, -50)) : [];
    }
}

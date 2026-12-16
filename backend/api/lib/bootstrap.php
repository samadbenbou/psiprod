<?php
/**
 * PSIPROD API - shared helpers (PHP 8.0+, no dependencies).
 */
declare(strict_types=1);

define('PSI_API_DIR', dirname(__DIR__));
define('PSI_PUBLIC_DIR', dirname(__DIR__, 2));
const PSI_LANGS = ['en', 'fr', 'ar'];

function psi_config(): ?array
{
    static $config = false;
    if ($config === false) {
        $file = PSI_API_DIR . '/config.php';
        $config = is_file($file) ? require $file : null;
    }
    return $config ?: null;
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $c = psi_config();
    if (!$c) {
        json_error('not_installed', 503);
    }
    $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $c['db_host'], (int)($c['db_port'] ?? 3306), $c['db_name']);
    try {
        $pdo = new PDO($dsn, $c['db_user'], $c['db_pass'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    } catch (PDOException $e) {
        error_log('PSIPROD DB connection failed: ' . $e->getMessage());
        json_error('database_unavailable', 503);
    }
    return $pdo;
}

function json_out($data, int $status = 200, array $headers = []): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    foreach ($headers as $k => $v) {
        header("$k: $v");
    }
    if (!isset($headers['Cache-Control'])) {
        header('Cache-Control: no-store');
    }
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function json_error(string $error, int $status = 400, array $extra = []): void
{
    json_out(['error' => $error] + $extra, $status);
}

function request_body(): array
{
    static $body = null;
    if ($body !== null) {
        return $body;
    }
    $type = $_SERVER['CONTENT_TYPE'] ?? '';
    if (stripos($type, 'application/json') !== false) {
        $raw = file_get_contents('php://input') ?: '';
        $decoded = json_decode($raw, true);
        $body = is_array($decoded) ? $decoded : [];
    } else {
        $body = $_POST;
    }
    return $body;
}

function client_ip(): string
{
    return substr((string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'), 0, 45);
}

/** Simple DB-backed rate limiter: returns false when the limit is exceeded. */
function rate_limit(string $bucket, int $max, int $windowSeconds): bool
{
    $pdo = db();
    $ip = client_ip();
    $pdo->prepare('DELETE FROM rate_limits WHERE created_at < (NOW() - INTERVAL 1 DAY)')->execute();
    $st = $pdo->prepare('SELECT COUNT(*) FROM rate_limits WHERE bucket = ? AND ip = ? AND created_at > (NOW() - INTERVAL ? SECOND)');
    $st->execute([$bucket, $ip, $windowSeconds]);
    if ((int)$st->fetchColumn() >= $max) {
        return false;
    }
    $pdo->prepare('INSERT INTO rate_limits (bucket, ip) VALUES (?, ?)')->execute([$bucket, $ip]);
    return true;
}

function rate_limit_clear(string $bucket): void
{
    db()->prepare('DELETE FROM rate_limits WHERE bucket = ? AND ip = ?')->execute([$bucket, client_ip()]);
}

function is_https(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')
        || ((int)($_SERVER['SERVER_PORT'] ?? 0) === 443);
}

function start_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    session_name('psi_admin');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => is_https(),
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    ini_set('session.use_strict_mode', '1');
    ini_set('session.gc_maxlifetime', '28800');
    session_start();
}

function current_user(): ?array
{
    start_session();
    $id = $_SESSION['uid'] ?? null;
    if (!$id) {
        return null;
    }
    // Expire idle sessions after 8 hours.
    if (time() - (int)($_SESSION['seen'] ?? 0) > 28800) {
        $_SESSION = [];
        session_destroy();
        return null;
    }
    $_SESSION['seen'] = time();
    $st = db()->prepare('SELECT id, name, email, role, last_login_at FROM users WHERE id = ?');
    $st->execute([$id]);
    $user = $st->fetch();
    return $user ?: null;
}

function require_auth(): array
{
    $user = current_user();
    if (!$user) {
        json_error('unauthorized', 401);
    }
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if ($method !== 'GET' && ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'psiprod') {
        // Custom header cannot be sent cross-site without CORS preflight: basic CSRF guard.
        json_error('csrf_check_failed', 403);
    }
    return $user;
}

function slugify(string $text): string
{
    $text = strtolower(trim($text));
    if (function_exists('iconv')) {
        $t = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $text);
        if ($t !== false) {
            $text = strtolower($t);
        }
    }
    $text = preg_replace('/[^a-z0-9]+/', '-', $text) ?? '';
    $text = trim($text, '-');
    return $text !== '' ? substr($text, 0, 150) : 'item-' . bin2hex(random_bytes(3));
}

function unique_slug(string $table, string $slug, ?int $ignoreId = null): string
{
    $base = $slug;
    $i = 2;
    while (true) {
        $sql = "SELECT COUNT(*) FROM `$table` WHERE slug = ?" . ($ignoreId ? ' AND id <> ?' : '');
        $st = db()->prepare($sql);
        $st->execute($ignoreId ? [$slug, $ignoreId] : [$slug]);
        if ((int)$st->fetchColumn() === 0) {
            return $slug;
        }
        $slug = $base . '-' . $i++;
    }
}

function settings_all(): array
{
    $rows = db()->query('SELECT `key`, `value` FROM settings')->fetchAll();
    $out = [];
    foreach ($rows as $r) {
        $decoded = json_decode((string)$r['value'], true);
        $out[$r['key']] = (json_last_error() === JSON_ERROR_NONE) ? $decoded : $r['value'];
    }
    return $out;
}

function setting_set(string $key, $value): void
{
    $st = db()->prepare('INSERT INTO settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)');
    $st->execute([$key, json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
}

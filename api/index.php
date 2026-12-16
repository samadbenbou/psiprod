<?php
/**
 * PSIPROD REST API front controller.
 *
 * Public:  GET  /api/site           all website content (3 languages)
 *          POST /api/contact        contact form
 * Auth:    POST /api/auth/login | /api/auth/logout, GET /api/auth/me
 * Admin:   /api/admin/...           (session cookie + X-Requested-With: psiprod)
 */
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/resources.php';
require __DIR__ . '/lib/media.php';

set_exception_handler(function (Throwable $e) {
    error_log('PSIPROD API error: ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    json_error('server_error', 500);
});

if (!psi_config()) {
    json_error('not_installed', 503);
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$base = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/api/index.php')), '/');
$route = $uriPath;
if ($base !== '' && str_starts_with($route, $base)) {
    $route = substr($route, strlen($base));
}
$route = trim(preg_replace('#^/?index\.php#', '', $route) ?? '', '/');
if ($route === '' && isset($_GET['route'])) {
    $route = trim((string)$_GET['route'], '/');
}
$seg = $route === '' ? [] : explode('/', $route);

// ---------------------------------------------------------------- public
if ($route === 'site' && $method === 'GET') {
    $payload = public_site_payload();
    $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $etag = '"' . md5($json) . '"';
    header('ETag: ' . $etag);
    header('Cache-Control: no-cache');
    if (trim($_SERVER['HTTP_IF_NONE_MATCH'] ?? '') === $etag) {
        http_response_code(304);
        exit;
    }
    header('Content-Type: application/json; charset=utf-8');
    echo $json;
    exit;
}

if ($route === 'contact' && $method === 'POST') {
    $in = request_body();
    if (!empty($in['website'])) { // honeypot
        json_out(['ok' => true]);
    }
    $name = trim((string)($in['name'] ?? ''));
    $email = trim((string)($in['email'] ?? ''));
    $message = trim((string)($in['message'] ?? ''));
    $errors = [];
    if (mb_strlen($name) < 2 || mb_strlen($name) > 190) $errors['name'] = 'invalid';
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) $errors['email'] = 'invalid';
    if (mb_strlen($message) < 10 || mb_strlen($message) > 5000) $errors['message'] = 'invalid';
    if ($errors) {
        json_error('validation', 422, ['fields' => $errors]);
    }
    if (!rate_limit('contact', 5, 3600)) {
        json_error('too_many_requests', 429);
    }
    $clean = fn($k, $len) => mb_substr(trim((string)($in[$k] ?? '')), 0, $len);
    $lang = in_array($in['lang'] ?? '', PSI_LANGS, true) ? $in['lang'] : 'en';
    $row = [
        $name, $email, $clean('phone', 60), $clean('company', 190), $clean('service', 190), $clean('budget', 60), $message, $lang, client_ip(),
    ];
    db()->prepare('INSERT INTO messages (name, email, phone, company, service, budget, message, lang, ip) VALUES (?,?,?,?,?,?,?,?,?)')->execute($row);

    // E-mail notification (uses the hosting mail() function; failures are ignored).
    $settings = settings_all();
    $to = $settings['notify_email'] ?? ($settings['contact_email'] ?? '');
    if (is_string($to) && filter_var($to, FILTER_VALIDATE_EMAIL) && function_exists('mail')) {
        $host = preg_replace('/^www\./', '', (string)($_SERVER['HTTP_HOST'] ?? 'psiprod.com'));
        $host = preg_replace('/[^a-z0-9.\-]/i', '', $host ?? '') ?: 'psiprod.com';
        $subject = '=?UTF-8?B?' . base64_encode('New website enquiry - ' . $name) . '?=';
        $body = "Name: $name\nEmail: $email\nPhone: {$row[2]}\nCompany: {$row[3]}\nService: {$row[4]}\nBudget: {$row[5]}\nLanguage: $lang\n\n$message\n";
        $headers = "From: PSIPROD Website <no-reply@$host>\r\nReply-To: " . str_replace(["\r", "\n"], '', $email) . "\r\nContent-Type: text/plain; charset=UTF-8";
        @mail($to, $subject, $body, $headers);
    }
    json_out(['ok' => true], 201);
}

// ---------------------------------------------------------------- auth
if (($seg[0] ?? '') === 'auth') {
    $action = $seg[1] ?? '';
    if ($action === 'login' && $method === 'POST') {
        $in = request_body();
        $email = strtolower(trim((string)($in['email'] ?? '')));
        $password = (string)($in['password'] ?? '');
        if (!rate_limit('login', 8, 900)) {
            json_error('too_many_attempts', 429);
        }
        $st = db()->prepare('SELECT * FROM users WHERE email = ?');
        $st->execute([$email]);
        $user = $st->fetch();
        if (!$user || !password_verify($password, $user['password_hash'])) {
            usleep(300000);
            json_error('invalid_credentials', 401);
        }
        if (password_needs_rehash($user['password_hash'], PASSWORD_DEFAULT)) {
            db()->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([password_hash($password, PASSWORD_DEFAULT), $user['id']]);
        }
        rate_limit_clear('login');
        start_session();
        session_regenerate_id(true);
        $_SESSION['uid'] = (int)$user['id'];
        $_SESSION['seen'] = time();
        db()->prepare('UPDATE users SET last_login_at = NOW() WHERE id = ?')->execute([$user['id']]);
        json_out(['user' => ['id' => (int)$user['id'], 'name' => $user['name'], 'email' => $user['email'], 'role' => $user['role']]]);
    }
    if ($action === 'logout' && $method === 'POST') {
        start_session();
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $p = session_get_cookie_params();
            setcookie(session_name(), '', ['expires' => time() - 42000, 'path' => $p['path'], 'secure' => $p['secure'], 'httponly' => true, 'samesite' => 'Strict']);
        }
        session_destroy();
        json_out(['ok' => true]);
    }
    if ($action === 'me' && $method === 'GET') {
        $user = current_user();
        $user ? json_out(['user' => $user]) : json_error('unauthorized', 401);
    }
    json_error('not_found', 404);
}

// ---------------------------------------------------------------- admin
if (($seg[0] ?? '') === 'admin') {
    $me = require_auth();
    $res = $seg[1] ?? '';
    $id = isset($seg[2]) && ctype_digit($seg[2]) ? (int)$seg[2] : null;
    $in = request_body();

    switch ($res) {
        case 'stats':
            $count = fn(string $sql) => (int)db()->query($sql)->fetchColumn();
            json_out([
                'projects' => $count('SELECT COUNT(*) FROM projects'),
                'services' => $count('SELECT COUNT(*) FROM services'),
                'clients' => $count('SELECT COUNT(*) FROM clients'),
                'messages' => $count('SELECT COUNT(*) FROM messages'),
                'unread' => $count('SELECT COUNT(*) FROM messages WHERE is_read = 0'),
                'media' => $count('SELECT COUNT(*) FROM media'),
                'recent' => array_map(fn($r) => normalize_row('messages', $r), db()->query('SELECT * FROM messages ORDER BY created_at DESC, id DESC LIMIT 5')->fetchAll()),
            ]);

        case 'texts':
            if ($method === 'GET') {
                json_out(['items' => db()->query('SELECT * FROM texts ORDER BY sort ASC, `key` ASC')->fetchAll()]);
            }
            if ($method === 'PUT') {
                $st = db()->prepare('UPDATE texts SET en = ?, fr = ?, ar = ? WHERE `key` = ?');
                $n = 0;
                foreach (($in['items'] ?? []) as $item) {
                    if (!is_array($item) || !isset($item['key'])) continue;
                    $st->execute([(string)($item['en'] ?? ''), (string)($item['fr'] ?? ''), (string)($item['ar'] ?? ''), (string)$item['key']]);
                    $n++;
                }
                json_out(['ok' => true, 'updated' => $n]);
            }
            break;

        case 'settings':
            if ($method === 'GET') {
                json_out(['settings' => settings_all()]);
            }
            if ($method === 'PUT') {
                foreach (($in['settings'] ?? []) as $k => $v) {
                    if (is_string($k) && preg_match('/^[a-z0-9_.]{1,100}$/', $k)) {
                        setting_set($k, $v);
                    }
                }
                json_out(['settings' => settings_all()]);
            }
            break;

        case 'media':
            if ($method === 'GET') json_out(['items' => media_list()]);
            if ($method === 'POST') json_out(['item' => media_upload()], 201);
            if ($method === 'DELETE' && $id) {
                media_delete($id);
                json_out(['ok' => true]);
            }
            break;

        case 'account':
            if ($method === 'PUT') {
                $st = db()->prepare('SELECT * FROM users WHERE id = ?');
                $st->execute([$me['id']]);
                $user = $st->fetch();
                if (!password_verify((string)($in['current_password'] ?? ''), $user['password_hash'])) {
                    json_error('invalid_current_password', 403);
                }
                $name = trim((string)($in['name'] ?? $user['name']));
                $email = strtolower(trim((string)($in['email'] ?? $user['email'])));
                if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) json_error('validation', 422);
                $dupe = db()->prepare('SELECT COUNT(*) FROM users WHERE email = ? AND id <> ?');
                $dupe->execute([$email, $me['id']]);
                if ((int)$dupe->fetchColumn() > 0) json_error('email_taken', 409);
                db()->prepare('UPDATE users SET name = ?, email = ? WHERE id = ?')->execute([$name, $email, $me['id']]);
                $new = (string)($in['new_password'] ?? '');
                if ($new !== '') {
                    if (strlen($new) < 8) json_error('password_too_short', 422);
                    db()->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([password_hash($new, PASSWORD_DEFAULT), $me['id']]);
                    session_regenerate_id(true);
                }
                json_out(['user' => current_user()]);
            }
            break;

        case 'users':
            if ($method === 'GET') {
                $rows = db()->query('SELECT id, name, email, role, last_login_at, created_at FROM users ORDER BY id')->fetchAll();
                json_out(['items' => array_map(fn($r) => ['id' => (int)$r['id']] + $r, $rows)]);
            }
            if ($method === 'POST') {
                $name = trim((string)($in['name'] ?? ''));
                $email = strtolower(trim((string)($in['email'] ?? '')));
                $pw = (string)($in['password'] ?? '');
                if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) json_error('validation', 422);
                if (strlen($pw) < 8) json_error('password_too_short', 422);
                $dupe = db()->prepare('SELECT COUNT(*) FROM users WHERE email = ?');
                $dupe->execute([$email]);
                if ((int)$dupe->fetchColumn() > 0) json_error('email_taken', 409);
                db()->prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')->execute([$name, $email, password_hash($pw, PASSWORD_DEFAULT)]);
                json_out(['ok' => true], 201);
            }
            if ($method === 'DELETE' && $id) {
                if ($id === (int)$me['id']) json_error('cannot_delete_self', 400);
                db()->prepare('DELETE FROM users WHERE id = ?')->execute([$id]);
                json_out(['ok' => true]);
            }
            break;

        default:
            if (!isset(resources()[$res])) {
                json_error('not_found', 404);
            }
            $def = resources()[$res];
            if (($seg[2] ?? '') === 'reorder' && $method === 'POST') {
                reorder_rows($res, (array)($in['ids'] ?? []));
                json_out(['items' => list_rows($res)]);
            }
            if ($method === 'GET' && $id === null) json_out(['items' => list_rows($res)]);
            if ($method === 'GET' && $id !== null) {
                $row = get_row($res, $id);
                $row ? json_out(['item' => $row]) : json_error('not_found', 404);
            }
            if ($method === 'POST' && $id === null) {
                if (!empty($def['no_create'])) json_error('method_not_allowed', 405);
                json_out(['item' => create_row($res, $in)], 201);
            }
            if (($method === 'PUT' || $method === 'PATCH') && $id !== null) json_out(['item' => update_row($res, $id, $in)]);
            if ($method === 'DELETE' && $id !== null) {
                delete_row($res, $id);
                json_out(['ok' => true]);
            }
    }
    json_error('method_not_allowed', 405);
}

json_error('not_found', 404);

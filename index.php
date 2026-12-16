<?php
/**
 * PSIPROD - serves the React app shell (app.html) with per-page SEO tags,
 * language/direction attributes and language redirects.
 */
declare(strict_types=1);

$langs = ['en', 'fr', 'ar'];
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$segments = array_values(array_filter(explode('/', $path), 'strlen'));
$shell = __DIR__ . '/app.html';

if (!is_file($shell)) {
    http_response_code(500);
    exit('Website build is missing (app.html).');
}
if (!is_file(__DIR__ . '/api/config.php') && is_file(__DIR__ . '/install/index.php')) {
    header('Location: /install/', true, 302);
    exit;
}

$html = (string)file_get_contents($shell);
$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https') ? 'https' : 'http';
$host = preg_replace('/[^a-z0-9.\-:]/i', '', (string)($_SERVER['HTTP_HOST'] ?? 'www.psiprod.com'));
$origin = "$scheme://$host";

function psi_db(): ?PDO
{
    static $pdo = false;
    if ($pdo !== false) return $pdo;
    $pdo = null;
    $file = __DIR__ . '/api/config.php';
    if (!is_file($file)) return null;
    $c = require $file;
    try {
        $pdo = new PDO(
            sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $c['db_host'], (int)($c['db_port'] ?? 3306), $c['db_name']),
            $c['db_user'], $c['db_pass'],
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
        );
    } catch (Throwable $e) {
        $pdo = null;
    }
    return $pdo;
}

function psi_setting(string $key, $default = null)
{
    $pdo = psi_db();
    if (!$pdo) return $default;
    try {
        $st = $pdo->prepare('SELECT `value` FROM settings WHERE `key` = ?');
        $st->execute([$key]);
        $v = $st->fetchColumn();
        if ($v === false) return $default;
        $d = json_decode((string)$v, true);
        return json_last_error() === JSON_ERROR_NONE ? $d : $v;
    } catch (Throwable $e) {
        return $default;
    }
}

function psi_text(string $key, string $lang): string
{
    $pdo = psi_db();
    if (!$pdo) return '';
    try {
        $st = $pdo->prepare("SELECT en, fr, ar FROM texts WHERE `key` = ?");
        $st->execute([$key]);
        $r = $st->fetch();
        return $r ? (string)($r[$lang] ?: $r['en']) : '';
    } catch (Throwable $e) {
        return '';
    }
}

function preferred_lang(array $langs): string
{
    $cookie = $_COOKIE['psi_lang'] ?? '';
    if (in_array($cookie, $langs, true)) return $cookie;
    $accept = strtolower((string)($_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? ''));
    $best = null;
    $bestQ = 0.0;
    foreach (explode(',', $accept) as $part) {
        $bits = explode(';', trim($part));
        $code = substr(trim($bits[0]), 0, 2);
        $q = 1.0;
        if (isset($bits[1]) && preg_match('/q=([0-9.]+)/', $bits[1], $m)) $q = (float)$m[1];
        if (in_array($code, $langs, true) && $q > $bestQ) {
            $best = $code;
            $bestQ = $q;
        }
    }
    if ($best) return $best;
    $default = psi_setting('default_lang', 'en');
    return in_array($default, $langs, true) ? $default : 'en';
}

$e = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES | ENT_HTML5, 'UTF-8');

// ---- Admin panel: plain shell, never indexed.
if (($segments[0] ?? '') === 'admin') {
    $head = '<title>PSIPROD Admin</title><meta name="robots" content="noindex, nofollow">';
    header('X-Robots-Tag: noindex, nofollow');
    header('Cache-Control: no-cache');
    echo str_replace('<!--psi-head-->', $head, preg_replace('#<title>.*?</title>#s', '', $html));
    exit;
}

// ---- Language prefix redirect: /works -> /fr/works
$first = $segments[0] ?? '';
if (!in_array($first, $langs, true)) {
    $lang = preferred_lang($langs);
    $rest = implode('/', array_map('rawurlencode', array_map('rawurldecode', $segments)));
    $qs = $_SERVER['QUERY_STRING'] ?? '';
    header('Vary: Accept-Language, Cookie');
    header('Location: /' . $lang . ($rest !== '' ? '/' . $rest : '') . ($qs !== '' ? '?' . $qs : ''), true, 302);
    exit;
}

$lang = $first;
$dir = $lang === 'ar' ? 'rtl' : 'ltr';
$page = $segments[1] ?? '';
$slug = $segments[2] ?? '';
$status = 200;

$siteName = 'PSIPROD';
$title = psi_text('meta.home.title', $lang) ?: 'PSIPROD — Media Production & Creative Agency';
$desc = psi_text('meta.home.description', $lang) ?: 'PSIPROD is a full-service media production and creative agency founded in 2018 in Casablanca.';
$image = $origin . '/media/og-image.jpg';

$pages = ['about', 'services', 'works', 'clients', 'contact', 'productions', 'artists', 'blog'];
// Detail pages: URL section => [table, image column, description column]
$details = [
    'services' => ['services', 'image', 'summary'],
    'works' => ['projects', 'cover', 'summary'],
    'productions' => ['productions', 'cover', 'summary'],
    'blog' => ['posts', 'cover', 'excerpt'],
];
$fetchRow = function (string $sql, array $args) {
    $pdo = psi_db();
    if (!$pdo) return false; // no database: let the app decide
    try {
        $st = $pdo->prepare($sql);
        $st->execute($args);
        return $st->fetch() ?: null;
    } catch (Throwable $e) {
        return false;
    }
};

if ($page !== '' && !in_array($page, $pages, true)) {
    // Editable pages from the admin (privacy policy, terms, join us…)
    $row = $slug === '' ? $fetchRow('SELECT title_en, title_fr, title_ar, body_en, body_fr, body_ar FROM pages WHERE slug = ? AND active = 1', [rawurldecode($page)]) : null;
    if ($row === null) {
        $status = 404;
    } elseif ($row) {
        $title = ($row["title_$lang"] ?: $row['title_en']) . ' — ' . $siteName;
        $desc = (string)($row["body_$lang"] ?: $row['body_en'] ?: $desc);
        $desc = preg_replace('/^#+\s*/m', '', $desc) ?? $desc;
    }
} elseif ($page !== '') {
    $t = psi_text("meta.$page.title", $lang);
    $d = psi_text("meta.$page.description", $lang);
    if ($t) $title = $t . ' — ' . $siteName;
    if ($d) $desc = $d;
}
if ($slug !== '' && isset($details[$page])) {
    [$table, $imgCol, $descCol] = $details[$page];
    $row = $fetchRow("SELECT title_en, title_fr, title_ar, {$descCol}_en AS d_en, {$descCol}_fr AS d_fr, {$descCol}_ar AS d_ar, $imgCol AS img FROM $table WHERE slug = ? AND active = 1", [rawurldecode($slug)]);
    if ($row === null) {
        $status = 404;
    } elseif ($row) {
        $title = ($row["title_$lang"] ?: $row['title_en']) . ' — ' . $siteName;
        $desc = (string)($row["d_$lang"] ?: $row['d_en'] ?: $desc);
        if (!empty($row['img'])) $image = (str_starts_with($row['img'], 'http') ? '' : $origin) . $row['img'];
    }
} elseif ($slug !== '' || count($segments) > 3) {
    $status = 404;
}

$rest = implode('/', array_slice($segments, 1));
$url = fn($l) => $origin . '/' . $l . ($rest !== '' ? '/' . $rest : '');
$locales = ['en' => 'en_US', 'fr' => 'fr_FR', 'ar' => 'ar_MA'];
$desc = mb_substr(trim(preg_replace('/\s+/', ' ', strip_tags($desc)) ?? ''), 0, 300);

$head = '<title>' . $e($title) . '</title>'
    . '<meta name="description" content="' . $e($desc) . '">'
    . '<link rel="canonical" href="' . $e($url($lang)) . '">';
foreach ($langs as $l) {
    $head .= '<link rel="alternate" hreflang="' . $l . '" href="' . $e($url($l)) . '">';
}
$head .= '<link rel="alternate" hreflang="x-default" href="' . $e($url('en')) . '">'
    . '<meta property="og:type" content="website">'
    . '<meta property="og:site_name" content="' . $siteName . '">'
    . '<meta property="og:title" content="' . $e($title) . '">'
    . '<meta property="og:description" content="' . $e($desc) . '">'
    . '<meta property="og:url" content="' . $e($url($lang)) . '">'
    . '<meta property="og:image" content="' . $e($image) . '">'
    . '<meta property="og:locale" content="' . $locales[$lang] . '">'
    . '<meta name="twitter:card" content="summary_large_image">';
if ($status === 404) {
    $head .= '<meta name="robots" content="noindex">';
}

$html = preg_replace('#<title>.*?</title>#s', '', $html);
$html = preg_replace('#<html[^>]*>#', '<html lang="' . $lang . '" dir="' . $dir . '">', $html, 1);
$html = str_replace('<!--psi-head-->', $head, $html);

http_response_code($status);
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache');
setcookie('psi_lang', $lang, ['expires' => time() + 31536000, 'path' => '/', 'samesite' => 'Lax', 'secure' => $scheme === 'https']);
echo $html;

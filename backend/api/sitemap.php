<?php
/** Dynamic XML sitemap: /sitemap.xml (rewritten here by the root .htaccess). */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';

$scheme = is_https() ? 'https' : 'http';
$host = preg_replace('/[^a-z0-9.\-:]/i', '', (string)($_SERVER['HTTP_HOST'] ?? 'www.psiprod.com'));
$origin = "$scheme://$host";
$paths = ['', '/about', '/services', '/works', '/productions', '/artists', '/blog', '/clients', '/contact'];
if (psi_config()) {
    try {
        foreach (db()->query('SELECT slug FROM services WHERE active = 1 ORDER BY sort')->fetchAll() as $r) $paths[] = '/services/' . rawurlencode($r['slug']);
        foreach (db()->query('SELECT slug FROM projects WHERE active = 1 ORDER BY sort')->fetchAll() as $r) $paths[] = '/works/' . rawurlencode($r['slug']);
        foreach (db()->query('SELECT slug FROM productions WHERE active = 1 ORDER BY sort')->fetchAll() as $r) $paths[] = '/productions/' . rawurlencode($r['slug']);
        foreach (db()->query('SELECT slug FROM posts WHERE active = 1 ORDER BY published_at DESC')->fetchAll() as $r) $paths[] = '/blog/' . rawurlencode($r['slug']);
        foreach (db()->query('SELECT slug FROM pages WHERE active = 1 ORDER BY sort')->fetchAll() as $r) $paths[] = '/' . rawurlencode($r['slug']);
    } catch (Throwable $e) {
    }
}
header('Content-Type: application/xml; charset=utf-8');
echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
echo '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">' . "\n";
foreach ($paths as $p) {
    foreach (PSI_LANGS as $l) {
        echo '  <url><loc>' . htmlspecialchars("$origin/$l$p") . '</loc>';
        foreach (PSI_LANGS as $alt) {
            echo '<xhtml:link rel="alternate" hreflang="' . $alt . '" href="' . htmlspecialchars("$origin/$alt$p") . '"/>';
        }
        echo "</url>\n";
    }
}
echo '</urlset>';

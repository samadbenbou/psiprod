<?php
/**
 * PSIPROD one-time installer.
 * Creates the MySQL tables, loads the portfolio content (EN/FR/AR),
 * creates the first admin account and writes api/config.php.
 */
declare(strict_types=1);

session_start();
$root = dirname(__DIR__);
$configFile = $root . '/api/config.php';
$installed = is_file($configFile);
$errors = [];
$done = false;
$deletedInstaller = false;

function h($s): string
{
    return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
}

function requirements(string $root): array
{
    return [
        ['PHP 8.0 or newer (current: ' . PHP_VERSION . ')', version_compare(PHP_VERSION, '8.0.0', '>=')],
        ['PDO MySQL extension', extension_loaded('pdo_mysql')],
        ['mbstring extension', extension_loaded('mbstring')],
        ['fileinfo extension (uploads)', extension_loaded('fileinfo')],
        ['GD extension (image optimisation, optional)', extension_loaded('gd')],
        ['api/ folder writable', is_writable($root . '/api')],
        ['uploads/ folder writable', is_dir($root . '/uploads') ? is_writable($root . '/uploads') : is_writable($root)],
    ];
}

function rrmdir(string $dir): bool
{
    if (!is_dir($dir)) return true;
    foreach (scandir($dir) ?: [] as $f) {
        if ($f === '.' || $f === '..') continue;
        $p = "$dir/$f";
        is_dir($p) ? rrmdir($p) : @unlink($p);
    }
    return @rmdir($dir);
}

function seed_table(PDO $pdo, string $table, array $rows, array $extraMap = []): int
{
    if (!$rows) return 0;
    if ((int)$pdo->query("SELECT COUNT(*) FROM `$table`")->fetchColumn() > 0) return 0; // keep existing content
    $cols = array_column($pdo->query("SHOW COLUMNS FROM `$table`")->fetchAll(PDO::FETCH_ASSOC), 'Field');
    $n = 0;
    foreach ($rows as $i => $row) {
        foreach ($extraMap as $from => $fn) {
            if (array_key_exists($from, $row)) {
                $row = $fn($row);
            }
        }
        if (!isset($row['sort']) && in_array('sort', $cols, true)) $row['sort'] = $i + 1;
        $data = [];
        foreach ($row as $k => $v) {
            if ($k === 'id' || !in_array($k, $cols, true)) continue;
            $data[$k] = is_array($v) ? json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : (is_bool($v) ? (int)$v : $v);
        }
        $sql = sprintf('INSERT INTO `%s` (%s) VALUES (%s)', $table, implode(',', array_map(fn($c) => "`$c`", array_keys($data))), implode(',', array_fill(0, count($data), '?')));
        $pdo->prepare($sql)->execute(array_values($data));
        $n++;
    }
    return $n;
}

if (empty($_SESSION['install_csrf'])) {
    $_SESSION['install_csrf'] = bin2hex(random_bytes(16));
}

$form = [
    'db_host' => 'localhost', 'db_port' => '3306', 'db_name' => '', 'db_user' => '',
    'admin_name' => '', 'admin_email' => '', 'default_lang' => 'en',
];

if (!$installed && ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    foreach ($form as $k => $v) {
        $form[$k] = trim((string)($_POST[$k] ?? $v));
    }
    $dbPass = (string)($_POST['db_pass'] ?? '');
    $pw = (string)($_POST['admin_password'] ?? '');
    $pw2 = (string)($_POST['admin_password2'] ?? '');

    if (!hash_equals($_SESSION['install_csrf'], (string)($_POST['csrf'] ?? ''))) $errors[] = 'Session expired, please submit the form again.';
    if ($form['db_name'] === '' || $form['db_user'] === '') $errors[] = 'Database name and user are required.';
    if ($form['admin_name'] === '') $errors[] = 'Admin name is required.';
    if (!filter_var($form['admin_email'], FILTER_VALIDATE_EMAIL)) $errors[] = 'Admin e-mail is not valid.';
    if (strlen($pw) < 8) $errors[] = 'Admin password must be at least 8 characters.';
    if ($pw !== $pw2) $errors[] = 'The two admin passwords do not match.';
    if (!in_array($form['default_lang'], ['en', 'fr', 'ar'], true)) $form['default_lang'] = 'en';

    $pdo = null;
    if (!$errors) {
        try {
            $pdo = new PDO(
                sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $form['db_host'], (int)$form['db_port'], $form['db_name']),
                $form['db_user'], $dbPass,
                [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
            );
        } catch (Throwable $e) {
            $errors[] = 'Could not connect to the database: ' . $e->getMessage();
        }
    }

    if (!$errors && $pdo) {
        try {
            $schema = (string)file_get_contents(__DIR__ . '/schema.sql');
            foreach (array_filter(array_map('trim', explode(';', preg_replace('/^--.*$/m', '', $schema) ?? ''))) as $stmt) {
                $pdo->exec($stmt);
            }

            $content = json_decode((string)file_get_contents(__DIR__ . '/seed/content.json'), true) ?: [];
            $texts = json_decode((string)file_get_contents(__DIR__ . '/seed/texts.json'), true) ?: [];

            // Texts: insert missing keys only (never overwrite edited copy).
            $st = $pdo->prepare('INSERT IGNORE INTO texts (`key`, grp, label, kind, en, fr, ar, sort) VALUES (?,?,?,?,?,?,?,?)');
            foreach ($texts as $i => $t) {
                $st->execute([$t['key'], $t['group'] ?? 'General', $t['label'] ?? $t['key'], $t['kind'] ?? 'text', $t['en'] ?? '', $t['fr'] ?? '', $t['ar'] ?? '', $i + 1]);
            }

            // Settings: insert missing keys only.
            $settings = ($content['settings'] ?? []) + ['default_lang' => $form['default_lang'], 'notify_email' => $form['admin_email']];
            $settings['default_lang'] = $form['default_lang'];
            $st = $pdo->prepare('INSERT IGNORE INTO settings (`key`, `value`) VALUES (?, ?)');
            foreach ($settings as $k => $v) {
                $st->execute([$k, json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
            }

            seed_table($pdo, 'services', $content['services'] ?? []);
            $serviceIds = [];
            foreach ($pdo->query('SELECT id, slug FROM services')->fetchAll() as $s) {
                $serviceIds[$s['slug']] = (int)$s['id'];
            }
            seed_table($pdo, 'projects', $content['projects'] ?? [], [
                'service' => function (array $row) use ($serviceIds) {
                    $row['service_id'] = $serviceIds[$row['service']] ?? null;
                    unset($row['service']);
                    return $row;
                },
            ]);
            seed_table($pdo, 'posts', $content['posts'] ?? [], [
                'service' => function (array $row) use ($serviceIds) {
                    $row['service_id'] = $serviceIds[$row['service']] ?? null;
                    unset($row['service']);
                    return $row;
                },
            ]);
            foreach (['clients', 'milestones', 'team', 'testimonials', 'productions', 'artists', 'pages'] as $table) {
                seed_table($pdo, $table, $content[$table] ?? []);
            }

            // Admin account (create, or reset password if the e-mail already exists).
            $email = strtolower($form['admin_email']);
            $hash = password_hash($pw, PASSWORD_DEFAULT);
            $exists = $pdo->prepare('SELECT id FROM users WHERE email = ?');
            $exists->execute([$email]);
            if ($id = $exists->fetchColumn()) {
                $pdo->prepare('UPDATE users SET name = ?, password_hash = ? WHERE id = ?')->execute([$form['admin_name'], $hash, $id]);
            } else {
                $pdo->prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')->execute([$form['admin_name'], $email, $hash]);
            }

            if (!is_dir($root . '/uploads')) @mkdir($root . '/uploads', 0755, true);

            $config = [
                'db_host' => $form['db_host'],
                'db_port' => (int)$form['db_port'],
                'db_name' => $form['db_name'],
                'db_user' => $form['db_user'],
                'db_pass' => $dbPass,
                'app_key' => bin2hex(random_bytes(32)),
                'installed_at' => date('c'),
            ];
            $php = "<?php\n// Generated by the PSIPROD installer. Keep this file private.\nreturn " . var_export($config, true) . ";\n";
            if (file_put_contents($configFile, $php, LOCK_EX) === false) {
                throw new RuntimeException('Could not write api/config.php - check folder permissions.');
            }
            @chmod($configFile, 0640);
            $done = true;
            // In a Git deployment the folder is tracked: keep it (it is locked once api/config.php exists)
            // so that later `git pull` deployments do not conflict.
            $gitDeploy = is_dir($root . '/.git');
            $deletedInstaller = $gitDeploy ? false : rrmdir(__DIR__);
        } catch (Throwable $e) {
            $errors[] = 'Installation failed: ' . $e->getMessage();
        }
    }
}
$reqs = requirements($root);
$reqOk = !in_array(false, array_map(fn($r) => $r[1] || str_contains($r[0], 'optional'), $reqs), true);
?><!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>PSIPROD — Installer</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box}body{margin:0;font-family:'IBM Plex Sans',system-ui,sans-serif;background:#0e0e10;color:#f2f2f2;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:40px 16px}
  .card{width:100%;max-width:720px;background:#17171a;border:1px solid #2a2a2e;border-radius:20px;padding:40px}
  h1{margin:0 0 6px;font-size:28px;letter-spacing:-.02em}h1 span{color:#ED2123}
  h2{font-size:13px;text-transform:uppercase;letter-spacing:.14em;color:#9a9aa0;margin:32px 0 14px;font-weight:600}
  p{color:#b5b5bb;line-height:1.6}.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}
  label{display:block;font-size:13px;color:#c9c9ce;margin-bottom:6px}
  input,select{width:100%;padding:12px 14px;border-radius:10px;border:1px solid #33333a;background:#0e0e10;color:#fff;font:inherit}
  input:focus,select:focus{outline:2px solid #ED2123;border-color:transparent}
  .full{grid-column:1/-1}button{margin-top:28px;width:100%;padding:16px;border:0;border-radius:999px;background:#ED2123;color:#fff;font:600 16px 'IBM Plex Sans',sans-serif;cursor:pointer}
  button:hover{background:#ff3436}.req{list-style:none;padding:0;margin:0;display:grid;gap:6px;font-size:14px}
  .ok{color:#4ade80}.ko{color:#f87171}.err{background:#3a1111;border:1px solid #7f1d1d;color:#fecaca;padding:14px 16px;border-radius:12px;margin-top:20px}
  .success{background:#0f2a18;border:1px solid #166534;color:#bbf7d0;padding:16px;border-radius:12px}a{color:#ED2123}
  .btns{display:flex;gap:12px;margin-top:20px;flex-wrap:wrap}.btns a{display:inline-block;padding:12px 22px;border-radius:999px;background:#ED2123;color:#fff;text-decoration:none;font-weight:600}
  .btns a.alt{background:transparent;border:1px solid #444;color:#fff}small{color:#8a8a90}
  @media(max-width:600px){.grid{grid-template-columns:1fr}.card{padding:24px}}
</style>
</head>
<body>
<div class="card">
  <h1>PSIPROD <span>Installer</span></h1>
<?php if ($done): ?>
  <p>Everything is ready.</p>
  <div class="success">
    Tables created, portfolio content loaded in English, French and Arabic, and your admin account is active.<br>
    <?= $deletedInstaller ? 'The installer folder has been removed automatically.' : (!empty($gitDeploy) ? 'The installer is now locked: it refuses to run again while api/config.php exists.' : '<strong>Important:</strong> delete the <code>install</code> folder from <code>public_html</code> in the Hostinger File Manager.') ?>
  </div>
  <div class="btns"><a href="/">Open the website</a><a class="alt" href="/admin">Open the admin panel</a></div>
<?php elseif ($installed): ?>
  <p>This website is already installed. For security, delete the <code>install</code> folder from <code>public_html</code>.</p>
  <div class="btns"><a href="/">Open the website</a><a class="alt" href="/admin">Admin panel</a></div>
<?php else: ?>
  <p>Create a MySQL database in <strong>hPanel → Databases → MySQL Databases</strong>, then fill in the details below. This takes less than a minute.</p>
  <h2>Server check</h2>
  <ul class="req">
    <?php foreach ($reqs as [$label, $ok]): ?>
      <li class="<?= $ok ? 'ok' : 'ko' ?>"><?= $ok ? '✓' : '✗' ?> <?= h($label) ?></li>
    <?php endforeach; ?>
  </ul>
  <?php if ($errors): ?>
    <div class="err"><?= implode('<br>', array_map('h', $errors)) ?></div>
  <?php endif; ?>
  <form method="post" autocomplete="off">
    <input type="hidden" name="csrf" value="<?= h($_SESSION['install_csrf']) ?>">
    <h2>MySQL database</h2>
    <div class="grid">
      <div><label>Database host</label><input name="db_host" value="<?= h($form['db_host']) ?>" required></div>
      <div><label>Port</label><input name="db_port" value="<?= h($form['db_port']) ?>" required></div>
      <div><label>Database name <small>(e.g. u123456789_psiprod)</small></label><input name="db_name" value="<?= h($form['db_name']) ?>" required></div>
      <div><label>Database user</label><input name="db_user" value="<?= h($form['db_user']) ?>" required></div>
      <div class="full"><label>Database password</label><input type="password" name="db_pass"></div>
    </div>
    <h2>Admin account (for www.psiprod.com/admin)</h2>
    <div class="grid">
      <div><label>Your name</label><input name="admin_name" value="<?= h($form['admin_name']) ?>" required></div>
      <div><label>E-mail (login)</label><input type="email" name="admin_email" value="<?= h($form['admin_email']) ?>" required></div>
      <div><label>Password <small>(min. 8 characters)</small></label><input type="password" name="admin_password" minlength="8" required></div>
      <div><label>Repeat password</label><input type="password" name="admin_password2" minlength="8" required></div>
      <div class="full"><label>Default website language</label>
        <select name="default_lang">
          <?php foreach (['en' => 'English', 'fr' => 'Français', 'ar' => 'العربية'] as $code => $name): ?>
            <option value="<?= $code ?>" <?= $form['default_lang'] === $code ? 'selected' : '' ?>><?= $name ?></option>
          <?php endforeach; ?>
        </select>
      </div>
    </div>
    <button type="submit" <?= $reqOk ? '' : 'disabled' ?>>Install PSIPROD</button>
  </form>
<?php endif; ?>
</div>
</body>
</html>

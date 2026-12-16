<?php
/**
 * Editable content types and their generic CRUD handlers.
 */
declare(strict_types=1);

function tr_fields(string ...$names): array
{
    $out = [];
    foreach ($names as $n) {
        foreach (PSI_LANGS as $l) {
            $out[] = "{$n}_{$l}";
        }
    }
    return $out;
}

function resources(): array
{
    static $r = null;
    if ($r !== null) {
        return $r;
    }
    $r = [
        'services' => [
            'fields' => array_merge(['slug', 'icon', 'image', 'sort', 'active'], tr_fields('title', 'summary', 'body', 'deliverables')),
            'int' => ['sort'], 'bool' => ['active'], 'json' => [],
            'slug_from' => 'title_en', 'required' => ['title_en'],
            'order' => 'sort ASC, id ASC',
        ],
        'projects' => [
            'fields' => array_merge(['slug', 'service_id', 'client', 'year', 'cover', 'gallery', 'video_url', 'featured', 'sort', 'active'], tr_fields('title', 'location', 'summary', 'body')),
            'int' => ['service_id', 'sort'], 'bool' => ['featured', 'active'], 'json' => ['gallery'],
            'nullable' => ['service_id'],
            'slug_from' => 'title_en', 'required' => ['title_en'],
            'order' => 'sort ASC, id DESC',
        ],
        'clients' => [
            'fields' => ['name', 'logo', 'url', 'sort', 'active'],
            'int' => ['sort'], 'bool' => ['active'], 'json' => [],
            'required' => ['name'], 'order' => 'sort ASC, id ASC',
        ],
        'milestones' => [
            'fields' => array_merge(['year', 'sort', 'active'], tr_fields('place', 'text')),
            'int' => ['sort'], 'bool' => ['active'], 'json' => [],
            'required' => ['year'], 'order' => 'sort ASC, year ASC',
        ],
        'team' => [
            'fields' => array_merge(['name', 'photo', 'sort', 'active'], tr_fields('role', 'bio')),
            'int' => ['sort'], 'bool' => ['active'], 'json' => [],
            'required' => ['name'], 'order' => 'sort ASC, id ASC',
        ],
        'testimonials' => [
            'fields' => array_merge(['name', 'company', 'photo', 'sort', 'active'], tr_fields('quote')),
            'int' => ['sort'], 'bool' => ['active'], 'json' => [],
            'required' => ['name'], 'order' => 'sort ASC, id ASC',
        ],
        'productions' => [
            'fields' => array_merge(['slug', 'cover', 'logo', 'channel_url', 'video_url', 'gallery', 'sort', 'active'], tr_fields('title', 'kind', 'summary', 'body')),
            'int' => ['sort'], 'bool' => ['active'], 'json' => ['gallery'],
            'slug_from' => 'title_en', 'required' => ['title_en'],
            'order' => 'sort ASC, id ASC',
        ],
        'artists' => [
            'fields' => array_merge(['name', 'photo', 'url', 'sort', 'active'], tr_fields('genre')),
            'int' => ['sort'], 'bool' => ['active'], 'json' => [],
            'required' => ['name'], 'order' => 'sort ASC, id ASC',
        ],
        'posts' => [
            'fields' => array_merge(['slug', 'service_id', 'cover', 'published_at', 'sort', 'active'], tr_fields('title', 'excerpt', 'body')),
            'int' => ['service_id', 'sort'], 'bool' => ['active'], 'json' => [], 'date' => ['published_at'],
            'nullable' => ['service_id'],
            'slug_from' => 'title_en', 'required' => ['title_en'],
            'order' => 'published_at IS NULL, published_at DESC, sort ASC, id DESC',
        ],
        'pages' => [
            'fields' => array_merge(['slug', 'sort', 'active'], tr_fields('title', 'body')),
            'int' => ['sort'], 'bool' => ['active'], 'json' => [],
            'slug_from' => 'title_en', 'required' => ['title_en'],
            // URLs already used by the website: a page cannot take them.
            'reserved_slugs' => ['admin', 'api', 'install', 'uploads', 'media', 'assets', 'about', 'services', 'works', 'clients', 'contact', 'productions', 'artists', 'blog'],
            'order' => 'sort ASC, id ASC',
        ],
        'messages' => [
            'fields' => ['is_read'],
            'int' => [], 'bool' => ['is_read'], 'json' => [],
            'order' => 'created_at DESC, id DESC', 'no_create' => true,
        ],
    ];
    return $r;
}

/** Cast DB row values to proper JSON types. */
function normalize_row(string $resource, array $row): array
{
    $def = resources()[$resource];
    if (isset($row['id'])) {
        $row['id'] = (int)$row['id'];
    }
    foreach ($def['int'] as $f) {
        if (array_key_exists($f, $row) && $row[$f] !== null) {
            $row[$f] = (int)$row[$f];
        }
    }
    foreach ($def['bool'] as $f) {
        if (array_key_exists($f, $row)) {
            $row[$f] = (bool)(int)$row[$f];
        }
    }
    foreach ($def['json'] as $f) {
        if (array_key_exists($f, $row)) {
            $decoded = json_decode((string)$row[$f], true);
            $row[$f] = is_array($decoded) ? $decoded : [];
        }
    }
    return $row;
}

function list_rows(string $resource, bool $onlyActive = false): array
{
    $def = resources()[$resource];
    $where = ($onlyActive && in_array('active', $def['fields'], true)) ? ' WHERE active = 1' : '';
    $rows = db()->query("SELECT * FROM `$resource`$where ORDER BY {$def['order']}")->fetchAll();
    return array_map(fn($r) => normalize_row($resource, $r), $rows);
}

function get_row(string $resource, int $id): ?array
{
    $st = db()->prepare("SELECT * FROM `$resource` WHERE id = ?");
    $st->execute([$id]);
    $row = $st->fetch();
    return $row ? normalize_row($resource, $row) : null;
}

/** Validate + prepare values from the request body for insert/update. */
function prepare_values(string $resource, array $input, ?int $id = null): array
{
    $def = resources()[$resource];
    $values = [];
    foreach ($def['fields'] as $f) {
        if (!array_key_exists($f, $input)) {
            continue;
        }
        $v = $input[$f];
        if (in_array($f, $def['json'], true)) {
            $v = json_encode(array_values(array_filter(is_array($v) ? $v : [], 'is_string')), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        } elseif (in_array($f, $def['date'] ?? [], true)) {
            $v = is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? $v : null;
        } elseif (in_array($f, $def['bool'], true)) {
            $v = $v ? 1 : 0;
        } elseif (in_array($f, $def['int'], true)) {
            $v = ($v === '' || $v === null) && in_array($f, $def['nullable'] ?? [], true) ? null : (int)$v;
        } else {
            $v = is_scalar($v) ? trim((string)$v) : '';
        }
        $values[$f] = $v;
    }
    foreach ($def['required'] ?? [] as $req) {
        if ($id === null && (!isset($values[$req]) || $values[$req] === '')) {
            json_error('validation', 422, ['field' => $req]);
        }
        if ($id !== null && array_key_exists($req, $values) && $values[$req] === '') {
            json_error('validation', 422, ['field' => $req]);
        }
    }
    if (isset($def['slug_from'])) {
        $slugSource = $values['slug'] ?? '';
        if ($slugSource === '' && $id === null) {
            $slugSource = (string)($values[$def['slug_from']] ?? '');
        }
        if ($slugSource !== '') {
            $slug = slugify($slugSource);
            if (in_array($slug, $def['reserved_slugs'] ?? [], true)) {
                json_error('validation', 422, ['field' => 'slug', 'reason' => 'reserved']);
            }
            $values['slug'] = unique_slug($resource, $slug, $id);
        } elseif (array_key_exists('slug', $values)) {
            unset($values['slug']);
        }
    }
    return $values;
}

function create_row(string $resource, array $input): array
{
    $values = prepare_values($resource, $input);
    if (!array_key_exists('sort', $values) && in_array('sort', resources()[$resource]['fields'], true)) {
        $values['sort'] = (int)db()->query("SELECT COALESCE(MAX(sort), 0) + 1 FROM `$resource`")->fetchColumn();
    }
    $cols = array_keys($values);
    $sql = sprintf(
        'INSERT INTO `%s` (%s) VALUES (%s)',
        $resource,
        implode(', ', array_map(fn($c) => "`$c`", $cols)),
        implode(', ', array_fill(0, count($cols), '?'))
    );
    db()->prepare($sql)->execute(array_values($values));
    return get_row($resource, (int)db()->lastInsertId());
}

function update_row(string $resource, int $id, array $input): array
{
    if (!get_row($resource, $id)) {
        json_error('not_found', 404);
    }
    $values = prepare_values($resource, $input, $id);
    if ($values) {
        $sets = implode(', ', array_map(fn($c) => "`$c` = ?", array_keys($values)));
        $st = db()->prepare("UPDATE `$resource` SET $sets WHERE id = ?");
        $st->execute([...array_values($values), $id]);
    }
    return get_row($resource, $id);
}

function delete_row(string $resource, int $id): void
{
    if ($resource === 'services') {
        db()->prepare('UPDATE projects SET service_id = NULL WHERE service_id = ?')->execute([$id]);
        db()->prepare('UPDATE posts SET service_id = NULL WHERE service_id = ?')->execute([$id]);
    }
    db()->prepare("DELETE FROM `$resource` WHERE id = ?")->execute([$id]);
}

function reorder_rows(string $resource, array $ids): void
{
    if (!in_array('sort', resources()[$resource]['fields'], true)) {
        json_error('not_sortable', 400);
    }
    $st = db()->prepare("UPDATE `$resource` SET sort = ? WHERE id = ?");
    foreach (array_values($ids) as $i => $id) {
        $st->execute([$i + 1, (int)$id]);
    }
}

/** Everything the public website needs, in one payload. */
function public_site_payload(): array
{
    $settings = settings_all();
    unset($settings['notify_email']);
    $texts = [];
    foreach (db()->query('SELECT `key`, en, fr, ar FROM texts')->fetchAll() as $t) {
        $texts[$t['key']] = ['en' => $t['en'] ?? '', 'fr' => $t['fr'] ?? '', 'ar' => $t['ar'] ?? ''];
    }
    return [
        'settings' => $settings,
        'texts' => $texts,
        'services' => list_rows('services', true),
        'projects' => list_rows('projects', true),
        'clients' => list_rows('clients', true),
        'milestones' => list_rows('milestones', true),
        'team' => list_rows('team', true),
        'testimonials' => list_rows('testimonials', true),
        'productions' => list_rows('productions', true),
        'artists' => list_rows('artists', true),
        'posts' => list_rows('posts', true),
        'pages' => list_rows('pages', true),
    ];
}

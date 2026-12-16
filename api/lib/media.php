<?php
/**
 * Media library: uploads (stored in /uploads/YYYY/MM) + read-only bundled /media files.
 */
declare(strict_types=1);

const PSI_UPLOAD_TYPES = [
    'image/jpeg' => 'jpg',
    'image/png' => 'png',
    'image/webp' => 'webp',
    'image/gif' => 'gif',
    'image/avif' => 'avif',
    'video/mp4' => 'mp4',
    'video/webm' => 'webm',
    'application/pdf' => 'pdf',
];

function media_list(): array
{
    $items = [];
    foreach (db()->query('SELECT * FROM media ORDER BY created_at DESC, id DESC')->fetchAll() as $m) {
        $items[] = [
            'id' => (int)$m['id'], 'path' => $m['path'], 'name' => $m['original_name'], 'mime' => $m['mime'],
            'size' => (int)$m['size'], 'width' => (int)$m['width'], 'height' => (int)$m['height'],
            'created_at' => $m['created_at'], 'bundled' => false,
        ];
    }
    // Bundled assets shipped with the site (read-only).
    $base = PSI_PUBLIC_DIR . '/media';
    if (is_dir($base)) {
        $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($base, FilesystemIterator::SKIP_DOTS));
        $bundled = [];
        foreach ($it as $file) {
            if (!$file->isFile() || !preg_match('/\.(webp|png|jpe?g|gif|svg|avif|mp4|webm)$/i', $file->getFilename())) {
                continue;
            }
            $rel = '/media' . str_replace('\\', '/', substr($file->getPathname(), strlen($base)));
            $bundled[] = [
                'id' => null, 'path' => $rel, 'name' => $file->getFilename(), 'mime' => mime_from_ext($file->getFilename()),
                'size' => $file->getSize(), 'width' => 0, 'height' => 0, 'created_at' => null, 'bundled' => true,
            ];
        }
        usort($bundled, fn($a, $b) => strcmp($a['path'], $b['path']));
        $items = array_merge($items, $bundled);
    }
    return $items;
}

function mime_from_ext(string $name): string
{
    $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    return [
        'webp' => 'image/webp', 'png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'gif' => 'image/gif',
        'svg' => 'image/svg+xml', 'avif' => 'image/avif', 'mp4' => 'video/mp4', 'webm' => 'video/webm',
    ][$ext] ?? 'application/octet-stream';
}

function media_upload(): array
{
    $file = $_FILES['file'] ?? null;
    if (!$file || !is_array($file) || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        $code = is_array($file) ? (int)$file['error'] : UPLOAD_ERR_NO_FILE;
        json_error($code === UPLOAD_ERR_INI_SIZE || $code === UPLOAD_ERR_FORM_SIZE ? 'file_too_large' : 'upload_failed', 400);
    }
    if (!is_uploaded_file($file['tmp_name'])) {
        json_error('upload_failed', 400);
    }
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = (string)$finfo->file($file['tmp_name']);
    if (!isset(PSI_UPLOAD_TYPES[$mime])) {
        json_error('file_type_not_allowed', 415, ['mime' => $mime]);
    }
    $ext = PSI_UPLOAD_TYPES[$mime];
    $sub = date('Y/m');
    $dir = PSI_PUBLIC_DIR . '/uploads/' . $sub;
    if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) {
        json_error('upload_dir_not_writable', 500);
    }
    $baseName = slugify(pathinfo((string)$file['name'], PATHINFO_FILENAME));
    $baseName = substr($baseName, 0, 60) . '-' . bin2hex(random_bytes(4));
    $width = $height = 0;

    $converted = false;
    if (in_array($mime, ['image/jpeg', 'image/png'], true) && function_exists('imagewebp')) {
        $converted = image_to_webp($file['tmp_name'], $mime, "$dir/$baseName.webp", $width, $height);
        if ($converted) {
            $ext = 'webp';
            $mime = 'image/webp';
        }
    }
    $target = "$dir/$baseName.$ext";
    if (!$converted && !move_uploaded_file($file['tmp_name'], $target)) {
        json_error('upload_failed', 500);
    }
    @chmod($target, 0644);
    if (!$width && str_starts_with($mime, 'image/')) {
        $info = @getimagesize($target);
        if ($info) {
            [$width, $height] = $info;
        }
    }
    $path = "/uploads/$sub/$baseName.$ext";
    $st = db()->prepare('INSERT INTO media (path, original_name, mime, size, width, height) VALUES (?, ?, ?, ?, ?, ?)');
    $st->execute([$path, substr((string)$file['name'], 0, 250), $mime, (int)filesize($target), $width, $height]);
    return [
        'id' => (int)db()->lastInsertId(), 'path' => $path, 'name' => $file['name'], 'mime' => $mime,
        'size' => (int)filesize($target), 'width' => $width, 'height' => $height, 'bundled' => false,
    ];
}

/** Resize (max 2400px) and convert JPEG/PNG to WebP with GD. */
function image_to_webp(string $src, string $mime, string $dest, int &$width, int &$height): bool
{
    $img = $mime === 'image/png' ? @imagecreatefrompng($src) : @imagecreatefromjpeg($src);
    if (!$img) {
        return false;
    }
    $w = imagesx($img);
    $h = imagesy($img);
    $max = 2400;
    if ($w > $max) {
        $nh = (int)round($h * $max / $w);
        $resized = imagecreatetruecolor($max, $nh);
        imagealphablending($resized, false);
        imagesavealpha($resized, true);
        imagecopyresampled($resized, $img, 0, 0, 0, 0, $max, $nh, $w, $h);
        imagedestroy($img);
        $img = $resized;
        $w = $max;
        $h = $nh;
    } else {
        imagepalettetotruecolor($img);
        imagealphablending($img, false);
        imagesavealpha($img, true);
    }
    $ok = imagewebp($img, $dest, 82);
    imagedestroy($img);
    $width = $w;
    $height = $h;
    return $ok && is_file($dest);
}

function media_delete(int $id): void
{
    $st = db()->prepare('SELECT path FROM media WHERE id = ?');
    $st->execute([$id]);
    $path = $st->fetchColumn();
    if (!$path) {
        json_error('not_found', 404);
    }
    if (str_starts_with((string)$path, '/uploads/') && !str_contains((string)$path, '..')) {
        $full = PSI_PUBLIC_DIR . $path;
        if (is_file($full)) {
            @unlink($full);
        }
    }
    db()->prepare('DELETE FROM media WHERE id = ?')->execute([$id]);
}

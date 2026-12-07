<?php
declare(strict_types=1);

/**
 * Mes Agendas Autonomes v1.8.0.8 — Pont de stockage autonome (storage_bridge.php)
 *
 * À placer dans le même répertoire que l'application web sur tout hébergement PHP (7.4+ / 8.x).
 * Zéro base de données, zéro dépendance externe.
 *
 * Structure gérée dans le répertoire courant :
 *   - ./index_agendas.json       (fichier maître listant les agendas)
 *   - ./agenda_[id].json         (un fichier JSON distinct par agenda)
 *   - ./backups/*.zip            (archives de sauvegarde binaires, dossier créé automatiquement)
 *
 * Note Apache CGI / FastCGI (si l'hébergeur filtre l'en-tête Authorization) :
 *   Ajoutez dans votre fichier .htaccess :
 *   RewriteEngine On
 *   RewriteCond %{HTTP:Authorization} .+
 *   RewriteRule .* - [E=HTTP_AUTHORIZATION:%{HTTP:Authorization}]
 */

// ============================================================================
// CONFIGURATION DE SÉCURITÉ (À PERSONNALISER AVANT MISE EN LIGNE)
// ============================================================================

/**
 * Jeton secret (mot de passe) exigé dans l'en-tête HTTP :
 *   Authorization: Bearer <STORAGE_BRIDGE_TOKEN>
 * Peut également être surchargé via la variable d'environnement MES_AGENDAS_BRIDGE_TOKEN.
 */
const STORAGE_BRIDGE_TOKEN = 'CHANGEZ_MOI_JETON_SECRET_MES_AGENDAS_2026';

/** Origine CORS autorisée ('*' par défaut pour permettre l'accès distant ou PWA, ou ex: 'https://mon-domaine.fr') */
const STORAGE_BRIDGE_CORS_ORIGIN = '*';

/** Taille maximale acceptée pour un fichier JSON (par défaut : 32 Mo) */
const MAX_JSON_BYTES = 32 * 1024 * 1024;

/** Taille maximale acceptée pour une archive ZIP de sauvegarde (par défaut : 128 Mo) */
const MAX_BACKUP_ZIP_BYTES = 128 * 1024 * 1024;

/** Taille maximale acceptée pour un média individuel dans ./medias/ (par défaut : 64 Mo) */
const MAX_MEDIA_FILE_BYTES = 64 * 1024 * 1024;

/** Nom du sous-dossier dédié aux archives .zip */
const BACKUPS_DIR_NAME = 'backups';

/** Nom du sous-dossier dédié aux médias dédupliqués par empreinte SHA-256 */
const MEDIAS_DIR_NAME = 'medias';

// ============================================================================
// EN-TÊTES HTTP, CORS & PRÉ-VÉRIFICATION OPTIONS
// ============================================================================

header('Access-Control-Allow-Origin: ' . STORAGE_BRIDGE_CORS_ORIGIN);
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Authorization, Content-Type, Accept, X-Requested-With');
header('Access-Control-Max-Age: 86400');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('X-Content-Type-Options: nosniff');
header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");
header('Referrer-Policy: no-referrer');

$requestMethod = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
if ($requestMethod === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// ============================================================================
// FONCTIONS UTILITAIRES DE RÉPONSE ET DE SÉCURITÉ
// ============================================================================

/**
 * Envoie une réponse JSON normalisée et termine l'exécution.
 *
 * @param int                  $statusCode Code HTTP
 * @param array<string, mixed> $payload    Données JSON à sérialiser
 */
function sendJsonResponse(int $statusCode, array $payload): void
{
    http_response_code($statusCode);
    header('Content-Type: application/json; charset=utf-8');
    $encoded = json_encode(
        $payload,
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );
    echo $encoded !== false ? $encoded : '{"ok":false,"error":"JSON_ENCODE_ERROR"}';
    exit;
}

/**
 * Extrait l'en-tête HTTP Authorization quel que soit le mode SAPI PHP (Apache, Nginx, FPM, CGI).
 */
function extractAuthorizationHeader(): string
{
    $candidates = [
        $_SERVER['HTTP_AUTHORIZATION'] ?? null,
        $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? null,
        $_SERVER['REDIRECT_REDIRECT_HTTP_AUTHORIZATION'] ?? null,
    ];

    foreach ($candidates as $candidate) {
        if (is_string($candidate) && trim($candidate) !== '') {
            return trim($candidate);
        }
    }

    if (function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $name => $value) {
                if (is_string($name) && strcasecmp($name, 'Authorization') === 0 && is_string($value)) {
                    return trim($value);
                }
            }
        }
    }

    if (function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        if (is_array($headers)) {
            foreach ($headers as $name => $value) {
                if (is_string($name) && strcasecmp($name, 'Authorization') === 0 && is_string($value)) {
                    return trim($value);
                }
            }
        }
    }

    return '';
}

/**
 * Vérifie strictement le jeton Bearer fourni dans Authorization: Bearer <token>.
 */
function enforceBearerAuthentication(): void
{
    $envToken = getenv('MES_AGENDAS_BRIDGE_TOKEN');
    $expectedToken = (is_string($envToken) && trim($envToken) !== '')
        ? trim($envToken)
        : STORAGE_BRIDGE_TOKEN;

    if ($expectedToken === '') {
        sendJsonResponse(500, [
            'ok' => false,
            'error' => 'SERVER_TOKEN_NOT_CONFIGURED',
            'message' => 'Le jeton STORAGE_BRIDGE_TOKEN est vide sur le serveur.',
        ]);
    }

    $authHeader = extractAuthorizationHeader();
    if (!preg_match('/^Bearer\s+(.+)$/i', $authHeader, $matches)) {
        header('WWW-Authenticate: Bearer realm="MesAgendasStorageBridge"');
        sendJsonResponse(401, [
            'ok' => false,
            'error' => 'MISSING_BEARER_TOKEN',
            'message' => 'En-tête Authorization: Bearer manquant ou mal formé.',
        ]);
    }

    $providedToken = trim($matches[1]);
    if ($providedToken === '' || !hash_equals($expectedToken, $providedToken)) {
        header('WWW-Authenticate: Bearer realm="MesAgendasStorageBridge", error="invalid_token"');
        sendJsonResponse(403, [
            'ok' => false,
            'error' => 'INVALID_BEARER_TOKEN',
            'message' => 'Jeton d\'authentification invalide.',
        ]);
    }
}

/**
 * Valide strictement un nom de fichier JSON autorisé contre toute tentative de Path Traversal.
 * Autorise exclusivement :
 *   - index_agendas.json
 *   - agenda_[id].json (où [id] contient uniquement lettres, chiffres, tirets et underscores)
 */
function sanitizeAllowedJsonFilename(string $rawName): string
{
    $trimmed = trim($rawName);
    if ($trimmed === '' || strpos($trimmed, "\0") !== false) {
        sendJsonResponse(400, [
            'ok' => false,
            'error' => 'INVALID_JSON_FILENAME',
            'message' => 'Nom de fichier JSON vide ou contenant des caractères interdits.',
        ]);
    }

    $base = basename($trimmed);
    if ($base !== $trimmed || strpos($base, '..') !== false) {
        sendJsonResponse(400, [
            'ok' => false,
            'error' => 'PATH_TRAVERSAL_BLOCKED',
            'message' => 'Chemin relatif ou traversée de répertoire interdite.',
        ]);
    }

    if (!preg_match('/^(?:index_agendas\.json|agenda_[a-zA-Z0-9_-]{1,80}\.json)$/', $base)) {
        sendJsonResponse(400, [
            'ok' => false,
            'error' => 'FORBIDDEN_JSON_FILENAME',
            'message' => 'Seuls index_agendas.json et agenda_[id].json sont autorisés.',
        ]);
    }

    return $base;
}

/**
 * Valide strictement un nom d'archive .zip de sauvegarde contre toute tentative de Path Traversal.
 * Autorise uniquement les fichiers .zip simples (ex: backup_2026-11-20_14-30-00.zip).
 */
function sanitizeAllowedBackupFilename(string $rawName): string
{
    $trimmed = trim($rawName);
    if ($trimmed === '' || strpos($trimmed, "\0") !== false) {
        sendJsonResponse(400, [
            'ok' => false,
            'error' => 'INVALID_BACKUP_FILENAME',
            'message' => 'Nom d\'archive ZIP vide ou invalide.',
        ]);
    }

    $base = basename($trimmed);
    if ($base !== $trimmed || strpos($base, '..') !== false || $base[0] === '.') {
        sendJsonResponse(400, [
            'ok' => false,
            'error' => 'PATH_TRAVERSAL_BLOCKED',
            'message' => 'Chemin relatif ou traversée de répertoire interdite pour la sauvegarde.',
        ]);
    }

    if (!preg_match('/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,139}\.zip$/i', $base)) {
        sendJsonResponse(400, [
            'ok' => false,
            'error' => 'FORBIDDEN_BACKUP_FILENAME',
            'message' => 'Le nom de sauvegarde doit être un fichier .zip alphanumérique valide.',
        ]);
    }

    return $base;
}

/**
 * Retourne le chemin absolu sécurisé du répertoire racine de stockage.
 */
function getBaseStorageDir(): string
{
    $realBase = realpath(__DIR__);
    if ($realBase === false) {
        sendJsonResponse(500, [
            'ok' => false,
            'error' => 'STORAGE_ROOT_UNAVAILABLE',
            'message' => 'Impossible de résoudre le répertoire racine du script.',
        ]);
    }
    return $realBase;
}

/**
 * Crée automatiquement ./backups/ s'il n'existe pas, empêche le listage HTTP direct,
 * et vérifie qu'aucun lien symbolique ne sort du dossier racine.
 */
function ensureBackupsDir(): string
{
    $baseDir = getBaseStorageDir();
    $backupsPath = $baseDir . DIRECTORY_SEPARATOR . BACKUPS_DIR_NAME;

    if (!is_dir($backupsPath)) {
        if (!@mkdir($backupsPath, 0755, true) && !is_dir($backupsPath)) {
            sendJsonResponse(500, [
                'ok' => false,
                'error' => 'BACKUPS_DIR_CREATE_FAILED',
                'message' => 'Impossible de créer le sous-dossier ./backups/. Vérifiez les droits d\'écriture.',
            ]);
        }
    }

    if (is_link($backupsPath)) {
        sendJsonResponse(403, [
            'ok' => false,
            'error' => 'SYMLINK_FORBIDDEN',
            'message' => 'Le dossier ./backups/ ne peut pas être un lien symbolique.',
        ]);
    }

    $realBackups = realpath($backupsPath);
    $expectedPrefix = $baseDir . DIRECTORY_SEPARATOR;
    if ($realBackups === false || strpos($realBackups, $expectedPrefix) !== 0) {
        sendJsonResponse(403, [
            'ok' => false,
            'error' => 'INVALID_BACKUPS_PATH',
            'message' => 'Chemin du dossier ./backups/ hors périmètre autorisé.',
        ]);
    }

    // Désactive l'indexation publique Apache du sous-dossier ./backups/ si pertinent
    $htaccessPath = $realBackups . DIRECTORY_SEPARATOR . '.htaccess';
    if (!file_exists($htaccessPath)) {
        @file_put_contents($htaccessPath, "Options -Indexes\n", LOCK_EX);
    }

    return $realBackups;
}

/**
 * Valide strictement un nom de média dédupliqué ([sha256].[ext]) contre toute traversée de répertoire
 * et bloque toute extension active ou scriptable (.svg, .php, .html, .js...).
 */
function sanitizeAllowedMediaFilename(string $rawName): string
{
    $trimmed = strtolower(trim($rawName));
    if ($trimmed === '' || strpos($trimmed, "\0") !== false) {
        sendJsonResponse(400, [
            'ok' => false,
            'error' => 'INVALID_MEDIA_FILENAME',
            'message' => 'Nom de fichier média vide ou invalide.',
        ]);
    }

    $base = basename($trimmed);
    if ($base !== $trimmed || strpos($base, '..') !== false || $base[0] === '.') {
        sendJsonResponse(400, [
            'ok' => false,
            'error' => 'PATH_TRAVERSAL_BLOCKED',
            'message' => 'Chemin relatif ou traversée de répertoire interdite pour un média.',
        ]);
    }

    if (!preg_match('/^[0-9a-f]{64}\.(?:png|jpe?g|webp|gif|bmp|avif|mp4|webm|ogg|mov|m4v|mp3|wav|m4a|aac)$/', $base)) {
        sendJsonResponse(400, [
            'ok' => false,
            'error' => 'FORBIDDEN_MEDIA_FILENAME',
            'message' => 'Le nom de média doit respecter le format [sha256].[ext] sûr.',
        ]);
    }

    return $base;
}

/**
 * Valide strictement un nom de journal d'opérations rapides (agenda_[id].ops.json).
 */
function sanitizeAllowedOpsFilename(string $rawName): string
{
    $trimmed = trim($rawName);
    if ($trimmed === '' || strpos($trimmed, "\0") !== false) {
        sendJsonResponse(400, [
            'ok' => false,
            'error' => 'INVALID_OPS_FILENAME',
            'message' => 'Nom de journal .ops.json vide ou invalide.',
        ]);
    }

    $base = basename($trimmed);
    if ($base !== $trimmed || strpos($base, '..') !== false || $base[0] === '.') {
        sendJsonResponse(400, [
            'ok' => false,
            'error' => 'PATH_TRAVERSAL_BLOCKED',
            'message' => 'Chemin relatif ou traversée de répertoire interdite pour le journal .ops.json.',
        ]);
    }

    if (!preg_match('/^agenda_[a-zA-Z0-9_-]{1,80}\.ops\.json$/', $base)) {
        sendJsonResponse(400, [
            'ok' => false,
            'error' => 'FORBIDDEN_OPS_FILENAME',
            'message' => 'Seuls les fichiers agenda_[id].ops.json sont autorisés.',
        ]);
    }

    return $base;
}

/**
 * Crée automatiquement ./medias/ s'il n'existe pas, empêche le listage et toute exécution de script,
 * et vérifie le confinement strict sous getBaseStorageDir().
 */
function ensureMediasDir(): string
{
    $baseDir = getBaseStorageDir();
    $mediasPath = $baseDir . DIRECTORY_SEPARATOR . MEDIAS_DIR_NAME;

    if (!is_dir($mediasPath)) {
        if (!@mkdir($mediasPath, 0755, true) && !is_dir($mediasPath)) {
            sendJsonResponse(500, [
                'ok' => false,
                'error' => 'MEDIAS_DIR_CREATE_FAILED',
                'message' => 'Impossible de créer le sous-dossier ./medias/. Vérifiez les droits d\'écriture.',
            ]);
        }
    }

    if (is_link($mediasPath)) {
        sendJsonResponse(403, [
            'ok' => false,
            'error' => 'SYMLINK_FORBIDDEN',
            'message' => 'Le dossier ./medias/ ne peut pas être un lien symbolique.',
        ]);
    }

    $realMedias = realpath($mediasPath);
    $expectedPrefix = $baseDir . DIRECTORY_SEPARATOR;
    if ($realMedias === false || strpos($realMedias, $expectedPrefix) !== 0) {
        sendJsonResponse(403, [
            'ok' => false,
            'error' => 'INVALID_MEDIAS_PATH',
            'message' => 'Chemin du dossier ./medias/ hors périmètre autorisé.',
        ]);
    }

    $htaccessPath = $realMedias . DIRECTORY_SEPARATOR . '.htaccess';
    if (!file_exists($htaccessPath)) {
        $htaccessRules = "Options -Indexes\n"
            . "<IfModule mod_php.c>\n  php_flag engine off\n</IfModule>\n"
            . "<IfModule mod_headers.c>\n  Header set X-Content-Type-Options \"nosniff\"\n</IfModule>\n";
        @file_put_contents($htaccessPath, $htaccessRules, LOCK_EX);
    }

    return $realMedias;
}

/**
 * Écrit un contenu sur disque de manière atomique (fichier temporaire + rename) afin
 * d'éviter toute corruption de fichier en cas d'accès concurrent ou de coupure réseau.
 */
function writeFileAtomically(string $targetDir, string $safeFilename, string $bytes): void
{
    $targetPath = $targetDir . DIRECTORY_SEPARATOR . $safeFilename;
    if (file_exists($targetPath) && is_link($targetPath)) {
        sendJsonResponse(403, [
            'ok' => false,
            'error' => 'SYMLINK_FORBIDDEN',
            'message' => 'Écriture refusée sur un lien symbolique.',
        ]);
    }

    try {
        $randomSuffix = bin2hex(random_bytes(8));
    } catch (Throwable $e) {
        $randomSuffix = uniqid('', true);
    }

    $tempPath = $targetDir . DIRECTORY_SEPARATOR . '.tmp_' . $safeFilename . '_' . $randomSuffix;
    $fp = @fopen($tempPath, 'wb');
    if ($fp === false) {
        sendJsonResponse(500, [
            'ok' => false,
            'error' => 'DISK_WRITE_FAILED',
            'message' => 'Échec d\'ouverture du fichier temporaire d\'écriture (permissions ou espace insuffisant).',
        ]);
    }

    $totalLen = strlen($bytes);
    $writtenTotal = 0;
    $writeOk = false;
    if (@flock($fp, LOCK_EX)) {
        while ($writtenTotal < $totalLen) {
            $chunk = @fwrite($fp, substr($bytes, $writtenTotal));
            if ($chunk === false || $chunk === 0) {
                break;
            }
            $writtenTotal += $chunk;
        }
        $flushed = @fflush($fp);
        if (function_exists('fsync')) {
            @fsync($fp);
        }
        @flock($fp, LOCK_UN);
        $writeOk = ($writtenTotal === $totalLen && $flushed !== false);
    }
    $closedOk = @fclose($fp);

    if (!$writeOk || !$closedOk) {
        @unlink($tempPath);
        sendJsonResponse(500, [
            'ok' => false,
            'error' => 'DISK_WRITE_FAILED',
            'message' => 'Échec d\'écriture sur le disque (espace insuffisant ou permissions).',
        ]);
    }

    if (!@rename($tempPath, $targetPath)) {
        // Fallback Windows / certains montages NFS où rename échoue si la cible existe
        if (@copy($tempPath, $targetPath)) {
            @unlink($tempPath);
        } else {
            @unlink($tempPath);
            sendJsonResponse(500, [
                'ok' => false,
                'error' => 'ATOMIC_RENAME_FAILED',
                'message' => 'Impossible de finaliser l\'écriture atomique du fichier.',
            ]);
        }
    }

    clearstatcache(true, $targetPath);
}

/**
 * Construit les métadonnées normalisées d'un fichier existant.
 *
 * @return array<string, mixed>
 */
function buildFileStatPayload(string $fullPath, string $safeFilename, bool $inspectJsonRevision = false): array
{
    clearstatcache(true, $fullPath);
    if (!is_file($fullPath) || is_link($fullPath)) {
        return [
            'file' => $safeFilename,
            'exists' => false,
            'size' => 0,
            'mtime' => null,
            'mtimeMs' => null,
            'mtimeIso' => null,
        ];
    }

    $size = @filesize($fullPath);
    $mtime = @filemtime($fullPath);
    $safeSize = ($size !== false) ? (int)$size : 0;
    $safeMtime = ($mtime !== false) ? (int)$mtime : time();

    $stat = [
        'file' => $safeFilename,
        'exists' => true,
        'size' => $safeSize,
        'mtime' => $safeMtime,
        'mtimeMs' => $safeMtime * 1000,
        'mtimeIso' => gmdate('Y-m-d\TH:i:s\Z', $safeMtime),
    ];

    if ($inspectJsonRevision && $safeSize > 0 && $safeSize <= MAX_JSON_BYTES) {
        $raw = @file_get_contents($fullPath);
        if (is_string($raw) && $raw !== '') {
            $decoded = json_decode($raw, true);
            if (is_array($decoded)) {
                if (isset($decoded['revision']) && is_numeric($decoded['revision'])) {
                    $stat['revision'] = (int)$decoded['revision'];
                }
                if (isset($decoded['lastModified']) && is_string($decoded['lastModified'])) {
                    $stat['lastModified'] = $decoded['lastModified'];
                }
                if (isset($decoded['lastUpdatedBy']) && is_string($decoded['lastUpdatedBy'])) {
                    $stat['lastUpdatedBy'] = $decoded['lastUpdatedBy'];
                }
            }
        }
    }

    return $stat;
}

/**
 * Décode une chaîne Base64 (avec ou sans préfixe data:...;base64,).
 */
function decodeStrictBase64(string $input): string
{
    $clean = trim($input);
    if (preg_match('/^data:[^;]+;base64,(.+)$/s', $clean, $matches)) {
        $clean = $matches[1];
    }
    $clean = str_replace(["\r", "\n", ' '], '', $clean);
    $decoded = base64_decode($clean, true);
    if ($decoded === false) {
        sendJsonResponse(400, [
            'ok' => false,
            'error' => 'INVALID_BASE64_PAYLOAD',
            'message' => 'Les données binaires Base64 fournies sont invalides.',
        ]);
    }
    return $decoded;
}

// ============================================================================
// AUTHENTIFICATION OBLIGATOIRE & LECTURE DES PARAMÈTRES DE REQUÊTE
// ============================================================================

enforceBearerAuthentication();

if ($requestMethod !== 'GET' && $requestMethod !== 'POST') {
    sendJsonResponse(405, [
        'ok' => false,
        'error' => 'METHOD_NOT_ALLOWED',
        'message' => 'Seules les méthodes HTTP GET, POST et OPTIONS sont supportées.',
    ]);
}

$contentType = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
$rawBody = '';
$jsonBody = [];

if ($requestMethod === 'POST' && $contentType === 'application/json') {
    $maxJsonReqBytes = MAX_BACKUP_ZIP_BYTES * 2;
    $rawStream = @file_get_contents('php://input', false, null, 0, $maxJsonReqBytes + 1);
    $rawBody = is_string($rawStream) ? $rawStream : '';
    if (strlen($rawBody) > $maxJsonReqBytes) {
        sendJsonResponse(413, [
            'ok' => false,
            'error' => 'PAYLOAD_TOO_LARGE',
            'message' => 'La requête dépasse la taille maximale autorisée.',
        ]);
    }
    if (trim($rawBody) !== '') {
        $parsed = json_decode($rawBody, true);
        if (!is_array($parsed)) {
            sendJsonResponse(400, [
                'ok' => false,
                'error' => 'INVALID_JSON_REQUEST',
                'message' => 'Corps de requête JSON mal formé.',
            ]);
        }
        $jsonBody = $parsed;
    }
}

/**
 * Récupère un paramètre scalaire depuis JSON body, $_POST ou $_GET.
 *
 * @param mixed $default
 * @return mixed
 */
function getParam(string $key, array $jsonBody, $default = null)
{
    if (array_key_exists($key, $jsonBody)) {
        return $jsonBody[$key];
    }
    if (isset($_POST[$key])) {
        return $_POST[$key];
    }
    if (isset($_GET[$key])) {
        return $_GET[$key];
    }
    return $default;
}

$action = trim((string)getParam('action', $jsonBody, ''));
if ($action === '') {
    sendJsonResponse(400, [
        'ok' => false,
        'error' => 'MISSING_ACTION',
        'message' => 'Paramètre "action" requis (ping, read, write, delete, stat, writeBinary, readBinary, listBackups, deleteBackup).',
    ]);
}

$baseStorageDir = getBaseStorageDir();

// ============================================================================
// ROUTAGE DES OPÉRATIONS
// ============================================================================

switch ($action) {
    // ------------------------------------------------------------------------
    // 0. Test de connectivité et de validité du jeton
    // ------------------------------------------------------------------------
    case 'ping':
        sendJsonResponse(200, [
            'ok' => true,
            'service' => 'MesAgendasStorageBridge',
            'version' => '1.8.0.8',
            'serverTime' => gmdate('Y-m-d\TH:i:s\Z'),
        ]);
        break;

    // ------------------------------------------------------------------------
    // 1. JSON : Métadonnées (stat) de index_agendas.json ou agenda_[id].json
    // ------------------------------------------------------------------------
    case 'stat':
        $filesList = getParam('files', $jsonBody, null);
        if (is_array($filesList)) {
            $stats = [];
            foreach ($filesList as $item) {
                if (!is_string($item)) {
                    continue;
                }
                $safeFile = sanitizeAllowedJsonFilename($item);
                $fullPath = $baseStorageDir . DIRECTORY_SEPARATOR . $safeFile;
                $stats[$safeFile] = buildFileStatPayload($fullPath, $safeFile, true);
            }
            sendJsonResponse(200, [
                'ok' => true,
                'stats' => $stats,
            ]);
        }

        $rawFile = (string)getParam('file', $jsonBody, getParam('filename', $jsonBody, ''));
        $safeFile = sanitizeAllowedJsonFilename($rawFile);
        $fullPath = $baseStorageDir . DIRECTORY_SEPARATOR . $safeFile;
        $statPayload = buildFileStatPayload($fullPath, $safeFile, true);

        sendJsonResponse(200, array_merge(['ok' => true], $statPayload));
        break;

    // ------------------------------------------------------------------------
    // 2. JSON : Lecture (read) de index_agendas.json ou agenda_[id].json
    // ------------------------------------------------------------------------
    case 'read':
        $rawFile = (string)getParam('file', $jsonBody, getParam('filename', $jsonBody, ''));
        $safeFile = sanitizeAllowedJsonFilename($rawFile);
        $fullPath = $baseStorageDir . DIRECTORY_SEPARATOR . $safeFile;

        $bakPath = $fullPath . '.bak';
        $tryReadFromBak = static function () use ($bakPath, $baseStorageDir, $safeFile, $fullPath): ?array {
            if (!is_file($bakPath) || is_link($bakPath)) {
                return null;
            }
            $bakSize = @filesize($bakPath);
            if ($bakSize === false || $bakSize <= 0 || $bakSize > MAX_JSON_BYTES) {
                return null;
            }
            $bakFp = @fopen($bakPath, 'rb');
            if ($bakFp === false) {
                return null;
            }
            @flock($bakFp, LOCK_SH);
            $bakRaw = stream_get_contents($bakFp);
            @flock($bakFp, LOCK_UN);
            @fclose($bakFp);
            if (!is_string($bakRaw) || trim($bakRaw) === '') {
                return null;
            }
            $bakDecoded = json_decode($bakRaw, true);
            if (!is_array($bakDecoded) || json_last_error() !== JSON_ERROR_NONE) {
                return null;
            }
            writeFileAtomically($baseStorageDir, $safeFile, $bakRaw);
            clearstatcache(true, $fullPath);
            return $bakDecoded;
        };

        if (!is_file($fullPath) || is_link($fullPath)) {
            if (!is_link($fullPath)) {
                $healedFromBak = $tryReadFromBak();
                if ($healedFromBak !== null) {
                    $statPayload = buildFileStatPayload($fullPath, $safeFile, false);
                    sendJsonResponse(200, array_merge(
                        ['ok' => true, 'recoveredFromBak' => true],
                        $statPayload,
                        ['data' => $healedFromBak]
                    ));
                }
            }
            sendJsonResponse(404, [
                'ok' => false,
                'exists' => false,
                'file' => $safeFile,
                'error' => 'FILE_NOT_FOUND',
                'message' => 'Le fichier demandé n\'existe pas.',
            ]);
        }

        $size = @filesize($fullPath);
        if ($size !== false && $size > MAX_JSON_BYTES) {
            sendJsonResponse(413, [
                'ok' => false,
                'error' => 'FILE_TOO_LARGE',
                'message' => 'Le fichier JSON dépasse la limite autorisée.',
            ]);
        }

        $fp = @fopen($fullPath, 'rb');
        if ($fp === false) {
            sendJsonResponse(500, [
                'ok' => false,
                'error' => 'FILE_READ_FAILED',
                'message' => 'Impossible d\'ouvrir le fichier JSON en lecture.',
            ]);
        }
        @flock($fp, LOCK_SH);
        $rawContent = stream_get_contents($fp);
        @flock($fp, LOCK_UN);
        @fclose($fp);

        if (!is_string($rawContent)) {
            sendJsonResponse(500, [
                'ok' => false,
                'error' => 'FILE_READ_FAILED',
                'message' => 'Erreur lors de la lecture du contenu JSON.',
            ]);
        }

        $decodedData = trim($rawContent) !== '' ? json_decode($rawContent, true) : null;
        if (trim($rawContent) === '' || ($decodedData === null && json_last_error() !== JSON_ERROR_NONE)) {
            $healedFromBak = $tryReadFromBak();
            if ($healedFromBak !== null) {
                $statPayload = buildFileStatPayload($fullPath, $safeFile, false);
                sendJsonResponse(200, array_merge(
                    ['ok' => true, 'recoveredFromBak' => true],
                    $statPayload,
                    ['data' => $healedFromBak]
                ));
            }
            sendJsonResponse(500, [
                'ok' => false,
                'error' => 'CORRUPTED_JSON_FILE',
                'message' => 'Le fichier JSON stocké sur le serveur est mal formé.',
            ]);
        }

        $statPayload = buildFileStatPayload($fullPath, $safeFile, false);
        sendJsonResponse(200, array_merge(
            ['ok' => true],
            $statPayload,
            ['data' => $decodedData]
        ));
        break;

    // ------------------------------------------------------------------------
    // 3. JSON : Écriture (write) de index_agendas.json ou agenda_[id].json
    // ------------------------------------------------------------------------
    case 'write':
        if ($requestMethod !== 'POST') {
            sendJsonResponse(405, [
                'ok' => false,
                'error' => 'POST_REQUIRED',
                'message' => 'L\'opération "write" requiert une requête HTTP POST.',
            ]);
        }

        $rawFile = (string)getParam('file', $jsonBody, getParam('filename', $jsonBody, ''));
        $safeFile = sanitizeAllowedJsonFilename($rawFile);
        $fullPath = $baseStorageDir . DIRECTORY_SEPARATOR . $safeFile;

        $incomingPayload = getParam('data', $jsonBody, getParam('content', $jsonBody, null));
        if ($incomingPayload === null && isset($_FILES['file']['tmp_name']) && is_uploaded_file($_FILES['file']['tmp_name'])) {
            $uploadedJsonSize = isset($_FILES['file']['size']) ? (int)$_FILES['file']['size'] : 0;
            if ($uploadedJsonSize > MAX_JSON_BYTES) {
                sendJsonResponse(413, [
                    'ok' => false,
                    'error' => 'JSON_TOO_LARGE',
                    'message' => 'Le fichier JSON téléversé dépasse la taille maximale autorisée.',
                ]);
            }
            $incomingPayload = (string)@file_get_contents($_FILES['file']['tmp_name'], false, null, 0, MAX_JSON_BYTES + 1);
        }

        if ($incomingPayload === null) {
            sendJsonResponse(400, [
                'ok' => false,
                'error' => 'MISSING_JSON_DATA',
                'message' => 'Paramètre "data" ou "content" requis pour l\'écriture JSON.',
            ]);
        }

        if (is_string($incomingPayload)) {
            $decodedIncoming = json_decode($incomingPayload, true);
            if ($decodedIncoming === null && json_last_error() !== JSON_ERROR_NONE) {
                sendJsonResponse(400, [
                    'ok' => false,
                    'error' => 'INVALID_JSON_CONTENT',
                    'message' => 'La chaîne fournie dans "data"/"content" n\'est pas un JSON valide.',
                ]);
            }
        } elseif (is_array($incomingPayload)) {
            $decodedIncoming = $incomingPayload;
        } else {
            sendJsonResponse(400, [
                'ok' => false,
                'error' => 'INVALID_JSON_CONTENT',
                'message' => 'Le contenu JSON doit être un objet ou un tableau valide.',
            ]);
        }

        // Vérification optionnelle de conflit de révision côté serveur (si expectedRevision est fourni)
        $expectedRevision = getParam('expectedRevision', $jsonBody, null);
        if ($expectedRevision !== null && is_numeric($expectedRevision) && is_file($fullPath) && !is_link($fullPath)) {
            $existingRaw = @file_get_contents($fullPath);
            if (is_string($existingRaw) && $existingRaw !== '') {
                $existingDecoded = json_decode($existingRaw, true);
                if (is_array($existingDecoded) && isset($existingDecoded['revision']) && is_numeric($existingDecoded['revision'])) {
                    $remoteRev = (int)$existingDecoded['revision'];
                    if ($remoteRev > (int)$expectedRevision) {
                        sendJsonResponse(409, [
                            'ok' => false,
                            'error' => 'REVISION_CONFLICT',
                            'message' => 'Conflit de révision détecté sur le serveur.',
                            'file' => $safeFile,
                            'remoteRevision' => $remoteRev,
                            'expectedRevision' => (int)$expectedRevision,
                            'remoteData' => $existingDecoded,
                        ]);
                    }
                }
            }
        }

        $formattedJson = json_encode(
            $decodedIncoming,
            JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
        );
        if ($formattedJson === false) {
            sendJsonResponse(400, [
                'ok' => false,
                'error' => 'JSON_SERIALIZATION_FAILED',
                'message' => 'Impossible de sérialiser les données JSON.',
            ]);
        }

        if (strlen($formattedJson) > MAX_JSON_BYTES) {
            sendJsonResponse(413, [
                'ok' => false,
                'error' => 'JSON_TOO_LARGE',
                'message' => 'Le document JSON dépasse la taille maximale autorisée.',
            ]);
        }

        writeFileAtomically($baseStorageDir, $safeFile, $formattedJson);

        // Validation JSON post-écriture sur le fichier cible effectif
        $verifyFp = @fopen($fullPath, 'rb');
        $verifyRaw = false;
        if ($verifyFp !== false) {
            @flock($verifyFp, LOCK_SH);
            $verifyRaw = stream_get_contents($verifyFp);
            @flock($verifyFp, LOCK_UN);
            @fclose($verifyFp);
        }
        $verifyDecoded = is_string($verifyRaw) && $verifyRaw !== ''
            ? json_decode($verifyRaw, true)
            : null;
        if (!is_string($verifyRaw) || $verifyRaw === '' || ($verifyDecoded === null && json_last_error() !== JSON_ERROR_NONE)) {
            sendJsonResponse(500, [
                'ok' => false,
                'error' => 'POST_WRITE_JSON_VERIFICATION_FAILED',
                'message' => 'Échec de validation JSON après écriture sur le disque.',
            ]);
        }

        // Mise à jour atomique du miroir de secours `.bak` uniquement après validation complète de l'écriture principale
        writeFileAtomically($baseStorageDir, $safeFile . '.bak', $verifyRaw);

        $statPayload = buildFileStatPayload($fullPath, $safeFile, true);
        sendJsonResponse(200, array_merge(['ok' => true], $statPayload));
        break;

    // ------------------------------------------------------------------------
    // 4. JSON : Suppression (delete) d'un fichier JSON (agenda_[id].json / index)
    // ------------------------------------------------------------------------
    case 'delete':
        if ($requestMethod !== 'POST') {
            sendJsonResponse(405, [
                'ok' => false,
                'error' => 'POST_REQUIRED',
                'message' => 'L\'opération "delete" requiert une requête HTTP POST.',
            ]);
        }

        $rawFile = (string)getParam('file', $jsonBody, getParam('filename', $jsonBody, ''));
        $safeFile = sanitizeAllowedJsonFilename($rawFile);
        $fullPath = $baseStorageDir . DIRECTORY_SEPARATOR . $safeFile;

        if (!file_exists($fullPath)) {
            sendJsonResponse(200, [
                'ok' => true,
                'file' => $safeFile,
                'deleted' => false,
            ]);
        }

        if (is_link($fullPath) || !is_file($fullPath)) {
            sendJsonResponse(403, [
                'ok' => false,
                'error' => 'INVALID_TARGET_FILE',
                'message' => 'Cible de suppression invalide.',
            ]);
        }

        if (!@unlink($fullPath)) {
            sendJsonResponse(500, [
                'ok' => false,
                'error' => 'DELETE_FAILED',
                'message' => 'Impossible de supprimer le fichier JSON.',
            ]);
        }
        @unlink($fullPath . '.bak');
        if (preg_match('/^agenda_([a-zA-Z0-9_-]{1,80})\.json$/', $safeFile, $agMatch)) {
            $opsCandidate = $baseStorageDir . DIRECTORY_SEPARATOR . 'agenda_' . $agMatch[1] . '.ops.json';
            if (is_file($opsCandidate) && !is_link($opsCandidate)) {
                @unlink($opsCandidate);
            }
        }

        sendJsonResponse(200, [
            'ok' => true,
            'file' => $safeFile,
            'deleted' => true,
        ]);
        break;

    // ------------------------------------------------------------------------
    // 5. SAUVEGARDES ZIP : Écriture binaire (writeBinary) dans ./backups/*.zip
    //    Accepte multipart/form-data, JSON Base64 (dataBase64), ou flux binaire brut
    // ------------------------------------------------------------------------
    case 'writeBinary':
        if ($requestMethod !== 'POST') {
            sendJsonResponse(405, [
                'ok' => false,
                'error' => 'POST_REQUIRED',
                'message' => 'L\'opération "writeBinary" requiert une requête HTTP POST.',
            ]);
        }

        $backupsDir = ensureBackupsDir();
        $uploadedFileEntry = $_FILES['backup'] ?? ($_FILES['file'] ?? null);
        $rawFilename = (string)getParam('file', $jsonBody, getParam('filename', $jsonBody, ''));
        if ($rawFilename === '' && is_array($uploadedFileEntry) && isset($uploadedFileEntry['name'])) {
            $rawFilename = (string)$uploadedFileEntry['name'];
        }
        $safeZipName = sanitizeAllowedBackupFilename($rawFilename);

        $binaryBytes = null;
        if (is_array($uploadedFileEntry) && isset($uploadedFileEntry['error']) && (int)$uploadedFileEntry['error'] !== UPLOAD_ERR_NO_FILE) {
            if ((int)$uploadedFileEntry['error'] !== UPLOAD_ERR_OK || !isset($uploadedFileEntry['tmp_name']) || !is_uploaded_file($uploadedFileEntry['tmp_name'])) {
                sendJsonResponse(400, [
                    'ok' => false,
                    'error' => 'UPLOAD_ERROR',
                    'message' => 'Échec du téléversement multipart de l\'archive ZIP (code ' . (int)$uploadedFileEntry['error'] . ').',
                ]);
            }
            $uploadedZipSize = isset($uploadedFileEntry['size']) ? (int)$uploadedFileEntry['size'] : 0;
            if ($uploadedZipSize > MAX_BACKUP_ZIP_BYTES) {
                sendJsonResponse(413, [
                    'ok' => false,
                    'error' => 'BACKUP_TOO_LARGE',
                    'message' => 'L\'archive ZIP dépasse la taille maximale autorisée.',
                ]);
            }
            $binaryBytes = @file_get_contents($uploadedFileEntry['tmp_name'], false, null, 0, MAX_BACKUP_ZIP_BYTES + 1);
        } elseif (($base64Data = getParam('dataBase64', $jsonBody, getParam('base64', $jsonBody, null))) !== null && is_string($base64Data)) {
            $binaryBytes = decodeStrictBase64($base64Data);
        } elseif ($contentType === 'application/octet-stream' || $contentType === 'application/zip') {
            $binaryBytes = @file_get_contents('php://input', false, null, 0, MAX_BACKUP_ZIP_BYTES + 1);
        }

        if (!is_string($binaryBytes) || $binaryBytes === '') {
            sendJsonResponse(400, [
                'ok' => false,
                'error' => 'EMPTY_BINARY_PAYLOAD',
                'message' => 'Aucune donnée binaire ZIP reçue (utilisez multipart/form-data ou dataBase64).',
            ]);
        }

        if (strlen($binaryBytes) > MAX_BACKUP_ZIP_BYTES) {
            sendJsonResponse(413, [
                'ok' => false,
                'error' => 'BACKUP_TOO_LARGE',
                'message' => 'L\'archive ZIP dépasse la taille maximale autorisée.',
            ]);
        }

        // Vérification de la signature standard d'une archive ZIP ("PK\x03\x04", "PK\x05\x06" ou "PK\x07\x08")
        $magic = substr($binaryBytes, 0, 4);
        if ($magic !== "PK\x03\x04" && $magic !== "PK\x05\x06" && $magic !== "PK\x07\x08") {
            sendJsonResponse(400, [
                'ok' => false,
                'error' => 'INVALID_ZIP_SIGNATURE',
                'message' => 'Le contenu binaire fourni n\'est pas une archive ZIP valide.',
            ]);
        }

        writeFileAtomically($backupsDir, $safeZipName, $binaryBytes);
        $targetZipPath = $backupsDir . DIRECTORY_SEPARATOR . $safeZipName;
        $statPayload = buildFileStatPayload($targetZipPath, $safeZipName, false);
        sendJsonResponse(200, array_merge(['ok' => true], $statPayload));
        break;

    // ------------------------------------------------------------------------
    // 6. SAUVEGARDES ZIP : Lecture binaire (readBinary) depuis ./backups/*.zip
    //    Retourne du JSON Base64 par défaut, ou le flux binaire brut si format=raw
    // ------------------------------------------------------------------------
    case 'readBinary':
        $backupsDir = ensureBackupsDir();
        $rawFilename = (string)getParam('file', $jsonBody, getParam('filename', $jsonBody, ''));
        $safeZipName = sanitizeAllowedBackupFilename($rawFilename);
        $targetZipPath = $backupsDir . DIRECTORY_SEPARATOR . $safeZipName;

        if (!is_file($targetZipPath) || is_link($targetZipPath)) {
            sendJsonResponse(404, [
                'ok' => false,
                'exists' => false,
                'file' => $safeZipName,
                'error' => 'BACKUP_NOT_FOUND',
                'message' => 'Archive de sauvegarde introuvable.',
            ]);
        }

        $format = strtolower(trim((string)getParam('format', $jsonBody, 'base64')));
        $acceptHeader = strtolower((string)($_SERVER['HTTP_ACCEPT'] ?? ''));

        if ($format === 'raw' || $format === 'binary' || strpos($acceptHeader, 'application/zip') !== false || strpos($acceptHeader, 'application/octet-stream') !== false) {
            $fileSize = @filesize($targetZipPath);
            http_response_code(200);
            header('Content-Type: application/zip');
            header('Content-Disposition: attachment; filename="' . $safeZipName . '"');
            if ($fileSize !== false) {
                header('Content-Length: ' . (int)$fileSize);
            }
            readfile($targetZipPath);
            exit;
        }

        $bytes = @file_get_contents($targetZipPath);
        if (!is_string($bytes)) {
            sendJsonResponse(500, [
                'ok' => false,
                'error' => 'BACKUP_READ_FAILED',
                'message' => 'Impossible de lire l\'archive ZIP.',
            ]);
        }

        $statPayload = buildFileStatPayload($targetZipPath, $safeZipName, false);
        sendJsonResponse(200, array_merge(
            ['ok' => true, 'mimeType' => 'application/zip'],
            $statPayload,
            ['dataBase64' => base64_encode($bytes)]
        ));
        break;

    // ------------------------------------------------------------------------
    // 7. SAUVEGARDES ZIP : Listage trié par date décroissante (listBackups)
    // ------------------------------------------------------------------------
    case 'listBackups':
        $backupsDir = ensureBackupsDir();
        $entries = @scandir($backupsDir);
        if (!is_array($entries)) {
            sendJsonResponse(500, [
                'ok' => false,
                'error' => 'BACKUPS_SCAN_FAILED',
                'message' => 'Impossible de lister le dossier ./backups/.',
            ]);
        }

        $backups = [];
        foreach ($entries as $entry) {
            if ($entry === '.' || $entry === '..' || $entry[0] === '.') {
                continue;
            }
            if (!preg_match('/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,139}\.zip$/i', $entry)) {
                continue;
            }
            $entryPath = $backupsDir . DIRECTORY_SEPARATOR . $entry;
            if (!is_file($entryPath) || is_link($entryPath)) {
                continue;
            }
            $stat = buildFileStatPayload($entryPath, $entry, false);
            if (!empty($stat['exists'])) {
                $backups[] = [
                    'file' => $stat['file'],
                    'size' => $stat['size'],
                    'mtime' => $stat['mtime'],
                    'mtimeMs' => $stat['mtimeMs'],
                    'mtimeIso' => $stat['mtimeIso'],
                ];
            }
        }

        // Tri par date de modification décroissante (plus récent en premier), puis nom décroissant
        usort($backups, static function (array $a, array $b): int {
            $cmp = ((int)$b['mtime']) <=> ((int)$a['mtime']);
            if ($cmp !== 0) {
                return $cmp;
            }
            return strcmp((string)$b['file'], (string)$a['file']);
        });

        sendJsonResponse(200, [
            'ok' => true,
            'backups' => $backups,
        ]);
        break;

    // ------------------------------------------------------------------------
    // 8. SAUVEGARDES ZIP : Suppression (deleteBackup) dans ./backups/*.zip
    // ------------------------------------------------------------------------
    case 'deleteBackup':
        if ($requestMethod !== 'POST') {
            sendJsonResponse(405, [
                'ok' => false,
                'error' => 'POST_REQUIRED',
                'message' => 'L\'opération "deleteBackup" requiert une requête HTTP POST.',
            ]);
        }

        $backupsDir = ensureBackupsDir();
        $rawFilename = (string)getParam('file', $jsonBody, getParam('filename', $jsonBody, ''));
        $safeZipName = sanitizeAllowedBackupFilename($rawFilename);
        $targetZipPath = $backupsDir . DIRECTORY_SEPARATOR . $safeZipName;

        if (!file_exists($targetZipPath)) {
            sendJsonResponse(200, [
                'ok' => true,
                'file' => $safeZipName,
                'deleted' => false,
            ]);
        }

        if (is_link($targetZipPath) || !is_file($targetZipPath)) {
            sendJsonResponse(403, [
                'ok' => false,
                'error' => 'INVALID_BACKUP_TARGET',
                'message' => 'Cible de sauvegarde invalide.',
            ]);
        }

        if (!@unlink($targetZipPath)) {
            sendJsonResponse(500, [
                'ok' => false,
                'error' => 'DELETE_BACKUP_FAILED',
                'message' => 'Impossible de supprimer l\'archive de sauvegarde.',
            ]);
        }

        sendJsonResponse(200, [
            'ok' => true,
            'file' => $safeZipName,
            'deleted' => true,
        ]);
        break;

    // ------------------------------------------------------------------------
    // 9. MÉDIAS DÉDUPLIQUÉS : Présence (headMedia), écriture sans ré-écrasement
    //    avec contrôle SHA-256 (writeMedia), lecture (readMedia) et listage (listMedias)
    // ------------------------------------------------------------------------
    case 'headMedia':
        $rawMedia = (string)getParam('file', $jsonBody, getParam('filename', $jsonBody, ''));
        $safeMedia = sanitizeAllowedMediaFilename($rawMedia);
        $mediasCandidateDir = $baseStorageDir . DIRECTORY_SEPARATOR . MEDIAS_DIR_NAME;
        if (!is_dir($mediasCandidateDir) || is_link($mediasCandidateDir)) {
            sendJsonResponse(200, [
                'ok' => true,
                'file' => $safeMedia,
                'exists' => false,
                'size' => 0,
            ]);
        }
        $mediasDir = ensureMediasDir();
        $targetMediaPath = $mediasDir . DIRECTORY_SEPARATOR . $safeMedia;
        clearstatcache(true, $targetMediaPath);
        $exists = is_file($targetMediaPath) && !is_link($targetMediaPath);
        $size = $exists ? (int)(@filesize($targetMediaPath) ?: 0) : 0;
        sendJsonResponse(200, [
            'ok' => true,
            'file' => $safeMedia,
            'exists' => ($exists && $size > 0),
            'size' => $size,
        ]);
        break;

    case 'writeMedia':
        if ($requestMethod !== 'POST') {
            sendJsonResponse(405, [
                'ok' => false,
                'error' => 'POST_REQUIRED',
                'message' => 'L\'opération "writeMedia" requiert une requête HTTP POST.',
            ]);
        }
        $mediasDir = ensureMediasDir();
        $uploadedMediaEntry = $_FILES['media'] ?? ($_FILES['file'] ?? null);
        $rawMedia = (string)getParam('file', $jsonBody, getParam('filename', $jsonBody, ''));
        if ($rawMedia === '' && is_array($uploadedMediaEntry) && isset($uploadedMediaEntry['name'])) {
            $rawMedia = (string)$uploadedMediaEntry['name'];
        }
        $safeMedia = sanitizeAllowedMediaFilename($rawMedia);
        $targetMediaPath = $mediasDir . DIRECTORY_SEPARATOR . $safeMedia;

        clearstatcache(true, $targetMediaPath);
        if (is_file($targetMediaPath) && !is_link($targetMediaPath)) {
            $existingSize = @filesize($targetMediaPath);
            if ($existingSize !== false && (int)$existingSize > 0) {
                sendJsonResponse(200, [
                    'ok' => true,
                    'file' => $safeMedia,
                    'exists' => true,
                    'size' => (int)$existingSize,
                    'skippedExisting' => true,
                ]);
            }
        }

        $mediaBytes = null;
        if (is_array($uploadedMediaEntry) && isset($uploadedMediaEntry['error']) && (int)$uploadedMediaEntry['error'] !== UPLOAD_ERR_NO_FILE) {
            if ((int)$uploadedMediaEntry['error'] !== UPLOAD_ERR_OK || !isset($uploadedMediaEntry['tmp_name']) || !is_uploaded_file($uploadedMediaEntry['tmp_name'])) {
                sendJsonResponse(400, [
                    'ok' => false,
                    'error' => 'UPLOAD_ERROR',
                    'message' => 'Échec du téléversement multipart du média.',
                ]);
            }
            $upSize = isset($uploadedMediaEntry['size']) ? (int)$uploadedMediaEntry['size'] : 0;
            if ($upSize > MAX_MEDIA_FILE_BYTES) {
                sendJsonResponse(413, [
                    'ok' => false,
                    'error' => 'MEDIA_TOO_LARGE',
                    'message' => 'Le média dépasse la taille maximale autorisée.',
                ]);
            }
            $mediaBytes = @file_get_contents($uploadedMediaEntry['tmp_name'], false, null, 0, MAX_MEDIA_FILE_BYTES + 1);
        } elseif (($mediaB64 = getParam('dataBase64', $jsonBody, getParam('base64', $jsonBody, null))) !== null && is_string($mediaB64)) {
            $mediaBytes = decodeStrictBase64($mediaB64);
        } elseif ($contentType === 'application/octet-stream') {
            $mediaBytes = @file_get_contents('php://input', false, null, 0, MAX_MEDIA_FILE_BYTES + 1);
        }

        if (!is_string($mediaBytes) || $mediaBytes === '') {
            sendJsonResponse(400, [
                'ok' => false,
                'error' => 'EMPTY_MEDIA_PAYLOAD',
                'message' => 'Aucune donnée binaire média reçue.',
            ]);
        }
        if (strlen($mediaBytes) > MAX_MEDIA_FILE_BYTES) {
            sendJsonResponse(413, [
                'ok' => false,
                'error' => 'MEDIA_TOO_LARGE',
                'message' => 'Le média dépasse la taille maximale autorisée.',
            ]);
        }

        $expectedSha = substr($safeMedia, 0, 64);
        $actualSha = hash('sha256', $mediaBytes);
        if (!hash_equals($expectedSha, $actualSha)) {
            sendJsonResponse(400, [
                'ok' => false,
                'error' => 'MEDIA_SHA256_MISMATCH',
                'message' => 'L\'empreinte SHA-256 du binaire ne correspond pas au nom du média.',
            ]);
        }

        writeFileAtomically($mediasDir, $safeMedia, $mediaBytes);
        $statPayload = buildFileStatPayload($targetMediaPath, $safeMedia, false);
        sendJsonResponse(200, array_merge(['ok' => true, 'skippedExisting' => false], $statPayload));
        break;

    case 'readMedia':
        $rawMedia = (string)getParam('file', $jsonBody, getParam('filename', $jsonBody, ''));
        $safeMedia = sanitizeAllowedMediaFilename($rawMedia);
        $mediasCandidateDir = $baseStorageDir . DIRECTORY_SEPARATOR . MEDIAS_DIR_NAME;
        if (!is_dir($mediasCandidateDir) || is_link($mediasCandidateDir)) {
            sendJsonResponse(404, [
                'ok' => false,
                'exists' => false,
                'file' => $safeMedia,
                'error' => 'MEDIA_NOT_FOUND',
                'message' => 'Média introuvable.',
            ]);
        }
        $mediasDir = ensureMediasDir();
        $targetMediaPath = $mediasDir . DIRECTORY_SEPARATOR . $safeMedia;
        if (!is_file($targetMediaPath) || is_link($targetMediaPath)) {
            sendJsonResponse(404, [
                'ok' => false,
                'exists' => false,
                'file' => $safeMedia,
                'error' => 'MEDIA_NOT_FOUND',
                'message' => 'Média introuvable.',
            ]);
        }
        $format = strtolower(trim((string)getParam('format', $jsonBody, 'base64')));
        if ($format === 'raw' || $format === 'binary') {
            $fileSize = @filesize($targetMediaPath);
            http_response_code(200);
            header('Content-Type: application/octet-stream');
            header('Content-Disposition: attachment; filename="' . $safeMedia . '"');
            if ($fileSize !== false) {
                header('Content-Length: ' . (int)$fileSize);
            }
            readfile($targetMediaPath);
            exit;
        }
        $bytes = @file_get_contents($targetMediaPath);
        if (!is_string($bytes)) {
            sendJsonResponse(500, [
                'ok' => false,
                'error' => 'MEDIA_READ_FAILED',
                'message' => 'Impossible de lire le fichier média.',
            ]);
        }
        $statPayload = buildFileStatPayload($targetMediaPath, $safeMedia, false);
        sendJsonResponse(200, array_merge(
            ['ok' => true],
            $statPayload,
            ['dataBase64' => base64_encode($bytes)]
        ));
        break;

    case 'listMedias':
        $mediasCandidateDir = $baseStorageDir . DIRECTORY_SEPARATOR . MEDIAS_DIR_NAME;
        if (!is_dir($mediasCandidateDir) || is_link($mediasCandidateDir)) {
            sendJsonResponse(200, ['ok' => true, 'files' => []]);
        }
        $mediasDir = ensureMediasDir();
        $entries = @scandir($mediasDir);
        if (!is_array($entries)) {
            sendJsonResponse(200, ['ok' => true, 'files' => []]);
        }
        $files = [];
        foreach ($entries as $entry) {
            $lower = strtolower((string)$entry);
            if (!preg_match('/^[0-9a-f]{64}\.(?:png|jpe?g|webp|gif|bmp|avif|mp4|webm|ogg|mov|m4v|mp3|wav|m4a|aac)$/', $lower)) {
                continue;
            }
            $entryPath = $mediasDir . DIRECTORY_SEPARATOR . $entry;
            if (is_file($entryPath) && !is_link($entryPath)) {
                $files[] = $lower;
            }
        }
        sort($files);
        sendJsonResponse(200, ['ok' => true, 'files' => array_values(array_unique($files))]);
        break;

    // ------------------------------------------------------------------------
    // 10. JOURNAL D'OPÉRATIONS RAPIDES (`agenda_[id].ops.json`)
    // ------------------------------------------------------------------------
    case 'readOps':
        $rawOps = (string)getParam('file', $jsonBody, getParam('filename', $jsonBody, ''));
        $safeOps = sanitizeAllowedOpsFilename($rawOps);
        $opsPath = $baseStorageDir . DIRECTORY_SEPARATOR . $safeOps;
        if (!is_file($opsPath) || is_link($opsPath)) {
            sendJsonResponse(404, [
                'ok' => false,
                'exists' => false,
                'file' => $safeOps,
                'error' => 'OPS_NOT_FOUND',
                'message' => 'Aucun journal .ops.json présent.',
            ]);
        }
        $opsRaw = @file_get_contents($opsPath, false, null, 0, MAX_JSON_BYTES + 1);
        if (!is_string($opsRaw) || trim($opsRaw) === '') {
            sendJsonResponse(404, [
                'ok' => false,
                'exists' => false,
                'file' => $safeOps,
                'error' => 'OPS_EMPTY',
                'message' => 'Journal .ops.json vide.',
            ]);
        }
        $opsDecoded = json_decode($opsRaw, true);
        if (!is_array($opsDecoded) || json_last_error() !== JSON_ERROR_NONE) {
            sendJsonResponse(404, [
                'ok' => false,
                'exists' => false,
                'file' => $safeOps,
                'error' => 'OPS_INVALID',
                'message' => 'Journal .ops.json invalide.',
            ]);
        }
        $statPayload = buildFileStatPayload($opsPath, $safeOps, false);
        sendJsonResponse(200, array_merge(['ok' => true], $statPayload, ['data' => $opsDecoded]));
        break;

    case 'writeOps':
        if ($requestMethod !== 'POST') {
            sendJsonResponse(405, [
                'ok' => false,
                'error' => 'POST_REQUIRED',
                'message' => 'L\'opération "writeOps" requiert une requête HTTP POST.',
            ]);
        }
        $rawOps = (string)getParam('file', $jsonBody, getParam('filename', $jsonBody, ''));
        $safeOps = sanitizeAllowedOpsFilename($rawOps);
        $opsData = getParam('data', $jsonBody, getParam('content', $jsonBody, null));
        if (is_string($opsData)) {
            $opsDecoded = json_decode($opsData, true);
        } elseif (is_array($opsData)) {
            $opsDecoded = $opsData;
        } else {
            $opsDecoded = null;
        }
        if (!is_array($opsDecoded)) {
            sendJsonResponse(400, [
                'ok' => false,
                'error' => 'INVALID_OPS_CONTENT',
                'message' => 'Contenu JSON du journal .ops.json invalide.',
            ]);
        }
        $opsEncoded = json_encode($opsDecoded, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($opsEncoded === false || strlen($opsEncoded) > MAX_JSON_BYTES) {
            sendJsonResponse(400, [
                'ok' => false,
                'error' => 'OPS_SERIALIZATION_FAILED',
                'message' => 'Impossible de sérialiser le journal .ops.json.',
            ]);
        }
        writeFileAtomically($baseStorageDir, $safeOps, $opsEncoded);
        $opsPath = $baseStorageDir . DIRECTORY_SEPARATOR . $safeOps;
        $statPayload = buildFileStatPayload($opsPath, $safeOps, true);
        sendJsonResponse(200, array_merge(['ok' => true], $statPayload));
        break;

    case 'deleteOps':
        if ($requestMethod !== 'POST') {
            sendJsonResponse(405, [
                'ok' => false,
                'error' => 'POST_REQUIRED',
                'message' => 'L\'opération "deleteOps" requiert une requête HTTP POST.',
            ]);
        }
        $rawOps = (string)getParam('file', $jsonBody, getParam('filename', $jsonBody, ''));
        $safeOps = sanitizeAllowedOpsFilename($rawOps);
        $opsPath = $baseStorageDir . DIRECTORY_SEPARATOR . $safeOps;
        $deleted = false;
        if (is_file($opsPath) && !is_link($opsPath)) {
            $deleted = @unlink($opsPath);
        }
        sendJsonResponse(200, [
            'ok' => true,
            'file' => $safeOps,
            'deleted' => $deleted,
        ]);
        break;

    default:
        $safeActionEcho = substr((string)preg_replace('/[^\x20-\x7E]/', '', $action), 0, 64);
        sendJsonResponse(400, [
            'ok' => false,
            'error' => 'UNKNOWN_ACTION',
            'message' => 'Action non reconnue : ' . $safeActionEcho,
        ]);
}

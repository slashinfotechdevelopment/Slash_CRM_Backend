#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
export LC_ALL=C
fail() { printf '%s\n' "$1" >&2; exit 1; }

db=${SLASH_DB_NAME:?}
root=${SLASH_BACKUP_ROOT:?}
uuid=${SLASH_DB_SERVER_UUID:?}
port=${SLASH_DB_PORT:?}
principal=${SLASH_DB_PRINCIPAL:?}
credential=${CREDENTIALS_DIRECTORY:?}/mysql.cnf
[[ $db =~ ^slash_crm_prod_[a-z0-9_]{1,48}$ ]] || fail 'Invalid production database name.'
[[ $uuid =~ ^[a-fA-F0-9-]{36}$ && $port =~ ^[0-9]{1,5}$ ]] || fail 'Invalid MySQL target identity.'
[[ $principal == slash_crm_backup@* ]] || fail 'A dedicated backup account is required.'
[[ $root = /* && -d $root && ! -L $root && -O $root && $(stat -c %a -- "$root") == 700 ]] ||
  fail 'Backup root must be a private directory owned by the backup account.'
[[ -f $credential && ! -L $credential && $(stat -c %a -- "$credential") =~ ^[46]00$ ]] ||
  fail 'Invalid MySQL client credential.'
exec 9>"$root/.backup.lock"
flock -n 9 || fail 'A backup is already running.'

client=(mysql "--defaults-file=$credential" --no-login-paths --batch --raw --skip-column-names "--database=$db")
identity=$("${client[@]}" --execute 'SELECT DATABASE(), @@server_uuid, @@port, CURRENT_USER(), VERSION()') ||
  fail 'Could not verify MySQL backup target.'
IFS=$'\t' read -r actual server actual_port account version <<< "$identity"
[[ $actual == "$db" && $server == "$uuid" && $actual_port == "$port" && $account == "$principal" ]] ||
  fail 'MySQL backup target did not match.'
nontransactional=$("${client[@]}" --execute "
 SELECT COUNT(*) FROM information_schema.TABLES
 WHERE TABLE_SCHEMA=DATABASE() AND (TABLE_TYPE <> 'BASE TABLE' OR ENGINE <> 'InnoDB')") ||
  fail 'Could not verify database engines.'
[[ $nontransactional == 0 ]] || fail 'The backup requires InnoDB base tables.'

scratch=$(mktemp -d -- "$root/.backup.XXXXXXXXXX")
trap 'rm -f -- "$scratch/database.sql.gz" "$scratch/SHA256SUMS" "$scratch/metadata"; rmdir -- "$scratch" 2>/dev/null || true' EXIT
stamp=$(date -u +%Y%m%dT%H%M%SZ)
final=$root/$db-$stamp
[[ ! -e $final ]] || fail 'An archive with this timestamp already exists.'
start=$SECONDS
if ! mysqldump "--defaults-file=$credential" --no-login-paths --single-transaction --quick --skip-lock-tables \
  --triggers --routines --events --hex-blob --no-tablespaces --set-gtid-purged=OFF \
  --skip-add-locks --skip-add-drop-table "$db" 2>/dev/null | gzip -c > "$scratch/database.sql.gz"; then
  fail 'Database backup failed. No artifact published.'
fi
gzip -t -- "$scratch/database.sql.gz" || fail 'Backup compression validation failed.'
(
  cd -- "$scratch"
  {
    printf 'database=%s\n' "$db"
    printf 'created_utc=%s\n' "$stamp"
    printf 'mysql_version=%s\n' "$version"
    printf 'seconds=%s\n' "$((SECONDS - start))"
    printf 'bytes=%s\n' "$(stat -c %s -- database.sql.gz)"
  } > metadata
  sha256sum database.sql.gz metadata > SHA256SUMS
  sha256sum --check --status SHA256SUMS
)
sync -f -- "$scratch"
mv -T -- "$scratch" "$final"
sync -f -- "$root"
trap - EXIT
printf 'Backup published for %s at %s.\n' "$db" "$stamp"

#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
export LC_ALL=C
fail() { printf '%s\n' "$1" >&2; exit 1; }

[[ $# == 1 ]] || fail 'Supply the verified backup directory.'
backup=$1
db=${SLASH_RESTORE_DB:?}
uuid=${SLASH_RESTORE_SERVER_UUID:?}
port=${SLASH_RESTORE_PORT:?}
principal=${SLASH_RESTORE_PRINCIPAL:?}
digest=${SLASH_BACKUP_SHA256:?}
credential=${CREDENTIALS_DIRECTORY:?}/mysql.cnf
[[ $db =~ ^slash_crm_restore_[a-z0-9_]{1,47}$ && $principal == slash_crm_restore@* ]] ||
  fail 'A dedicated rehearsal database and restricted restore account are required.'
[[ $uuid =~ ^[a-fA-F0-9-]{36}$ && $port =~ ^[0-9]{1,5}$ && $digest =~ ^[a-f0-9]{64}$ ]] ||
  fail 'Invalid rehearsal identity or backup hash.'
[[ -d $backup && ! -L $backup && -f $credential && ! -L $credential ]] || fail 'Invalid backup or credential path.'
[[ $(stat -c %a -- "$credential") =~ ^[46]00$ ]] || fail 'Invalid restore credential permissions.'
cd -- "$backup"
for file in database.sql.gz metadata SHA256SUMS; do
  [[ -f $file && ! -L $file ]] || fail 'Incomplete rehearsal artifact.'
done
printf '%s  database.sql.gz\n' "$digest" | sha256sum --check --status - ||
  fail 'Backup SHA-256 mismatch.'
[[ $(sha256sum database.sql.gz metadata) == "$(cat -- SHA256SUMS)" ]] || fail 'Recovery manifest mismatch.'
gzip -t -- database.sql.gz || fail 'Invalid backup compression.'
source_version=$(sed -n 's/^mysql_version=//p' metadata)
[[ $source_version =~ ^[0-9]+\.[0-9]+\.[0-9]+[-.a-zA-Z0-9]*$ ]] || fail 'Unsupported backup version.'
gzip -dc -- database.sql.gz | awk '
  toupper($0) ~ /^[[:space:]]*(\/\*![0-9]+[[:space:]]*)?(USE[[:space:]]|CREATE[[:space:]]+DATABASE|DROP[[:space:]]+(DATABASE|TABLE))/ { bad=1 }
  END { exit bad }
' || fail 'Backup contains database-switch or destructive statements.'

client=(mysql "--defaults-file=$credential" --no-login-paths --batch --raw --skip-column-names --local-infile=0 "--database=$db")
identity=$("${client[@]}" --execute 'SELECT DATABASE(), @@server_uuid, @@port, CURRENT_USER(), VERSION(), @@global.event_scheduler,
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()),
  (SELECT COUNT(*) FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE()),
  (SELECT COUNT(*) FROM information_schema.EVENTS WHERE EVENT_SCHEMA=DATABASE())') ||
  fail 'Could not verify rehearsal target.'
IFS=$'\t' read -r actual server actual_port account version events tables routines schedules <<< "$identity"
[[ $actual == "$db" && $server == "$uuid" && $actual_port == "$port" && $account == "$principal" &&
  $version == "$source_version" && $events != ON && $tables == 0 && $routines == 0 && $schedules == 0 ]] ||
  fail 'Restore requires a matching, empty rehearsal schema with event execution disabled.'

start=$SECONDS
gzip -dc -- database.sql.gz | "${client[@]}" --binary-mode 2>/dev/null ||
  fail 'Restore failed. Inspect the isolated target before any retry.'
printf 'Restore completed in %s seconds. Verify the ledger, data, stored objects and application before accepting.\n' "$((SECONDS - start))"

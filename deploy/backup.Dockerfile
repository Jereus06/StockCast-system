FROM postgres:16-alpine
RUN apk add --no-cache nodejs util-linux
COPY scripts/automatic-backup.mjs /opt/stockcast/automatic-backup.mjs
# One process owns this directory; the OS releases the lock after a crash/restart.
ENTRYPOINT ["flock", "--nonblock", "/backups/.automatic.lock", "node", "/opt/stockcast/automatic-backup.mjs"]

"""B1 synthetic restore. Always create our own local Supabase cluster."""
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "infra/test_data"
PORT = 55432


def run(*args, **kwargs):
    return subprocess.run(args, check=True, cwd=ROOT, text=True, **kwargs)


def drill(work):
    # Only use the stock local CLI credentials in our newly created container.
    admin = f"postgresql://supabase_admin:postgres@127.0.0.1:{PORT}/postgres"
    source = admin.replace("supabase_admin:", "postgres:")
    target = admin.rsplit("/", 1)[0] + "/b1_restored"
    sql = ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1"]
    run(*sql, source, "-f", "supabase/bootstrap.sql", stdout=subprocess.DEVNULL)
    run(*sql, source, "-v", "pilot_assertions=infra/test_data/pilot_partition_check.sql",
        "-f", DATA / "pilot_branch_fixture.sql")

    # Keep the shared fixture rollback-only. Commit a copy solely in this cluster.
    fixture = (DATA / "pilot_branch_fixture.sql").read_text().rstrip()
    if not fixture.endswith("ROLLBACK;"):
        raise RuntimeError("Unexpected fixture transaction")
    run(*sql, source, "-v", "pilot_assertions=infra/test_data/pilot_order_check.sql",
        input=fixture.removesuffix("ROLLBACK;") + """
        UPDATE public.orders SET status='completed', payment_method='cash' WHERE total_amount=1000;
        COMMIT;
        """)

    def manifest(url):
        return run(*sql, url, "-f", DATA / "pilot_restore_manifest.sql",
                   capture_output=True).stdout

    before = manifest(admin)
    archive = work / "pilot.dump"
    run("pg_dump", "-Fc", admin, "-f", archive)
    # This extension-owned wrapper isn't recreated by a bare template0 restore.
    contents = run("pg_restore", "-l", archive, capture_output=True).stdout
    listing = work / "restore.list"
    listing.write_text("".join(line for line in contents.splitlines(True)
                               if " ACL graphql_public FUNCTION graphql(" not in line))
    start = time.monotonic()
    run(*sql, admin, "-c", "CREATE DATABASE b1_restored TEMPLATE template0")
    run("pg_restore", "--exit-on-error", "-L", listing, "-d", target, archive)
    if manifest(target) != before:
        raise RuntimeError("Restored data or permission manifest differs")
    print(f"Restore and comparison passed in {time.monotonic()-start:.2f}s")
    run(*sql, target, "-c", "UPDATE public.orders SET total_amount=999 WHERE status='completed'")
    if manifest(target) == before:
        raise RuntimeError("Changed receipt escaped detection")
    print("Receipt mismatch detected")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pilot-recovery-") as folder:
        work = Path(folder)
        project = "pilot-b1-" + secrets.token_hex(6)
        (work / "supabase/migrations").mkdir(parents=True)
        (work / "supabase/config.toml").write_text(
            f'project_id="{project}"\n[db]\nport={PORT}\n')
        if os.environ.get("DOCKER_HOST", "").startswith(("tcp:", "ssh:")):
            raise RuntimeError("Local Docker required")
        os.environ["DOCKER_HOST"] = "unix:///var/run/docker.sock"
        os.environ.pop("DOCKER_CONTEXT", None)
        try:
            run("supabase", "db", "start", "--workdir", work)
            container = "supabase_db_" + project
            mapping = run("docker", "port", container, "5432/tcp", capture_output=True)
            if not any(line in (f"127.0.0.1:{PORT}", f"0.0.0.0:{PORT}")
                       for line in mapping.stdout.splitlines()):
                raise RuntimeError("Unexpected database port")
            drill(work)
        finally:
            run("supabase", "stop", "--workdir", work, "--no-backup")

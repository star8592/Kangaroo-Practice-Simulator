"""Execute the publisher's remote shell body against isolated filesystem/service fixtures."""
from pathlib import Path
import hashlib
import os
import subprocess
import tempfile

publisher = Path("ops/payment/publish_rust_commerce_binaries.sh").read_text()
body = publisher.split("<<'REMOTE'\n", 1)[1].rsplit("\nREMOTE", 1)[0]
sha = "a" * 40

def run_case(name, failure, commerce_active=True):
    with tempfile.TemporaryDirectory(prefix="commerce-publish-test-") as tmp:
        base = Path(tmp)
        root = base / "catalog"
        old = root / "releases" / "old"
        incoming = root / "incoming" / sha
        old.mkdir(parents=True)
        incoming.mkdir(parents=True)
        (root / "current").symlink_to(old)
        checksums = []
        for binary in ("socthink-catalog-api", "socthink-commerce-api"):
            (incoming / binary).write_text(binary)
            checksums.append(f"{hashlib.sha256(binary.encode()).hexdigest()}  {binary}")
        (incoming / "sha256sum.txt").write_text("\n".join(checksums) + "\n")
        (incoming / "source_sha.txt").write_text(sha + "\n")
        log = base / "events"
        mock = base / "bin"
        mock.mkdir()
        # install ownership flags are irrelevant to this unprivileged filesystem fixture.
        commands = {
            "install": '#!/bin/bash\nargs=(); while [[ $# -gt 0 ]]; do case "$1" in -o|-g) shift 2;; *) args+=("$1"); shift;; esac; done\nexec /usr/bin/install "${args[@]}"\n',
            "systemctl": '''#!/bin/bash
case "$1" in
is-active) [[ "$ACTIVE" == 1 ]];;
show) if [[ "$ACTIVE" == 1 ]]; then echo loaded; else echo not-found; fi;;
restart) echo "restart $2 $(basename "$(readlink -f "$TEST_ROOT/current")")" >> "$TEST_LOG";;
*) exit 92;;
esac
''',
            "curl": '''#!/bin/bash
target="${@: -1}"
version=$(basename "$(readlink -f "$TEST_ROOT/current")")
echo "probe $target $version" >> "$TEST_LOG"
if [[ "$version" != old && "$FAILURE" == commerce && "$target" == *37872* ]]; then exit 22; fi
if [[ "$version" != old && "$FAILURE" == catalog && "$target" == *37871* ]]; then exit 22; fi
if [[ "$FAILURE" == rollback && "$target" == *37872* ]]; then exit 22; fi
exit 0
''',
            "sleep": "#!/bin/bash\nexit 0\n",
        }
        for command, source in commands.items():
            path = mock / command
            path.write_text(source)
            path.chmod(0o700)
        local = body.replace("ROOT=/opt/socthink-catalog", 'ROOT="$TEST_ROOT"')
        assert local != body
        env = dict(os.environ, PATH=f"{mock}:{os.environ['PATH']}", TEST_ROOT=str(root),
                   TEST_LOG=str(log), FAILURE=failure, ACTIVE=str(int(commerce_active)))
        result = subprocess.run(["bash", "-c", local, "fixture", sha], env=env,
                                text=True, capture_output=True, timeout=15)
        events = log.read_text()
        if failure:
            assert result.returncode != 0, (name, result.stdout, result.stderr)
            assert (root / "current").resolve() == old
            assert "restart socthink-catalog.service old" in events
            assert "restart socthink-commerce.service old" in events
            expected = "ROLLBACK_HEALTH_FAILED_OPERATOR_REQUIRED" if failure == "rollback" else "_ROLLED_BACK"
            assert expected in result.stderr, result.stderr
        else:
            assert result.returncode == 0, (name, result.stdout, result.stderr)
            assert (root / "current").resolve().name == sha
            assert ("restart socthink-commerce.service" in events) == commerce_active
        print(f"COMMERCE_PUBLISH_FIXTURE=PASS {name}")

run_case("dual-service-success", "")
run_case("fresh-install-catalog-only", "", False)
run_case("catalog-health-failure-restores-both", "catalog")
run_case("commerce-health-failure-restores-both", "commerce")
run_case("rollback-health-failure-escalates", "rollback")

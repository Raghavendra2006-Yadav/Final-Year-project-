"""Disposable private loopback PostgreSQL cluster for integration tests."""

import os
import secrets
import socket
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

import pgserver


class LocalPostgres:
    def __init__(self):
        self.tmp = TemporaryDirectory()
        root = Path(self.tmp.name)
        self.data = root / "db"
        self.bin = Path(pgserver.__file__).parent / "pginstall" / "bin"
        password = secrets.token_urlsafe(24)
        secret = root / "pw"
        secret.write_text(password + "\n")
        secret.chmod(0o600)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        self.url = f"postgresql://tester:{password}@127.0.0.1:{port}/postgres"
        self.env = dict(
            os.environ, LC_ALL="C", LD_LIBRARY_PATH=str(self.bin.parent / "lib")
        )
        self.run(
            "initdb",
            "-D",
            self.data,
            "-U",
            "tester",
            "--no-locale",
            "-E",
            "UTF8",
            "--auth=scram-sha-256",
            "--pwfile",
            secret,
        )
        with (self.data / "postgresql.conf").open("a") as f:
            f.write(
                f"\nlisten_addresses='127.0.0.1'\nunix_socket_directories=''\nport={port}\n"
            )
        self.run("pg_ctl", "-w", "-D", self.data, "-l", root / "log", "start")

    def run(self, binary, *args):
        subprocess.run(
            [self.bin / binary, *args],
            check=True,
            env=self.env,
            stdout=subprocess.DEVNULL,
        )

    def get_uri(self):
        return self.url

    def cleanup(self):
        self.run("pg_ctl", "-D", self.data, "-m", "fast", "-w", "stop")
        self.tmp.cleanup()

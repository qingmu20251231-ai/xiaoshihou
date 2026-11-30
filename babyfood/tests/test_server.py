"""Each browser suite owns its Node process, baby profile and output directory."""
import argparse
from contextlib import contextmanager
import datetime
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
import uuid


APP = Path(__file__).resolve().parents[1]


def report_directory(suite):
    parser = argparse.ArgumentParser(description="使用独立本机服务和临时数据运行浏览器验收。")
    parser.add_argument("--output", type=Path, help="报告父目录，默认为系统临时目录")
    parent = parser.parse_args().output
    if parent:
        parent.mkdir(parents=True, exist_ok=True)
    output = Path(tempfile.mkdtemp(prefix=f"babyfood-{suite}-", dir=parent)).resolve()
    print("验收输出目录：", output, flush=True)
    return output


def sample_birth():
    return (datetime.date.today() - datetime.timedelta(days=325)).isoformat()


@contextmanager
def isolated_server():
    with tempfile.TemporaryDirectory(prefix="babyfood-state-") as data:
        marker = "test-" + uuid.uuid4().hex
        profile = {"name": marker, "birth": sample_birth()}
        (Path(data) / "state.json").write_text(json.dumps({"baby": profile}), encoding="utf-8")
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        base = f"http://127.0.0.1:{port}"
        env = dict(os.environ, BABYFOOD_DATA_DIR=data, PORT=str(port), HOST="127.0.0.1")
        server = subprocess.Popen(["node", "server.js"], cwd=APP, env=env)
        try:
            deadline = time.monotonic() + 10
            while time.monotonic() < deadline:
                if server.poll() is not None:
                    raise RuntimeError("测试服务启动失败")
                try:
                    with urllib.request.urlopen(base + "/api/state", timeout=1) as response:
                        state = json.load(response)["state"]
                    if state.get("baby", {}).get("name") != marker:
                        raise RuntimeError("服务未使用本次测试的临时数据目录")
                    break
                except urllib.error.URLError:
                    time.sleep(0.1)
            else:
                raise RuntimeError("测试服务启动超时")
            yield base
        finally:
            server.terminate()
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait()

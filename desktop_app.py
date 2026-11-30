"""Standalone desktop application launcher for NutriLedger."""

import os
from pathlib import Path
import socket
import sys
import threading
import time
import traceback
import urllib.request

# Redirect stdout/stderr when running as a Windows --windowed executable
if sys.stdout is None or sys.stderr is None:
    log_dir = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "NutriLedger"
    log_dir.mkdir(parents=True, exist_ok=True)
    log_file = open(log_dir / "app.log", "a", encoding="utf-8", buffering=1)
    if sys.stdout is None:
        sys.stdout = log_file
    if sys.stderr is None:
        sys.stderr = log_file

BACKEND_DIR = Path(__file__).resolve().parent / "backend"
if BACKEND_DIR.exists() and str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import uvicorn  # noqa: E402
from app.main import app  # noqa: E402


def find_free_port(preferred: int = 8765) -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        try:
            s.bind(("127.0.0.1", preferred))
            return preferred
        except OSError:
            s.bind(("127.0.0.1", 0))
            return int(s.getsockname()[1])


def wait_for_server(url: str, timeout: float = 25.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1.5) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.15)
    return False


def main() -> None:
    port = find_free_port()
    base_url = f"http://127.0.0.1:{port}"

    config = uvicorn.Config(
        app,
        host="0.0.0.0",
        port=port,
        log_config=None,
        access_log=False,
    )
    server = uvicorn.Server(config)

    def run_server() -> None:
        try:
            server.run()
        except Exception:
            traceback.print_exc()

    t = threading.Thread(target=run_server, daemon=True)
    t.start()

    if not wait_for_server(f"{base_url}/api/health"):
        raise RuntimeError("NutriLedger backend failed to start. Check app.log.")

    try:
        import webview  # type: ignore

        webview.create_window(
            "NutriLedger — Daily Diet & Nutrition Analytics",
            base_url,
            width=1280,
            height=820,
            min_size=(960, 640),
        )
        webview.start()
    except Exception:
        traceback.print_exc()
        import webbrowser

        webbrowser.open(base_url)
        try:
            while t.is_alive():
                time.sleep(0.5)
        except KeyboardInterrupt:
            pass
    finally:
        server.should_exit = True


if __name__ == "__main__":
    main()
